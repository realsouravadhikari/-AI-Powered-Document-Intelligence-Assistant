import { ArrowRight, ChevronDown, ChevronUp, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

interface InterviewItem {
  number: string;
  question: string;
  answer: string;
}

const INGESTION_STEPS = [
  {
    step: "01",
    title: "PDF Upload & Validation",
    detail: "Checks .pdf extension, %PDF- header, 20 MB limit, encryption status, and SHA-256 hash to skip duplicates.",
  },
  {
    step: "02",
    title: "Page Text Extraction",
    detail: "Extracts selectable text page-by-page using PyPDF while recording document_name and 1-based page metadata.",
  },
  {
    step: "03",
    title: "Overlapping Chunking",
    detail: "Splits pages on paragraph and sentence boundaries (default 800 chars, 150 overlap) so rules stay intact.",
  },
  {
    step: "04",
    title: "Embeddings & Vector DB",
    detail: "Encodes every chunk into normalized vectors (all-MiniLM-L6-v2 locally) and stores them in ChromaDB.",
  },
];

const QUERY_STEPS = [
  {
    step: "05",
    title: "Question Embedding",
    detail: "Converts the user's natural-language prompt into the exact same vector space as indexed chunks.",
  },
  {
    step: "06",
    title: "Cosine Similarity Search",
    detail: "Retrieves top-K chunks above a relevance threshold, optionally scoped to one document_id.",
  },
  {
    step: "07",
    title: "Strict Grounded Prompt",
    detail: "Assembles retrieved excerpts + metadata and instructs the LLM to refuse ungrounded claims.",
  },
  {
    step: "08",
    title: "Answer + Source Citations",
    detail: "Returns a concise answer alongside exact document names, page numbers, match scores, and quotes.",
  },
];

function parseInterviewMarkdown(markdown: string): InterviewItem[] {
  const sections = markdown.split(/\n###\s+/).slice(1);
  return sections.map((section, idx) => {
    const [firstLine, ...rest] = section.trim().split("\n");
    const match = firstLine.match(/^(\d+)\.\s*(.+)$/);
    return {
      number: match ? match[1].padStart(2, "0") : String(idx + 1).padStart(2, "0"),
      question: match ? match[2].trim() : firstLine.trim(),
      answer: rest.join("\n").trim(),
    };
  });
}

export function ArchitectureView() {
  const [interviewItems, setInterviewItems] = useState<InterviewItem[]>([]);
  const [search, setSearch] = useState("");
  const [openIndex, setOpenIndex] = useState<string | null>("01");

  useEffect(() => {
    fetch("/api/python-project/file?path=docs/interview_questions.md")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.content === "string") {
          setInterviewItems(parseInterviewMarkdown(data.content));
        }
      })
      .catch(() => {
        setInterviewItems([]);
      });
  }, []);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return interviewItems;
    return interviewItems.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
    );
  }, [interviewItems, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
      {/* Header */}
      <div className="pb-6 border-b border-slate-200">
        <h1 className="font-display text-2xl font-bold text-slate-900">
          RAG Architecture &amp; Technical Interview Prep
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          How DocuMind turns uploaded PDFs into verifiable, citation-backed answers—plus 20
          fresher-friendly interview questions pulled directly from{" "}
          <span className="font-mono text-xs text-slate-800">docs/interview_questions.md</span>.
        </p>
      </div>

      {/* Pipeline Visual Diagram */}
      <section className="space-y-6">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            1. Document Ingestion Pipeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Runs once whenever a new PDF is uploaded and deduplicated
          </p>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            {INGESTION_STEPS.map((item, idx) => (
              <div
                key={item.step}
                className="relative bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {item.step}
                  </span>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mt-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                    {item.detail}
                  </p>
                </div>
                {idx < INGESTION_STEPS.length - 1 && (
                  <ArrowRight
                    className="hidden md:block w-4 h-4 text-slate-300 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 bg-slate-50 rounded-full"
                    aria-hidden="true"
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            2. Question-Answering Pipeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Runs on every user question with strict anti-hallucination guardrails
          </p>
          <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            {QUERY_STEPS.map((item, idx) => (
              <div
                key={item.step}
                className="relative bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {item.step}
                  </span>
                  <h3 className="font-display text-sm font-semibold text-slate-900 mt-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                    {item.detail}
                  </p>
                </div>
                {idx < QUERY_STEPS.length - 1 && (
                  <ArrowRight
                    className="hidden md:block w-4 h-4 text-slate-300 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 bg-slate-50 rounded-full"
                    aria-hidden="true"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 20 Technical Interview Questions */}
      <section className="pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Interview Preparation ({interviewItems.length} Questions)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Clear explanations of RAG, embeddings, ChromaDB, chunking, Ollama, and limitations
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions (e.g. ChromaDB, chunking)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {filteredQuestions.map((item) => {
            const isOpen = openIndex === item.number;
            return (
              <div key={item.number}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : item.number)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums shrink-0">
                      {item.number}.
                    </span>
                    <span className="text-sm font-medium text-slate-900">
                      {item.question}
                    </span>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 pl-12 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
          {filteredQuestions.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              No interview questions match &ldquo;{search}&rdquo;.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
