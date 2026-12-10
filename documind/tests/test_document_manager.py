"""Unit tests for document management, duplicate prevention, and deletion."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List

from langchain_core.documents import Document

from src.document_manager import DocumentManager
from tests.test_document_loader import _create_minimal_text_pdf


class FakeVectorStore:
    """In-memory vector store double so tests run fast without ChromaDB or Ollama."""

    def __init__(self) -> None:
        self.chunks_by_doc: Dict[str, List[Document]] = {}

    def add_chunks(self, chunks: List[Document], document_id: str) -> List[str]:
        self.chunks_by_doc[document_id] = list(chunks)
        return [f"{document_id}_{i}" for i in range(len(chunks))]

    def delete_document(self, document_id: str) -> int:
        removed = self.chunks_by_doc.pop(document_id, [])
        return len(removed)


def test_ingest_prevents_duplicates_and_deletes_cleanly(tmp_path: Path) -> None:
    fake_store = FakeVectorStore()
    manager = DocumentManager(
        vector_store=fake_store,
        upload_dir=tmp_path / "uploads",
        manifest_path=tmp_path / "manifest.json",
    )

    sample_pdf = _create_minimal_text_pdf(
        tmp_path / "source.pdf",
        "Section 4 covers health insurance, 401k matching, and annual wellness stipends.",
    )
    pdf_bytes = sample_pdf.read_bytes()

    # First upload should index the document
    record, is_duplicate = manager.ingest_pdf_bytes("benefits.pdf", pdf_bytes)
    assert is_duplicate is False
    assert record.filename == "benefits.pdf"
    assert record.page_count == 1
    assert record.chunk_count >= 1
    assert record.document_id in fake_store.chunks_by_doc
    assert Path(record.stored_path).exists()

    # Uploading identical bytes under a new filename must be skipped as duplicate
    dup_record, is_duplicate_second = manager.ingest_pdf_bytes("benefits_copy.pdf", pdf_bytes)
    assert is_duplicate_second is True
    assert dup_record.document_id == record.document_id
    assert len(manager.list_documents()) == 1

    # Deleting the document removes manifest record, disk PDF, and vector embeddings
    deleted = manager.delete_document(record.document_id)
    assert deleted is True
    assert len(manager.list_documents()) == 0
    assert record.document_id not in fake_store.chunks_by_doc
    assert not Path(record.stored_path).exists()


def test_delete_unknown_document_returns_false(tmp_path: Path) -> None:
    manager = DocumentManager(
        vector_store=FakeVectorStore(),
        upload_dir=tmp_path / "uploads",
        manifest_path=tmp_path / "manifest.json",
    )
    assert manager.delete_document("doc_does_not_exist") is False
