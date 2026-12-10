"""Persistent local ChromaDB vector store wrapper."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, List, Tuple

from langchain_chroma import Chroma
from langchain_core.documents import Document

logger = logging.getLogger(__name__)


class VectorStoreError(Exception):
    """Raised when ChromaDB cannot store, query, or delete embeddings."""


class VectorStoreManager:
    """Manages local ChromaDB persistence, similarity search, and document deletion."""

    def __init__(
        self,
        embedding_function: Any,
        persist_directory: str | Path | None = None,
        collection_name: str | None = None,
    ) -> None:
        self.persist_directory = Path(
            persist_directory or os.getenv("CHROMA_PERSIST_DIR", "data/chroma_db")
        )
        self.persist_directory.mkdir(parents=True, exist_ok=True)
        self.collection_name = collection_name or os.getenv(
            "CHROMA_COLLECTION_NAME", "documind_documents"
        )

        try:
            self._store = Chroma(
                collection_name=self.collection_name,
                embedding_function=embedding_function,
                persist_directory=str(self.persist_directory),
            )
        except Exception as exc:
            logger.exception("Failed to initialize ChromaDB at %s", self.persist_directory)
            raise VectorStoreError(
                f"Could not open local ChromaDB storage at '{self.persist_directory}': {exc}"
            ) from exc

    def add_chunks(self, chunks: List[Document], document_id: str) -> List[str]:
        """Store chunk documents with deterministic IDs scoped to a document_id."""
        if not chunks:
            return []
        ids = [f"{document_id}_chunk_{idx}" for idx in range(len(chunks))]
        try:
            for chunk in chunks:
                chunk.metadata["document_id"] = document_id
            self._store.add_documents(documents=chunks, ids=ids)
            logger.info("Indexed %d chunks in ChromaDB for document_id=%s", len(chunks), document_id)
            return ids
        except Exception as exc:
            logger.exception("Failed adding chunks to ChromaDB for %s", document_id)
            raise VectorStoreError(f"Failed to store document embeddings: {exc}") from exc

    def similarity_search(
        self,
        query: str,
        k: int = 4,
        document_id: str | None = None,
    ) -> List[Tuple[Document, float]]:
        """
        Retrieve top-k most relevant chunks with relevance scores in [0, 1].

        Optionally restricts search to a single document_id to prevent cross-document mixing.
        """
        search_filter = {"document_id": document_id} if document_id else None
        try:
            return self._store.similarity_search_with_relevance_scores(
                query=query,
                k=k,
                filter=search_filter,
            )
        except Exception as exc:
            logger.exception("ChromaDB similarity search failed")
            raise VectorStoreError(f"Vector search failed: {exc}") from exc

    def delete_document(self, document_id: str) -> int:
        """Delete all vector embeddings belonging to the given document_id."""
        try:
            existing = self._store.get(where={"document_id": document_id})
            ids = existing.get("ids", []) if isinstance(existing, dict) else []
            if not ids:
                return 0
            self._store.delete(ids=ids)
            logger.info("Deleted %d embeddings from ChromaDB for document_id=%s", len(ids), document_id)
            return len(ids)
        except Exception as exc:
            logger.exception("Failed deleting embeddings for %s", document_id)
            raise VectorStoreError(f"Could not delete document embeddings: {exc}") from exc

    def count_chunks(self) -> int:
        """Return total number of stored chunks in the local collection."""
        try:
            return int(self._store._collection.count())
        except Exception:
            return 0
