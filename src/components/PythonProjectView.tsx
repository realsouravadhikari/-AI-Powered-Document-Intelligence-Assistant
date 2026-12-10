import { Check, Copy, Download, FileCode2, Loader2, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import type { PythonFileEntry } from "../types";
import { formatBytes } from "./DocumentSidebar";

interface PythonProjectViewProps {
  onDownloadProject: () => void;
  downloading: boolean;
}

const CATEGORY_LABELS: Record<PythonFileEntry["category"], string> = {
  core: "Core Application",
  tests: "Pytest Suite",
  docs: "Documentation",
  config: "Configuration",
};

const CATEGORY_ORDER: PythonFileEntry["category"][] = ["core", "tests", "docs", "config"];

const WINDOWS_STEPS = [
  {
    title: "1. Create environment & install packages",
    cmd: "python -m venv .venv\n.\\.venv\\Scripts\\Activate.ps1\npip install -r requirements.txt",
  },
  {
    title: "2. Pull local Ollama model & pre-download embeddings",
    cmd: "ollama pull llama3.2:3b\npython -c \"from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')\"",
  },
  {
    title: "3. Launch Streamlit & run Pytest suite",
    cmd: "streamlit run app.py\npytest -v",
  },
];

export function PythonProjectView({
  onDownloadProject,
  downloading,
}: PythonProjectViewProps) {
  const [files, setFiles] = useState<PythonFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>("app.py");
  const [fileContent, setFileContent] = useState<string>("");
  const [loadingFile, setLoadingFile] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/python-project/files")
      .then((res) => res.json())
      .then((data) => {
        const list: PythonFileEntry[] = Array.isArray(data.files) ? data.files : [];
        setFiles(list);
        if (list.length > 0 && !list.some((f) => f.path === selectedPath)) {
          setSelectedPath(list[0].path);
        }
      })
      .catch(() => setFiles([]));
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let active = true;
    setLoadingFile(true);
    fetch(`/api/python-project/file?path=${encodeURIComponent(selectedPath)}`)
      .then((res) => res.json())
      .then((data) => {
        if (active) {
          setFileContent(typeof data.content === "string" ? data.content : "");
        }
      })
      .catch(() => {
        if (active) setFileContent("Unable to load file contents.");
      })
      .finally(() => {
        if (active) setLoadingFile(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPath]);

  const handleCopy = async () => {
    if (!fileContent) return;
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  const selectedEntry = files.find((f) => f.path === selectedPath);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Local Python / Streamlit / Ollama Project
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Complete offline Python 3.11 codebase using Streamlit, LangChain, PyPDF, Sentence
            Transformers, ChromaDB, Ollama, and Pytest.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadProject}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{downloading ? "Building ZIP..." : "Download documind.zip"}</span>
        </button>
      </div>

      {/* Windows 10/11 Local Quickstart */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {WINDOWS_STEPS.map((step) => (
          <div
            key={step.title}
            className="bg-white border border-slate-200 rounded-xl p-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 mb-2.5">
              <Terminal className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
              <span>{step.title}</span>
            </div>
            <pre className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto leading-relaxed">
              {step.cmd}
            </pre>
          </div>
        ))}
      </div>

      {/* File Tree + Code Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* File Tree */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-5">
          {CATEGORY_ORDER.map((category) => {
            const group = files.filter((f) => f.category === category);
            if (group.length === 0) return null;
            return (
              <div key={category}>
                <h2 className="text-xs font-semibold text-slate-500 px-2 mb-1.5">
                  {CATEGORY_LABELS[category]}
                </h2>
                <div className="space-y-0.5">
                  {group.map((file) => {
                    const active = file.path === selectedPath;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left transition-colors ${
                          active
                            ? "bg-blue-50 text-blue-800 font-medium"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <FileCode2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? "text-blue-700" : "text-slate-400"
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-xs truncate">
                            {file.path}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          {formatBytes(file.sizeBytes)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Code Viewer */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-slate-900 truncate">
                documind/{selectedPath}
              </span>
              {selectedEntry && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 shrink-0">
                    {formatBytes(selectedEntry.sizeBytes)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy File</span>
                </>
              )}
            </button>
          </div>

          <div className="max-h-[640px] overflow-auto bg-slate-900 text-slate-100 p-4">
            {loadingFile ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading file...</span>
              </div>
            ) : (
              <pre className="font-mono text-xs leading-relaxed whitespace-pre">
                {fileContent}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
