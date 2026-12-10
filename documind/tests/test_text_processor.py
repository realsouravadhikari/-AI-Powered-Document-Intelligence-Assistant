"""Unit tests for overlapping text chunking and metadata preservation."""

from __future__ import annotations

import pytest
from langchain_core.documents import Document

from src.text_processor import split_documents


def test_split_documents_creates_overlapping_chunks_with_metadata() -> None:
    long_text = " ".join([f"Sentence number {i} discusses employee leave policy." for i in range(40)])
    source_docs = [
        Document(
            page_content=long_text,
            metadata={"document_name": "Handbook.pdf", "document_id": "doc_01", "page": 3},
        )
    ]

    chunks = split_documents(source_docs, chunk_size=300, chunk_overlap=60)

    assert len(chunks) > 2
    for idx, chunk in enumerate(chunks):
        assert len(chunk.page_content) <= 300
        assert chunk.metadata["document_name"] == "Handbook.pdf"
        assert chunk.metadata["document_id"] == "doc_01"
        assert chunk.metadata["page"] == 3
        assert chunk.metadata["chunk_index"] == idx
        assert chunk.metadata["char_count"] == len(chunk.page_content)


def test_split_documents_handles_empty_input() -> None:
    assert split_documents([], chunk_size=500, chunk_overlap=100) == []


def test_split_documents_validates_chunk_parameters() -> None:
    doc = [Document(page_content="Sample content", metadata={"page": 1})]

    with pytest.raises(ValueError, match="chunk_size"):
        split_documents(doc, chunk_size=50, chunk_overlap=10)

    with pytest.raises(ValueError, match="chunk_overlap"):
        split_documents(doc, chunk_size=300, chunk_overlap=300)
