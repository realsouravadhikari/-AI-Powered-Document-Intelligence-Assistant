import fs from "fs";
import path from "path";
import JSZip from "jszip";

const DOCUMIND_ROOT = path.resolve(process.cwd(), "documind");

export interface ProjectFileEntry {
  path: string;
  name: string;
  sizeBytes: number;
  category: "core" | "tests" | "docs" | "config";
}

function classifyPath(relPath: string): ProjectFileEntry["category"] {
  if (relPath.startsWith("tests/")) return "tests";
  if (relPath.startsWith("docs/") || relPath === "README.md") return "docs";
  if (relPath.startsWith("src/") || relPath === "app.py") return "core";
  return "config";
}

function walkDirectory(dir: string, baseDir: string, out: ProjectFileEntry[]): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "__pycache__" || entry.name === ".pytest_cache" || entry.name === ".venv") {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDirectory(fullPath, baseDir, out);
    } else if (entry.isFile()) {
      const relPath = path.relative(baseDir, fullPath).split(path.sep).join("/");
      const stat = fs.statSync(fullPath);
      out.push({
        path: relPath,
        name: entry.name,
        sizeBytes: stat.size,
        category: classifyPath(relPath),
      });
    }
  }
}

export function listPythonProjectFiles(): ProjectFileEntry[] {
  const files: ProjectFileEntry[] = [];
  walkDirectory(DOCUMIND_ROOT, DOCUMIND_ROOT, files);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export function readPythonProjectFile(relativePath: string): { path: string; content: string } | null {
  if (!relativePath || typeof relativePath !== "string") return null;
  if (relativePath.includes("\0")) return null;

  const resolved = path.resolve(DOCUMIND_ROOT, relativePath);
  if (!resolved.startsWith(DOCUMIND_ROOT + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  const content = fs.readFileSync(resolved, "utf-8");
  const normalizedRel = path.relative(DOCUMIND_ROOT, resolved).split(path.sep).join("/");
  return { path: normalizedRel, content };
}

export async function createPythonProjectZip(): Promise<Buffer> {
  const zip = new JSZip();
  const rootFolder = zip.folder("documind");
  if (!rootFolder) {
    throw new Error("Failed to initialize zip archive.");
  }

  const files = listPythonProjectFiles();
  for (const file of files) {
    const resolved = path.resolve(DOCUMIND_ROOT, file.path);
    if (!resolved.startsWith(DOCUMIND_ROOT + path.sep)) continue;
    const data = fs.readFileSync(resolved);
    rootFolder.file(file.path, data);
  }

  // Ensure expected empty directories exist in the archive
  rootFolder.file("data/uploads/.gitkeep", "");
  rootFolder.file("data/chroma_db/.gitkeep", "");
  rootFolder.file("screenshots/.gitkeep", "");

  return await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
