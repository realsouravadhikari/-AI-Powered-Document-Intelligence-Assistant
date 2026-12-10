"""PDF validation and page-by-page text extraction using PyPDF."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import List

from langchain_core.documents import Document
from pypdf import PdfReader
from pypdf.errors import PdfReadError

logger = logging.getLogger(__name__)


class DocumentLoadError(Exception):
    """Raised when a PDF cannot be validated or contains no extractable text."""


def validate_pdf_file(file_path: str | Path, max_size_mb: int = 20) -> Path:
    """Validate that a file exists, is a PDF, has valid header bytes, and fits the size limit."""
    path = Path(file_path)

    if not path.exists() or not path.is_file():
        raise DocumentLoadError(f"File not found: {path.name}")

    if path.suffix.lower() != ".pdf":
        raise DocumentLoadError(
            f"Unsupported file type '{path.suffix}'. Please upload a .pdf document."
        )

    size_bytes = path.stat().st_size
    if size_bytes == 0:
        raise DocumentLoadError(f"'{path.name}' is empty (0 bytes).")

    max_bytes = max_size_mb * 1024 * 1024
    if size_bytes > max_bytes:
        raise DocumentLoadError(
            f"'{path.name}' exceeds the maximum upload limit of {max_size_mb} MB."
        )

    # Verify PDF magic header per PDF specification
    with path.open("rb") as f:
        header = f.read(1024)
    if b"%PDF-" not in header:
        raise DocumentLoadError(
            f"'{path.name}' does not contain a valid PDF header and may be corrupted."
        )

    return path


def load_pdf_documents(
    file_path: str | Path,
    document_name: str | None = None,
    document_id: str | None = None,
    max_size_mb: int = 20,
) -> tuple[List[Document], int]:
    """
    Extract text page-by-page from a PDF and return LangChain Documents plus total page count.

    Preserves `document_name`, `document_id`, and 1-based `page` number in each document's metadata.
    """
    validated_path = validate_pdf_file(file_path, max_size_mb=max_size_mb)
    display_name = document_name or validated_path.name

    try:
        reader = PdfReader(str(validated_path))
    except PdfReadError as exc:
        logger.warning("Corrupted PDF '%s': %s", display_name, exc)
        raise DocumentLoadError(
            f"'{display_name}' appears to be corrupted or unreadable."
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error opening PDF '%s'", display_name)
        raise DocumentLoadError(f"Could not open '{display_name}': {exc}") from exc

    if reader.is_encrypted:
        raise DocumentLoadError(
            f"'{display_name}' is encrypted or password-protected. Please unlock it first."
        )

    total_pages = len(reader.pages)
    if total_pages == 0:
        raise DocumentLoadError(f"'{display_name}' contains zero pages.")

    extracted_docs: List[Document] = []
    for page_idx, page in enumerate(reader.pages, start=1):
        try:
            raw_text = page.extract_text() or ""
        except Exception as exc:
            logger.warning("Failed to extract page %d of '%s': %s", page_idx, display_name, exc)
            continue

        cleaned = "\n".join(line.strip() for line in raw_text.splitlines() if line.strip()).strip()
        if cleaned:
            metadata = {
                "source": display_name,
                "document_name": display_name,
                "page": page_idx,
                "total_pages": total_pages,
            }
            if document_id:
                metadata["document_id"] = document_id

            extracted_docs.append(Document(page_content=cleaned, metadata=metadata))

    if not extracted_docs:
        raise DocumentLoadError(
            f"'{display_name}' contains no extractable text. "
            "It may be a scanned image-only PDF."
        )

    logger.info(
        "Extracted text from %d/%d pages of '%s'",
        len(extracted_docs),
        total_pages,
        display_name,
    )
    return extracted_docs, total_pages
