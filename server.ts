import crypto from "crypto";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import { createServer as createViteServer } from "vite";
import {
  embedTexts,
  generateGroundedAnswer,
  NOT_FOUND_MESSAGE,
  type ChatTurn,
} from "./server/geminiClient.ts";
import { extractTextFromPdf, PdfValidationError } from "./server/pdfExtractor.ts";
import {
  createPythonProjectZip,
  listPythonProjectFiles,
  readPythonProjectFile,
} from "./server/pythonProjectService.ts";
import { buildSamplePolicyPdf, SAMPLE_POLICY_FILENAME } from "./server/samplePolicy.ts";
import {
  normalizeChunkingOptions,
  splitPagesIntoChunks,
} from "./server/textProcessor.ts";
import {
  computeSha256,
  deleteDocumentById,
  findDuplicateByHash,
  getDocumentChunks,
  getStoreStats,
  listDocuments,
  sanitizeDisplayName,
  saveDocumentAndEmbeddings,
  similaritySearch,
} from "./server/vectorStore.ts";

dotenv.config();

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per PDF
const MAX_FILES_PER_UPLOAD = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_UPLOAD,
  },
});

async function ingestPdfBuffer(params: {
  buffer: Buffer;
  originalName: string;
  chunkSize?: number;
  chunkOverlap?: number;
}) {
  const safeName = sanitizeDisplayName(params.originalName);
  const fileHash = computeSha256(params.buffer);

  const duplicate = findDuplicateByHash(fileHash);
  if (duplicate) {
    return {
      status: "duplicate" as const,
      document: duplicate,
      message: `"${safeName}" was already indexed as "${duplicate.name}". Skipped duplicate processing.`,
    };
  }

  const extracted = await extractTextFromPdf(params.buffer, safeName);
  const options = normalizeChunkingOptions(params.chunkSize, params.chunkOverlap);
  const documentId = `doc_${crypto.randomBytes(8).toString("hex")}`;

  const chunks = splitPagesIntoChunks({
    documentId,
    documentName: safeName,
    pages: extracted.pages,
    options,
  });

  if (chunks.length === 0) {
    throw new PdfValidationError(
      `"${safeName}" did not produce any text chunks after processing.`
    );
  }

  const embeddings = await embedTexts(chunks.map((c) => c.content));

  const saved = saveDocumentAndEmbeddings({
    id: documentId,
    name: safeName,
    buffer: params.buffer,
    fileHash,
    pageCount: extracted.pageCount,
    chunkSize: options.chunkSize,
    chunkOverlap: options.chunkOverlap,
    chunks,
    embeddings,
  });

  return {
    status: "indexed" as const,
    document: saved,
    message: `Indexed "${saved.name}" (${saved.pageCount} pages, ${saved.chunkCount} chunks).`,
  };
}

function formatApiError(err: unknown): { status: number; message: string } {
  if (err instanceof PdfValidationError) {
    return { status: err.statusCode, message: err.message };
  }
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return {
        status: 413,
        message: "File exceeds the 20 MB per-PDF upload limit.",
      };
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return {
        status: 400,
        message: `You can upload at most ${MAX_FILES_PER_UPLOAD} PDF files at once.`,
      };
    }
    return { status: 400, message: err.message };
  }
  if (err instanceof Error) {
    const msg = err.message;
    if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")) {
      return {
        status: 500,
        message: "Gemini API key is missing or invalid. Check Settings > Secrets.",
      };
    }
    if (msg.includes("RESOURCE_EXHAUSTED")) {
      return {
        status: 429,
        message: "AI request quota reached. Please wait a moment and try again.",
      };
    }
    return { status: 500, message: msg };
  }
  return { status: 500, message: "An unexpected server error occurred." };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "2mb" }));

  // Health & status
  app.get("/api/health", (_req, res) => {
    const stats = getStoreStats();
    res.json({
      ok: true,
      documents: stats.documentCount,
      chunks: stats.chunkCount,
      maxFileSizeMb: MAX_FILE_SIZE_BYTES / (1024 * 1024),
    });
  });

  // List indexed documents
  app.get("/api/documents", (_req, res) => {
    try {
      const documents = listDocuments();
      res.json({ documents });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Inspect extracted chunks for a specific document
  app.get("/api/documents/:id/chunks", (req, res) => {
    const { id } = req.params;
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
      res.status(400).json({ error: "Invalid document identifier." });
      return;
    }
    const chunks = getDocumentChunks(id);
    res.json({ chunks });
  });

  // Upload one or more PDF files
  app.post("/api/documents/upload", (req, res) => {
    upload.array("files", MAX_FILES_PER_UPLOAD)(req, res, async (uploadErr) => {
      if (uploadErr) {
        const { status, message } = formatApiError(uploadErr);
        res.status(status).json({ error: message });
        return;
      }

      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: "Please select at least one PDF file to upload." });
        return;
      }

      const chunkSize = req.body?.chunkSize ? Number(req.body.chunkSize) : undefined;
      const chunkOverlap = req.body?.chunkOverlap ? Number(req.body.chunkOverlap) : undefined;

      const results: Array<{
        fileName: string;
        status: "indexed" | "duplicate" | "error";
        message: string;
        document?: ReturnType<typeof listDocuments>[number];
      }> = [];

      for (const file of files) {
        try {
          const outcome = await ingestPdfBuffer({
            buffer: file.buffer,
            originalName: file.originalname,
            chunkSize,
            chunkOverlap,
          });
          results.push({
            fileName: file.originalname,
            status: outcome.status,
            message: outcome.message,
            document: outcome.document,
          });
        } catch (err) {
          const { message } = formatApiError(err);
          results.push({
            fileName: file.originalname,
            status: "error",
            message,
          });
        }
      }

      const hasSuccess = results.some((r) => r.status === "indexed" || r.status === "duplicate");
      res.status(hasSuccess ? 200 : 400).json({
        results,
        documents: listDocuments(),
      });
    });
  });

  // Load built-in sample HR policy PDF through the real RAG ingestion pipeline
  app.post("/api/documents/sample", async (req, res) => {
    try {
      const chunkSize = req.body?.chunkSize ? Number(req.body.chunkSize) : undefined;
      const chunkOverlap = req.body?.chunkOverlap ? Number(req.body.chunkOverlap) : undefined;
      const pdfBuffer = buildSamplePolicyPdf();

      const outcome = await ingestPdfBuffer({
        buffer: pdfBuffer,
        originalName: SAMPLE_POLICY_FILENAME,
        chunkSize,
        chunkOverlap,
      });

      res.json({
        result: {
          fileName: SAMPLE_POLICY_FILENAME,
          status: outcome.status,
          message: outcome.message,
          document: outcome.document,
        },
        documents: listDocuments(),
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Delete a document and all associated vector chunks
  app.delete("/api/documents/:id", (req, res) => {
    const { id } = req.params;
    const outcome = deleteDocumentById(id);
    if (!outcome.deleted) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    res.json({
      deleted: true,
      removedChunks: outcome.removedChunks,
      documents: listDocuments(),
    });
  });

  // Ask a grounded RAG question
  app.post("/api/chat", async (req, res) => {
    try {
      const rawQuestion = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      if (!rawQuestion) {
        res.status(400).json({ error: "Please enter a question." });
        return;
      }
      if (rawQuestion.length > 2000) {
        res.status(400).json({ error: "Question is too long (maximum 2,000 characters)." });
        return;
      }

      const documentId =
        typeof req.body?.documentId === "string" && req.body.documentId !== "all"
          ? req.body.documentId
          : undefined;

      if (documentId && !/^[a-zA-Z0-9_-]{8,64}$/.test(documentId)) {
        res.status(400).json({ error: "Invalid document filter." });
        return;
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history: ChatTurn[] = rawHistory
        .filter(
          (item: unknown): item is ChatTurn =>
            typeof item === "object" &&
            item !== null &&
            ((item as ChatTurn).role === "user" || (item as ChatTurn).role === "assistant") &&
            typeof (item as ChatTurn).content === "string"
        )
        .slice(-6)
        .map((item: ChatTurn) => ({
          role: item.role,
          content: item.content.slice(0, 1500),
        }));

      const stats = getStoreStats();
      if (stats.documentCount === 0) {
        res.status(400).json({
          error: "No documents have been uploaded yet. Upload a PDF first to ask questions.",
        });
        return;
      }

      const [queryEmbedding] = await embedTexts([rawQuestion]);
      const retrieved = similaritySearch({
        queryEmbedding,
        topK: 5,
        documentId,
        minScore: 0.25,
      });

      if (retrieved.length === 0) {
        res.json({
          answer: NOT_FOUND_MESSAGE,
          grounded: false,
          sources: [],
        });
        return;
      }

      const { answer, grounded } = await generateGroundedAnswer({
        question: rawQuestion,
        chunks: retrieved,
        history,
      });

      const sources = grounded
        ? retrieved.map((chunk) => ({
            chunkId: chunk.chunkId,
            documentId: chunk.documentId,
            documentName: chunk.documentName,
            pageNumber: chunk.pageNumber,
            chunkIndex: chunk.chunkIndex,
            score: Number(chunk.score.toFixed(3)),
            excerpt: chunk.content,
          }))
        : [];

      res.json({
        answer,
        grounded,
        sources,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Python project file listing
  app.get("/api/python-project/files", (_req, res) => {
    try {
      res.json({ files: listPythonProjectFiles() });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Python project file contents
  app.get("/api/python-project/file", (req, res) => {
    const filePath = typeof req.query.path === "string" ? req.query.path : "";
    const file = readPythonProjectFile(filePath);
    if (!file) {
      res.status(404).json({ error: "Requested project file was not found." });
      return;
    }
    res.json(file);
  });

  // Download complete Python/Streamlit/Ollama/ChromaDB project as ZIP
  app.get("/api/python-project/download", async (_req, res) => {
    try {
      const zipBuffer = await createPythonProjectZip();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="documind-python-project.zip"');
      res.send(zipBuffer);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Frontend serving: Vite middleware in development, static dist/ in production
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Application build not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DocuMind server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start DocuMind server:", err);
  process.exit(1);
});
