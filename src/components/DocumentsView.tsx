import {
  FileText,
  Loader2,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DocumentChunk, DocumentItem } from "../types";
import { formatBytes } from "./DocumentSidebar";

interface DocumentsViewProps {
  documents: DocumentItem[];
  onUploadFiles: (files: File[], chunkSize: number, chunkOverlap: number) => Promise<void>;
  onLoadSample: (chunkSize: number, chunkOverlap: number) => Promise<void>;
  onDeleteDocument: (id: string) => Promise<void>;
  isUploading: boolean;
}

export function DocumentsView({
  documents,
  onUploadFiles,
  onLoadSample,
  onDeleteDocument,
  isUploading,
}: DocumentsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(
    documents[0]?.id ?? null
  );
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredDocs = documents.filter((doc) =>
    doc.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  useEffect(() => {
    if (documents.length === 0) {
      setInspectedDocId(null);
      setChunks([]);
      return;
    }
    if (!inspectedDocId || !documents.some((d) => d.id === inspectedDocId)) {
      setInspectedDocId(documents[0].id);
    }
  }, [documents, inspectedDocId]);

  useEffect(() => {
    if (!inspectedDocId) return;
    let active = true;
    setLoadingChunks(true);
    fetch(`/api/documents/${encodeURIComponent(inspectedDocId)}/chunks`)
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setChunks(Array.isArray(data.chunks) ? data.chunks : []);
        }
      })
      .catch(() => {
        if (active) setChunks([]);
      })
      .finally(() => {
        if (active) setLoadingChunks(false);
      });
    return () => {
      active = false;
    };
  }, [inspectedDocId]);

  const inspectedDoc = documents.find((d) => d.id === inspectedDocId) ?? null;

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteDocument(id);
    } finally {
      setDeletingId(null);
    }
  };

  const totalPages = documents.reduce((sum, d) => sum + d.pageCount, 0);
  const totalChunks = documents.reduce((sum, d) => sum + d.chunkCount, 0);
  const totalBytes = documents.reduce((sum, d) => sum + d.sizeBytes, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Document Library &amp; Chunk Inspector
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect indexed PDFs, verify page-level chunk splits, or remove documents and their embeddings.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) {
                void onUploadFiles(files, 800, 150);
              }
              if (fileInputRef.current) fileInputRef.current.value = "";
            }}
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => void onLoadSample(800, 150)}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Load Sample PDF
          </button>
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>{isUploading ? "Indexing..." : "Upload PDFs"}</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-6 border-b border-slate-200">
        <div>
          <span className="text-xs text-slate-500">Indexed Documents</span>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {documents.length}
          </p>
        </div>
        <div>
          <span className="text-xs text-slate-500">Total Pages Parsed</span>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {totalPages}
          </p>
        </div>
        <div>
          <span className="text-xs text-slate-500">Stored Vector Chunks</span>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {totalChunks}
          </p>
        </div>
        <div>
          <span className="text-xs text-slate-500">Library Footprint</span>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatBytes(totalBytes)}
          </p>
        </div>
      </div>

      {documents.length === 0 ? (
        <div className="mt-8 p-12 bg-white border border-slate-200 rounded-xl text-center">
          <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            No documents indexed yet
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Upload your first PDF or load the included 5-page sample handbook to inspect extracted chunks and page metadata.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void onLoadSample(800, 150)}
              disabled={isUploading}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Load Sample Policy PDF
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Document Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter documents by filename..."
                className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Document</th>
                    <th className="py-2.5 px-3 text-right">Pages</th>
                    <th className="py-2.5 px-3 text-right">Chunks</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredDocs.map((doc) => {
                    const isSelected = doc.id === inspectedDocId;
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => setInspectedDocId(doc.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 truncate max-w-[260px]">
                            {doc.name}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {doc.chunkSize} chars · {doc.chunkOverlap} overlap
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {doc.pageCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {doc.chunkCount}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatBytes(doc.sizeBytes)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={deletingId === doc.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDelete(doc.id);
                            }}
                            aria-label={`Delete ${doc.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors"
                          >
                            {deletingId === doc.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Extracted Chunk Inspector */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900 truncate">
                {inspectedDoc ? inspectedDoc.name : "Chunk Inspector"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {inspectedDoc
                  ? `${inspectedDoc.chunkCount} chunks preserved with page metadata`
                  : "Select a document to view extracted text chunks"}
              </p>
            </div>

            <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100">
              {loadingChunks ? (
                <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  <span>Loading document chunks...</span>
                </div>
              ) : (
                chunks.map((chunk) => (
                  <div key={chunk.chunkId} className="p-4">
                    <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 mb-1.5">
                      <span className="text-blue-700 font-medium">
                        Chunk #{chunk.chunkIndex + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Page {chunk.pageNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{chunk.charCount} chars</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                      {chunk.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
