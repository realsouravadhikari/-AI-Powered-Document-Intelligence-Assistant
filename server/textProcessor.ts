import type { ExtractedPage } from "./pdfExtractor.ts";

export interface TextChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  charCount: number;
}

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
}

export const DEFAULT_CHUNK_SIZE = 800;
export const DEFAULT_CHUNK_OVERLAP = 150;

export function normalizeChunkingOptions(
  chunkSize?: number,
  chunkOverlap?: number
): ChunkingOptions {
  const safeSize = Math.min(
    2500,
    Math.max(200, Math.round(Number(chunkSize) || DEFAULT_CHUNK_SIZE))
  );
  const rawOverlap =
    chunkOverlap !== undefined && !Number.isNaN(Number(chunkOverlap))
      ? Math.round(Number(chunkOverlap))
      : DEFAULT_CHUNK_OVERLAP;
  const safeOverlap = Math.min(Math.floor(safeSize * 0.5), Math.max(0, rawOverlap));
  return { chunkSize: safeSize, chunkOverlap: safeOverlap };
}

function findSplitPoint(text: string, maxEnd: number): number {
  if (maxEnd >= text.length) return text.length;
  const searchStart = Math.max(0, Math.floor(maxEnd * 0.6));
  const slice = text.slice(searchStart, maxEnd);

  const separators = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "];
  for (const sep of separators) {
    const idx = slice.lastIndexOf(sep);
    if (idx !== -1) {
      return searchStart + idx + sep.length;
    }
  }
  return maxEnd;
}

export function splitPagesIntoChunks(params: {
  documentId: string;
  documentName: string;
  pages: ExtractedPage[];
  options?: Partial<ChunkingOptions>;
}): TextChunk[] {
  const { documentId, documentName, pages } = params;
  const { chunkSize, chunkOverlap } = normalizeChunkingOptions(
    params.options?.chunkSize,
    params.options?.chunkOverlap
  );

  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const text = page.text.trim();
    if (!text) continue;

    let start = 0;
    while (start < text.length) {
      const end = findSplitPoint(text, start + chunkSize);
      const piece = text.slice(start, end).trim();

      if (piece.length > 0) {
        chunks.push({
          chunkId: `${documentId}_chunk_${globalIndex}`,
          documentId,
          documentName,
          pageNumber: page.pageNumber,
          chunkIndex: globalIndex,
          content: piece,
          charCount: piece.length,
        });
        globalIndex++;
      }

      if (end >= text.length) break;
      const nextStart = Math.max(end - chunkOverlap, start + 1);
      start = nextStart;
    }
  }

  return chunks;
}
