"""Document lifecycle manager: upload persistence, duplicate detection, and deletion."""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, List, Optional

from src.document_loader import DocumentLoadError, load_pdf_documents
from src.text_processor import split_documents

logger = logging.getLogger(__name__)


@dataclass
class DocumentRecord:
    """Metadata stored in the local document manifest."""

    document_id: str
    filename: str
    stored_path: str
    file_hash: str
    size_bytes: int
    page_count: int
    chunk_count: int
    uploaded_at: str


class DocumentManager:
    """Handles PDF ingestion, duplicate prevention, listing, and synchronized deletion."""

    def __init__(
        self,
        vector_store: Any,
        upload_dir: str | Path = "data/uploads",
        manifest_path: str | Path = "data/documents_manifest.json",
        max_upload_size_mb: int = 20,
    ) -> None:
        self.vector_store = vector_store
        self.upload_dir = Path(upload_dir)
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.manifest_path = Path(manifest_path)
        self.manifest_path.parent.mkdir(parents=True, exist_ok=True)
        self.max_upload_size_mb = max_upload_size_mb

    @staticmethod
    def compute_sha256(file_bytes: bytes) -> str:
        """Compute a SHA-256 fingerprint to prevent duplicate processing."""
        return hashlib.sha256(file_bytes).hexdigest()

    def _load_manifest(self) -> List[DocumentRecord]:
        if not self.manifest_path.exists():
            return []
        try:
            raw = json.loads(self.manifest_path.read_text(encoding="utf-8"))
            return [DocumentRecord(**entry) for entry in raw]
        except Exception as exc:
            logger.warning("Could not read manifest file (%s); starting fresh.", exc)
            return []

    def _save_manifest(self, records: List[DocumentRecord]) -> None:
        payload = [asdict(r) for r in records]
        self.manifest_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def list_documents(self) -> List[DocumentRecord]:
        """Return all currently indexed documents, newest first."""
        records = self._load_manifest()
        return sorted(records, key=lambda r: r.uploaded_at, reverse=True)

    def find_by_hash(self, file_hash: str) -> Optional[DocumentRecord]:
        """Return an existing DocumentRecord if the exact file hash was already processed."""
        for record in self._load_manifest():
            if record.file_hash == file_hash:
                return record
        return None

    def ingest_pdf_bytes(
        self,
        filename: str,
        file_bytes: bytes,
        chunk_size: int = 800,
        chunk_overlap: int = 150,
    ) -> tuple[DocumentRecord, bool]:
        """
        Validate, extract, chunk, embed, and save an uploaded PDF.

        Returns `(record, was_duplicate)`.
        """
        if not filename.lower().endswith(".pdf"):
            raise DocumentLoadError(f"'{filename}' is not a PDF file.")

        if len(file_bytes) == 0:
            raise DocumentLoadError(f"'{filename}' is empty (0 bytes).")

        max_bytes = self.max_upload_size_mb * 1024 * 1024
        if len(file_bytes) > max_bytes:
            raise DocumentLoadError(
                f"'{filename}' exceeds the {self.max_upload_size_mb} MB upload size limit."
            )

        file_hash = self.compute_sha256(file_bytes)
        existing = self.find_by_hash(file_hash)
        if existing:
            logger.info("Duplicate upload skipped: '%s' matches '%s'", filename, existing.filename)
            return existing, True

        document_id = f"doc_{uuid.uuid4().hex[:12]}"
        safe_storage_path = self.upload_dir / f"{document_id}.pdf"
        safe_storage_path.write_bytes(file_bytes)

        try:
            page_docs, total_pages = load_pdf_documents(
                file_path=safe_storage_path,
                document_name=Path(filename).name,
                document_id=document_id,
                max_size_mb=self.max_upload_size_mb,
            )
            chunks = split_documents(
                page_docs,
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
            )
            if not chunks:
                raise DocumentLoadError(f"No text chunks could be created from '{filename}'.")

            self.vector_store.add_chunks(chunks=chunks, document_id=document_id)
        except Exception:
            # Roll back stored PDF if extraction, chunking, or vector storage fails
            if safe_storage_path.exists():
                safe_storage_path.unlink(missing_ok=True)
            raise

        record = DocumentRecord(
            document_id=document_id,
            filename=Path(filename).name,
            stored_path=str(safe_storage_path),
            file_hash=file_hash,
            size_bytes=len(file_bytes),
            page_count=total_pages,
            chunk_count=len(chunks),
            uploaded_at=datetime.now(timezone.utc).isoformat(),
        )

        records = self._load_manifest()
        records.append(record)
        self._save_manifest(records)
        return record, False

    def delete_document(self, document_id: str) -> bool:
        """Delete a document from disk, manifest, and ChromaDB vector store."""
        records = self._load_manifest()
        target = next((r for r in records if r.document_id == document_id), None)
        if target is None:
            return False

        # 1. Remove associated embeddings from ChromaDB
        self.vector_store.delete_document(document_id)

        # 2. Remove local PDF file safely inside upload_dir
        stored = Path(target.stored_path).resolve()
        upload_root = self.upload_dir.resolve()
        if stored.parent == upload_root and stored.exists():
            stored.unlink(missing_ok=True)

        # 3. Update manifest
        updated = [r for r in records if r.document_id != document_id]
        self._save_manifest(updated)
        logger.info("Deleted document '%s' (%s)", target.filename, document_id)
        return True
