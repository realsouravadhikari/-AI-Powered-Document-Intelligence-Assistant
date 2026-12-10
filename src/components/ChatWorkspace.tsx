import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  PanelLeft,
  RotateCcw,
  Send,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage, DocumentItem, SourceReference } from "../types";

interface ChatWorkspaceProps {
  documents: DocumentItem[];
  selectedDocumentId: string;
  messages: ChatMessage[];
  isAsking: boolean;
  onAskQuestion: (question: string) => Promise<void>;
  onClearChat: () => void;
  onOpenMobileSidebar: () => void;
  onLoadSample: () => Promise<void>;
  isUploading: boolean;
}

const EXAMPLE_QUESTIONS = [
  "What is the company's leave policy?",
  "What are the employee eligibility criteria?",
  "Summarise the important points of this document.",
  "What does the document say about employee benefits?",
  "Which section discusses termination policies?",
];

function SourceReferencePanel({ sources }: { sources: SourceReference[] }) {
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  if (!sources || sources.length === 0) return null;

  const toggleSource = (key: string) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="mt-4 pt-3 border-t border-slate-200">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
        <BookOpen className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
        <span>Source References</span>
        <span aria-hidden="true" className="text-slate-400">
          ·
        </span>
        <span className="font-mono tabular-nums text-slate-500 font-normal">
          {sources.length} {sources.length === 1 ? "excerpt" : "excerpts"}
        </span>
      </div>

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/70">
        {sources.map((src, idx) => {
          const key = `${src.chunkId}-${idx}`;
          const isExpanded = Boolean(expandedMap[key]);
          const scorePercent = Math.round(Math.max(0, Math.min(1, src.score)) * 100);
          return (
            <div key={key} className="px-3 py-2.5">
              <button
                type="button"
                onClick={() => toggleSource(key)}
                className="w-full flex items-center justify-between gap-3 text-left group focus-visible:outline-none"
              >
                <div className="min-w-0 flex items-center gap-2 text-xs">
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    {idx + 1}.
                  </span>
                  <span className="font-medium text-slate-900 truncate">
                    {src.documentName}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 shrink-0">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-blue-700 shrink-0">
                    Page {src.pageNumber}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 shrink-0 hidden sm:inline">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 shrink-0 hidden sm:inline">
                    {scorePercent}% match
                  </span>
                </div>
                <span className="text-slate-400 group-hover:text-slate-700 shrink-0">
                  {isExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              {isExpanded ? (
                <p className="mt-2 text-xs text-slate-700 leading-relaxed whitespace-pre-line pl-5">
                  {src.excerpt}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 line-clamp-2 pl-5">
                  {src.excerpt}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ChatWorkspace({
  documents,
  selectedDocumentId,
  messages,
  isAsking,
  onAskQuestion,
  onClearChat,
  onOpenMobileSidebar,
  onLoadSample,
  isUploading,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeDoc =
    selectedDocumentId === "all"
      ? null
      : documents.find((d) => d.id === selectedDocumentId) ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAsking]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isAsking || documents.length === 0) return;
    setInput("");
    await onAskQuestion(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-[calc(100vh-3.5rem)] bg-slate-50">
      {/* Workspace Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0"
          >
            <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Documents ({documents.length})</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Search Scope</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">
                {activeDoc ? activeDoc.name : "All Uploaded Documents"}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearChat}
          disabled={messages.length === 0 || isAsking}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Clear Chat</span>
        </button>
      </div>

      {/* Conversation Feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto">
          {messages.length === 0 ? (
            <div className="py-8 sm:py-12">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Your intelligent document assistant
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
                Upload PDF documents in the sidebar and ask natural-language questions.
                DocuMind retrieves relevant passages via semantic vector search and grounds
                every answer with document names, page numbers, and source excerpts.
              </p>

              {documents.length === 0 && (
                <div className="mt-6 p-5 bg-white border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Start with a sample company handbook
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      Index a 5-page HR policy PDF through the full extraction, chunking, and embedding pipeline in one click.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => void onLoadSample()}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {isUploading ? "Indexing PDF..." : "Load Sample Policy PDF"}
                  </button>
                </div>
              )}

              <div className="mt-8">
                <h2 className="text-xs font-semibold text-slate-500 mb-3">
                  Example Questions
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {EXAMPLE_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={documents.length === 0 || isAsking}
                      onClick={() => void onAskQuestion(q)}
                      className="text-left p-3.5 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-50 disabled:hover:border-slate-200 disabled:hover:bg-white rounded-lg transition-colors duration-150"
                    >
                      <span className="text-xs sm:text-sm font-medium text-slate-800 leading-snug block">
                        {q}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {messages.map((msg) => {
                const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] sm:max-w-[75%]">
                        <div className="bg-blue-700 text-white px-4 py-3 rounded-xl text-sm leading-relaxed">
                          {msg.content}
                        </div>
                        <div className="mt-1 text-right text-[11px] text-slate-400 font-mono tabular-nums">
                          You · {timeStr}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="w-full bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-display font-semibold text-slate-900">
                            DocuMind
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {timeStr}
                          </span>
                        </div>
                        {msg.grounded === false && !msg.error && (
                          <span className="text-[11px] font-medium text-amber-700">
                            Not found in documents
                          </span>
                        )}
                      </div>

                      {msg.error ? (
                        <div className="flex items-start gap-2 text-sm text-red-700">
                          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                          <span>{msg.error}</span>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                          {msg.content}
                        </div>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <SourceReferencePanel sources={msg.sources} />
                      )}
                    </div>
                  </div>
                );
              })}

              {isAsking && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center gap-2.5 text-sm text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                    <span>Searching vector store and generating grounded answer...</span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Chat Composer */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-8 py-4 shrink-0">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
          <div className="flex items-end gap-2.5 bg-slate-50 border border-slate-300 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/20 rounded-xl p-2 transition-all">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={documents.length === 0 || isAsking}
              placeholder={
                documents.length === 0
                  ? "Upload a PDF document in the sidebar to begin asking questions..."
                  : activeDoc
                  ? `Ask a question about ${activeDoc.name}...`
                  : "Ask a natural-language question about your uploaded PDFs..."
              }
              className="flex-1 bg-transparent resize-none px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed max-h-36"
            />
            <button
              type="submit"
              disabled={documents.length === 0 || isAsking || !input.trim()}
              aria-label="Send question"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask</span>
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3 h-3" aria-hidden="true" />
              Answers are restricted strictly to uploaded PDF text
            </span>
            <span className="hidden sm:inline">Press Enter to send · Shift+Enter for new line</span>
          </div>
        </form>
      </div>
    </div>
  );
}
