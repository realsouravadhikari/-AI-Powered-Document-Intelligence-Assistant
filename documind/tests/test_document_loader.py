"""Unit tests for PDF validation and text extraction (no live Ollama required)."""

from __future__ import annotations

from pathlib import Path
import pytest
from pypdf import PdfWriter

from src.document_loader import DocumentLoadError, load_pdf_documents


def _create_minimal_text_pdf(target: Path, text: str) -> Path:
    """Create a valid single-page PDF containing selectable text without extra dependencies."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET"
    objects = [
        "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj",
        "2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj",
        "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj",
        "4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        "/Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj",
        f"5 0 obj\n<< /Length {len(stream.encode('utf-8'))} >>\nstream\n{stream}\nendstream\nendobj",
    ]
    parts = ["%PDF-1.4\n"]
    offsets = [0]
    offset = len(parts[0].encode("utf-8"))
    for obj in objects:
        offsets.append(offset)
        entry = f"{obj}\n"
        parts.append(entry)
        offset += len(entry.encode("utf-8"))

    xref_start = offset
    xref = ["xref", f"0 {len(objects) + 1}", "0000000000 65535 f "]
    for pos in offsets[1:]:
        xref.append(f"{pos:010d} 00000 n ")
    trailer = "\n".join(
        xref
        + [
            "trailer",
            f"<< /Size {len(objects) + 1} /Root 1 0 R >>",
            "startxref",
            str(xref_start),
            "%%EOF",
        ]
    )
    parts.append(trailer)
    target.write_bytes("".join(parts).encode("utf-8"))
    return target


def test_load_valid_pdf_preserves_text_and_metadata(tmp_path: Path) -> None:
    pdf_path = _create_minimal_text_pdf(
        tmp_path / "policy.pdf",
        "Employees receive 20 days of annual paid leave.",
    )
    docs, total_pages = load_pdf_documents(
        pdf_path, document_name="CompanyPolicy.pdf", document_id="doc_123"
    )

    assert total_pages == 1
    assert len(docs) == 1
    assert "20 days of annual paid leave" in docs[0].page_content
    assert docs[0].metadata["document_name"] == "CompanyPolicy.pdf"
    assert docs[0].metadata["document_id"] == "doc_123"
    assert docs[0].metadata["page"] == 1


def test_rejects_non_pdf_extension(tmp_path: Path) -> None:
    txt_file = tmp_path / "notes.txt"
    txt_file.write_text("plain text", encoding="utf-8")

    with pytest.raises(DocumentLoadError, match="Unsupported file type"):
        load_pdf_documents(txt_file)


def test_rejects_empty_file(tmp_path: Path) -> None:
    empty_pdf = tmp_path / "empty.pdf"
    empty_pdf.write_bytes(b"")

    with pytest.raises(DocumentLoadError, match="empty"):
        load_pdf_documents(empty_pdf)


def test_rejects_blank_pdf_without_extractable_text(tmp_path: Path) -> None:
    blank_pdf = tmp_path / "blank.pdf"
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    with blank_pdf.open("wb") as f:
        writer.write(f)

    with pytest.raises(DocumentLoadError, match="no extractable text"):
        load_pdf_documents(blank_pdf)


def test_rejects_corrupted_pdf(tmp_path: Path) -> None:
    corrupted = tmp_path / "broken.pdf"
    corrupted.write_bytes(b"%PDF-1.4\nnot valid pdf structure at all")

    with pytest.raises(DocumentLoadError):
        load_pdf_documents(corrupted)
