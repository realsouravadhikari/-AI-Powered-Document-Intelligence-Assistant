"""Text chunking utilities using LangChain's RecursiveCharacterTextSplitter."""

from __future__ import annotations

import logging
from typing import List

from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

logger = logging.getLogger(__name__)


def split_documents(
    documents: List[Document],
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> List[Document]:
    """
    Split page-level Documents into overlapping text chunks while preserving metadata.

    Raises ValueError if chunk parameters are invalid.
    """
    if chunk_size < 100:
        raise ValueError("chunk_size must be at least 100 characters.")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be >= 0 and strictly less than chunk_size.")
    if not documents:
        return []

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        separators=["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " ", ""],
        length_function=len,
    )

    chunks = splitter.split_documents(documents)

    # Attach stable sequential chunk indices and character counts for source citations
    enriched: List[Document] = []
    for idx, chunk in enumerate(chunks):
        content = chunk.page_content.strip()
        if not content:
            continue
        metadata = dict(chunk.metadata)
        metadata["chunk_index"] = idx
        metadata["char_count"] = len(content)
        enriched.append(Document(page_content=content, metadata=metadata))

    logger.info(
        "Split %d page documents into %d chunks (size=%d, overlap=%d)",
        len(documents),
        len(enriched),
        chunk_size,
        chunk_overlap,
    )
    return enriched
