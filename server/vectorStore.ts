import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { TextChunk } from "./textProcessor.ts";

export interface StoredDocument {
  id: string;
  name: string;
  storedFileName: string;
  fileHash: string;
  sizeBytes: number;
  pageCount: number;
  chunkCount: number;
  chunkSize: number;
  chunkOverlap: number;
  uploadedAt: string;
}

export interface StoredVectorChunk extends TextChunk {
  embedding: number[];
}

interface VectorStoreSchema {
  documents: StoredDocument[];
  chunks: StoredVectorChunk[];
}

const DATA_ROOT = path.resolve(process.cwd(), "data");
const UPLOADS_DIR = path.resolve(DATA_ROOT, "uploads");
const STORE_FILE = path.resolve(DATA_ROOT, "vector_store.json");

function ensureStorageDirs(): void {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function readStore(): VectorStoreSchema {
  ensureStorageDirs();
  if (!fs.existsSync(STORE_FILE)) {
    return { documents: [], chunks: [] };
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<VectorStoreSchema>;
    return {
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
    };
  } catch {
    return { documents: [], chunks: [] };
  }
}

function writeStore(data: VectorStoreSchema): void {
  ensureStorageDirs();
  const tempFile = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data), "utf-8");
  fs.renameSync(tempFile, STORE_FILE);
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function sanitizeDisplayName(originalName: string): string {
  const base = path.basename(originalName).replace(/[^\w.\- ()]/g, "_").trim();
  return base.slice(0, 140) || "document.pdf";
}

export function listDocuments(): StoredDocument[] {
  return readStore().documents.sort(
    (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
  );
}

export function getDocumentChunks(documentId: string): Omit<StoredVectorChunk, "embedding">[] {
  const store = readStore();
  return store.chunks
    .filter((c) => c.documentId === documentId)
    .map(({ embedding: _embedding, ...rest }) => rest);
}

export function findDuplicateByHash(fileHash: string): StoredDocument | undefined {
  return readStore().documents.find((doc) => doc.fileHash === fileHash);
}

export function saveDocumentAndEmbeddings(params: {
  id: string;
  name: string;
  buffer: Buffer;
  fileHash: string;
  pageCount: number;
  chunkSize: number;
  chunkOverlap: number;
  chunks: TextChunk[];
  embeddings: number[][];
}): StoredDocument {
  ensureStorageDirs();
  const store = readStore();

  const storedFileName = `${params.id}.pdf`;
  const targetPath = path.resolve(UPLOADS_DIR, storedFileName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid file storage path.");
  }
  fs.writeFileSync(targetPath, params.buffer);

  const doc: StoredDocument = {
    id: params.id,
    name: params.name,
    storedFileName,
    fileHash: params.fileHash,
    sizeBytes: params.buffer.length,
    pageCount: params.pageCount,
    chunkCount: params.chunks.length,
    chunkSize: params.chunkSize,
    chunkOverlap: params.chunkOverlap,
    uploadedAt: new Date().toISOString(),
  };

  const vectorChunks: StoredVectorChunk[] = params.chunks.map((chunk, idx) => ({
    ...chunk,
    embedding: params.embeddings[idx],
  }));

  store.documents.push(doc);
  store.chunks.push(...vectorChunks);
  writeStore(store);

  return doc;
}

export function deleteDocumentById(documentId: string): { deleted: boolean; removedChunks: number } {
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(documentId)) {
    return { deleted: false, removedChunks: 0 };
  }

  const store = readStore();
  const docIndex = store.documents.findIndex((d) => d.id === documentId);
  if (docIndex === -1) {
    return { deleted: false, removedChunks: 0 };
  }

  const [removedDoc] = store.documents.splice(docIndex, 1);
  const beforeCount = store.chunks.length;
  store.chunks = store.chunks.filter((c) => c.documentId !== documentId);
  const removedChunks = beforeCount - store.chunks.length;

  writeStore(store);

  if (removedDoc.storedFileName) {
    const filePath = path.resolve(UPLOADS_DIR, path.basename(removedDoc.storedFileName));
    if (filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Ignore cleanup errors if file already removed
      }
    }
  }

  return { deleted: true, removedChunks };
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface SimilaritySearchResult {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  score: number;
}

export function similaritySearch(params: {
  queryEmbedding: number[];
  topK?: number;
  documentId?: string;
  minScore?: number;
}): SimilaritySearchResult[] {
  const { queryEmbedding, topK = 5, documentId, minScore = 0.28 } = params;
  const store = readStore();

  const candidates = documentId
    ? store.chunks.filter((c) => c.documentId === documentId)
    : store.chunks;

  const scored = candidates
    .map((chunk) => ({
      chunkId: chunk.chunkId,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .filter((item) => item.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

export function getStoreStats(): { documentCount: number; chunkCount: number } {
  const store = readStore();
  return {
    documentCount: store.documents.length,
    chunkCount: store.chunks.length,
  };
}
