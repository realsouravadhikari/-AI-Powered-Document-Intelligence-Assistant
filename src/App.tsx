import { useCallback, useEffect, useState } from "react";
import { ArchitectureView } from "./components/ArchitectureView";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { DocumentSidebar } from "./components/DocumentSidebar";
import { DocumentsView } from "./components/DocumentsView";
import { PythonProjectView } from "./components/PythonProjectView";
import { TopNav } from "./components/TopNav";
import type {
  ActiveView,
  ChatMessage,
  DocumentItem,
  UploadOutcome,
} from "./types";

const CHAT_STORAGE_KEY = "documind_chat_history_v1";

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>("assistant");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string>("all");
  const [messages, setMessages] = useState<ChatMessage[]>(loadSavedMessages);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [uploadOutcomes, setUploadOutcomes] = useState<UploadOutcome[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        setDocuments(data.documents);
      }
    } catch {
      // Keep existing state if server is temporarily restarting
    }
  }, []);

  useEffect(() => {
    void fetchDocuments();
  }, [fetchDocuments]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  const handleUploadFiles = async (
    files: File[],
    chunkSize: number,
    chunkOverlap: number
  ) => {
    setIsUploading(true);
    setUploadOutcomes([]);
    setUploadStatusText(
      `Extracting text, chunking, and embedding ${files.length} ${
        files.length === 1 ? "PDF" : "PDFs"
      }...`
    );

    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append("files", file);
      }
      formData.append("chunkSize", String(chunkSize));
      formData.append("chunkOverlap", String(chunkOverlap));

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (Array.isArray(data.documents)) {
        setDocuments(data.documents);
      }
      if (Array.isArray(data.results)) {
        setUploadOutcomes(data.results);
      } else if (data.error) {
        setUploadOutcomes([
          {
            fileName: files[0]?.name || "Upload",
            status: "error",
            message: data.error,
          },
        ]);
      }
    } catch {
      setUploadOutcomes([
        {
          fileName: "Upload",
          status: "error",
          message: "Could not reach the server while uploading files.",
        },
      ]);
    } finally {
      setIsUploading(false);
      setUploadStatusText("");
    }
  };

  const handleLoadSample = async (chunkSize = 800, chunkOverlap = 150) => {
    setIsUploading(true);
    setUploadOutcomes([]);
    setUploadStatusText("Generating and indexing 5-page sample HR Policy PDF...");

    try {
      const res = await fetch("/api/documents/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunkSize, chunkOverlap }),
      });
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        setDocuments(data.documents);
      }
      if (data.result) {
        setUploadOutcomes([data.result]);
      } else if (data.error) {
        setUploadOutcomes([
          {
            fileName: "Sample Policy PDF",
            status: "error",
            message: data.error,
          },
        ]);
      }
    } catch {
      setUploadOutcomes([
        {
          fileName: "Sample Policy PDF",
          status: "error",
          message: "Failed to load the sample policy document.",
        },
      ]);
    } finally {
      setIsUploading(false);
      setUploadStatusText("");
    }
  };

  const handleDeleteDocument = async (id: string) => {
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        setDocuments(data.documents);
      }
      if (selectedDocumentId === id) {
        setSelectedDocumentId("all");
      }
    } catch {
      // Refresh list on error
      await fetchDocuments();
    }
  };

  const handleAskQuestion = async (question: string) => {
    const userMessage: ChatMessage = {
      id: `msg_user_${Date.now()}`,
      role: "user",
      content: question,
      timestamp: new Date().toISOString(),
    };

    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMessage]);
    setIsAsking(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          documentId: selectedDocumentId,
          history: historyPayload,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_err_${Date.now()}`,
            role: "assistant",
            content: "",
            error: data.error || "Unable to generate an answer.",
            timestamp: new Date().toISOString(),
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `msg_ai_${Date.now()}`,
          role: "assistant",
          content: data.answer,
          grounded: data.grounded,
          sources: Array.isArray(data.sources) ? data.sources : [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_err_${Date.now()}`,
          role: "assistant",
          content: "",
          error: "Network error while querying DocuMind backend.",
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsAsking(false);
    }
  };

  const handleDownloadProject = async () => {
    setDownloading(true);
    try {
      const res = await fetch("/api/python-project/download");
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "documind-python-project.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        onDownloadProject={() => void handleDownloadProject()}
        downloading={downloading}
      />

      {activeView === "assistant" && (
        <main className="flex-1 flex min-h-0">
          <DocumentSidebar
            documents={documents}
            selectedDocumentId={selectedDocumentId}
            onSelectDocument={setSelectedDocumentId}
            onUploadFiles={handleUploadFiles}
            onLoadSample={handleLoadSample}
            onDeleteDocument={handleDeleteDocument}
            isUploading={isUploading}
            uploadStatusText={uploadStatusText}
            uploadOutcomes={uploadOutcomes}
            onClearOutcomes={() => setUploadOutcomes([])}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
          <ChatWorkspace
            documents={documents}
            selectedDocumentId={selectedDocumentId}
            messages={messages}
            isAsking={isAsking}
            onAskQuestion={handleAskQuestion}
            onClearChat={() => setMessages([])}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onLoadSample={() => handleLoadSample(800, 150)}
            isUploading={isUploading}
          />
        </main>
      )}

      {activeView === "documents" && (
        <main className="flex-1">
          <DocumentsView
            documents={documents}
            onUploadFiles={handleUploadFiles}
            onLoadSample={handleLoadSample}
            onDeleteDocument={handleDeleteDocument}
            isUploading={isUploading}
          />
        </main>
      )}

      {activeView === "architecture" && (
        <main className="flex-1">
          <ArchitectureView />
        </main>
      )}

      {activeView === "python" && (
        <main className="flex-1">
          <PythonProjectView
            onDownloadProject={() => void handleDownloadProject()}
            downloading={downloading}
          />
        </main>
      )}
    </div>
  );
}
