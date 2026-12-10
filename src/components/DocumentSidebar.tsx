import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  Loader2,
  SlidersHorizontal,
  Trash2,
  Upload,
  AlertCircle,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import type { DocumentItem, UploadOutcome } from "../types";

interface DocumentSidebarProps {
  documents: DocumentItem[];
  selectedDocumentId: string;
  onSelectDocument: (id: string) => void;
  onUploadFiles: (files: File[], chunkSize: number, chunkOverlap: number) => Promise<void>;
  onLoadSample: (chunkSize: number, chunkOverlap: number) => Promise<void>;
  onDeleteDocument: (id: string) => Promise<void>;
  isUploading: boolean;
  uploadStatusText: string;
  uploadOutcomes: UploadOutcome[];
  onClearOutcomes: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentSidebar({
  documents,
  selectedDocumentId,
  onSelectDocument,
  onUploadFiles,
  onLoadSample,
  onDeleteDocument,
  isUploading,
  uploadStatusText,
  uploadOutcomes,
  onClearOutcomes,
  mobileOpen,
  onCloseMobile,
}: DocumentSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showChunkConfig, setShowChunkConfig] = useState(false);
  const [chunkSize, setChunkSize] = useState(800);
  const [chunkOverlap, setChunkOverlap] = useState(150);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const totalChunks = documents.reduce((acc, doc) => acc + doc.chunkCount, 0);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isUploading) return;
    const files = Array.from(fileList);
    await onUploadFiles(files, chunkSize, chunkOverlap);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    await handleFilesSelected(e.dataTransfer.files);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteDocument(id);
    } finally {
      setDeletingId(null);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Sidebar Header */}
      <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Knowledge Base
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload PDFs to index for grounded Q&amp;A
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close document panel"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Upload Panel */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-4 text-center transition-colors duration-150 ${
            isDragOver
              ? "border-blue-600 bg-blue-50/70"
              : "border-slate-300 bg-slate-50 hover:border-slate-400"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
            disabled={isUploading}
          />

          <Upload className="w-5 h-5 text-blue-700 mx-auto mb-2" aria-hidden="true" />
          <p className="text-xs font-medium text-slate-800">
            Drop PDF files here or browse
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Multiple PDFs · Up to 20 MB per file
          </p>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 w-full px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isUploading ? "Processing PDFs..." : "Select PDF Files"}
          </button>
        </div>

        {/* Instant Sample Policy PDF Loader */}
        <button
          type="button"
          disabled={isUploading}
          onClick={() => onLoadSample(chunkSize, chunkOverlap)}
          className="w-full px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-60 rounded-md transition-colors duration-150 text-center"
        >
          Load Sample Policy PDF (5 Pages)
        </button>

        {/* Configurable Chunking Parameters */}
        <div>
          <button
            type="button"
            onClick={() => setShowChunkConfig((prev) => !prev)}
            className="flex items-center justify-between w-full text-xs text-slate-600 hover:text-slate-900 py-1"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Chunking settings
            </span>
            {showChunkConfig ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showChunkConfig && (
            <div className="mt-2 grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
              <label className="block">
                <span className="block text-[11px] text-slate-500 mb-1">
                  Chunk size
                </span>
                <input
                  type="number"
                  min={200}
                  max={2500}
                  step={50}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value) || 800)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-slate-500 mb-1">
                  Overlap
                </span>
                <input
                  type="number"
                  min={0}
                  max={400}
                  step={25}
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </label>
            </div>
          )}
        </div>

        {/* Active Processing Indicator */}
        {isUploading && (
          <div
            role="status"
            className="flex items-start gap-2 p-2.5 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-900"
          >
            <Loader2 className="w-3.5 h-3.5 mt-0.5 animate-spin shrink-0 text-blue-700" />
            <span>{uploadStatusText || "Extracting text and generating embeddings..."}</span>
          </div>
        )}

        {/* Upload Outcomes */}
        {uploadOutcomes.length > 0 && !isUploading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Latest upload</span>
              <button
                type="button"
                onClick={onClearOutcomes}
                className="text-slate-500 hover:text-slate-800 underline"
              >
                Dismiss
              </button>
            </div>
            {uploadOutcomes.map((outcome, idx) => (
              <div
                key={`${outcome.fileName}-${idx}`}
                className={`flex items-start gap-2 p-2 rounded-md border text-xs ${
                  outcome.status === "error"
                    ? "bg-red-50 border-red-200 text-red-800"
                    : outcome.status === "duplicate"
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-emerald-50 border-emerald-200 text-emerald-900"
                }`}
              >
                {outcome.status === "error" ? (
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                )}
                <span className="leading-snug">{outcome.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Uploaded Documents List */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="flex items-center justify-between px-1 mb-2">
          <span className="text-xs font-semibold text-slate-700">
            Uploaded Documents
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {documents.length}
          </span>
        </div>

        {documents.length === 0 ? (
          <div className="px-2 py-8 text-center">
            <FolderOpen className="w-6 h-6 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-xs text-slate-500 leading-relaxed">
              No PDFs indexed yet. Upload a document above or load the sample policy handbook.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {/* Scope: All Documents */}
            <button
              type="button"
              onClick={() => {
                onSelectDocument("all");
                onCloseMobile();
              }}
              className={`w-full text-left px-2.5 py-2 rounded-md text-xs font-medium transition-colors duration-150 ${
                selectedDocumentId === "all"
                  ? "bg-blue-50 text-blue-800"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              All Uploaded Documents
              <span className="block text-[11px] font-normal text-slate-500 mt-0.5 tabular-nums">
                {documents.length} {documents.length === 1 ? "file" : "files"} · {totalChunks} chunks
              </span>
            </button>

            <div className="h-px bg-slate-100 my-1.5" />

            {documents.map((doc) => {
              const isSelected = selectedDocumentId === doc.id;
              const isDeleting = deletingId === doc.id;
              return (
                <div
                  key={doc.id}
                  className={`group flex items-start gap-2 px-2.5 py-2 rounded-md transition-colors duration-150 ${
                    isSelected ? "bg-blue-50" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDocument(doc.id);
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 text-left focus-visible:outline-none"
                  >
                    <div className="flex items-center gap-1.5">
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? "text-blue-700" : "text-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        title={doc.name}
                        className={`text-xs font-medium truncate ${
                          isSelected ? "text-blue-900" : "text-slate-800"
                        }`}
                      >
                        {doc.name}
                      </span>
                    </div>
                    <div className="mt-1 pl-5 text-[11px] text-slate-500 font-mono tabular-nums flex items-center gap-1.5 truncate">
                      <span>{doc.pageCount}p</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.chunkCount} chunks</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(doc.sizeBytes)}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    disabled={isDeleting}
                    title={`Remove ${doc.name}`}
                    aria-label={`Remove ${doc.name}`}
                    className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                  >
                    {isDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Honest Application Status Footer */}
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 tabular-nums">
        {documents.length > 0 ? (
          <span>
            Ready · {documents.length} {documents.length === 1 ? "PDF" : "PDFs"} · {totalChunks} vectors indexed
          </span>
        ) : (
          <span>Waiting for first PDF upload</span>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 h-[calc(100vh-3.5rem)] sticky top-14">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-80 max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
