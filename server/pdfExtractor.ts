import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface PdfExtractionResult {
  pageCount: number;
  pages: ExtractedPage[];
  totalCharacters: number;
}

export class PdfValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "PdfValidationError";
    this.statusCode = statusCode;
  }
}

export function validatePdfBuffer(buffer: Buffer, originalName: string): void {
  if (!originalName.toLowerCase().endsWith(".pdf")) {
    throw new PdfValidationError(
      `"${originalName}" is not a PDF file. Please upload files with a .pdf extension.`
    );
  }
  if (!buffer || buffer.length === 0) {
    throw new PdfValidationError(`"${originalName}" is empty (0 bytes).`);
  }
  // Verify %PDF- magic header within the first 1024 bytes (per PDF specification)
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  if (!headerSlice.includes("%PDF-")) {
    throw new PdfValidationError(
      `"${originalName}" does not appear to be a valid PDF file (invalid file signature).`
    );
  }
}

export async function extractTextFromPdf(
  buffer: Buffer,
  originalName: string
): Promise<PdfExtractionResult> {
  validatePdfBuffer(buffer, originalName);

  const uint8Array = new Uint8Array(buffer);
  let pdfDoc;

  try {
    const loadingTask = getDocument({
      data: uint8Array,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const errorObj = err as { name?: string; message?: string };
    const message = (errorObj?.message || "").toLowerCase();
    if (errorObj?.name === "PasswordException" || message.includes("password") || message.includes("encrypted")) {
      throw new PdfValidationError(
        `"${originalName}" is password-protected or encrypted and cannot be read. Please unlock the PDF and try again.`
      );
    }
    throw new PdfValidationError(
      `"${originalName}" appears to be corrupted or unreadable as a PDF.`
    );
  }

  try {
    const pageCount = pdfDoc.numPages;
    if (pageCount === 0) {
      throw new PdfValidationError(`"${originalName}" contains 0 pages.`);
    }

    const pages: ExtractedPage[] = [];
    let totalCharacters = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = "";

      for (const rawItem of textContent.items) {
        if ("str" in rawItem) {
          const piece = rawItem.str;
          if (piece) {
            currentLine += currentLine && !currentLine.endsWith(" ") && !piece.startsWith(" ")
              ? ` ${piece}`
              : piece;
          }
          if ("hasEOL" in rawItem && rawItem.hasEOL) {
            const trimmed = currentLine.trim();
            if (trimmed) lines.push(trimmed);
            currentLine = "";
          }
        }
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const cleanedText = lines
        .join("\n")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      if (cleanedText.length > 0) {
        pages.push({ pageNumber: pageNum, text: cleanedText });
        totalCharacters += cleanedText.length;
      }
    }

    if (totalCharacters === 0) {
      throw new PdfValidationError(
        `"${originalName}" contains no extractable text. It may be a scanned image-only PDF.`
      );
    }

    return {
      pageCount,
      pages,
      totalCharacters,
    };
  } finally {
    await pdfDoc.cleanup();
  }
}
