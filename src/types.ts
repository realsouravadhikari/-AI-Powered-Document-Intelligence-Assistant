export type ActiveView = "assistant" | "documents" | "architecture" | "python";

export interface DocumentItem {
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

export interface DocumentChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  content: string;
  charCount: number;
}

export interface SourceReference {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  score: number;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  grounded?: boolean;
  sources?: SourceReference[];
  error?: string;
}

export interface UploadOutcome {
  fileName: string;
  status: "indexed" | "duplicate" | "error";
  message: string;
  document?: DocumentItem;
}

export interface PythonFileEntry {
  path: string;
  name: string;
  sizeBytes: number;
  category: "core" | "tests" | "docs" | "config";
}
