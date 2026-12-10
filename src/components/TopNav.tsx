import { Download } from "lucide-react";
import type { ActiveView } from "../types";

interface TopNavProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  onDownloadProject: () => void;
  downloading: boolean;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: "assistant", label: "Assistant" },
  { id: "documents", label: "Documents" },
  { id: "architecture", label: "Architecture" },
  { id: "python", label: "Python Project" },
];

export function TopNav({
  activeView,
  onSelectView,
  onDownloadProject,
  downloading,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectView("assistant")}
        className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
      >
        DocuMind
      </button>

      {/* Zone 2: 4 concise single-line text navigation links */}
      <nav
        aria-label="Primary navigation"
        className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`relative h-14 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:text-blue-700 ${
                isActive
                  ? "text-blue-700"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-700"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onDownloadProject}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{downloading ? "Preparing..." : "Download Python Kit"}</span>
        </button>
      </div>
    </header>
  );
}
