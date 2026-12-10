# DocuMind Architecture Guide

## 1. System Overview

DocuMind implements a modular **Retrieval-Augmented Generation (RAG)** pipeline divided into two clear workflows:

1. **Ingestion Pipeline (Offline / On Upload)**: Converts uploaded PDFs into searchable semantic vectors stored locally in ChromaDB.
2. **Query Pipeline (Online / On Question)**: Retrieves the most relevant chunks for a user's question and uses a local Ollama language model to synthesize a grounded, cited answer.

---

## 2. End-to-End Pipeline Diagram

```text
+-----------------------------------------------------------------------------+
|                           INGESTION PIPELINE                                |
+-----------------------------------------------------------------------------+
  PDF Upload (app.py)
       |
       v
  SHA-256 Duplicate Check & Size Validation (src/document_manager.py)
       |
       v
  Page-by-Page Text Extraction via PyPDF (src/document_loader.py)
       |  Metadata preserved: document_id, document_name, page, total_pages
       v
  Recursive Overlapping Chunking (src/text_processor.py)
       |  Default: 800 chars, 150 char overlap
       v
  Local Embedding Generation via all-MiniLM-L6-v2 (src/embeddings.py)
       |  384-dimensional normalized vectors
       v
  Persistent Vector Storage in ChromaDB (src/vector_store.py)

+-----------------------------------------------------------------------------+
|                             QUERY PIPELINE                                  |
+-----------------------------------------------------------------------------+
  User Question (app.py)
       |
       v
  Query Embedding via all-MiniLM-L6-v2 (src/embeddings.py)
       |
       v
  Similarity Search + Optional document_id Filter (src/vector_store.py)
       |  Returns top-K chunks with relevance scores
       v
  Relevance Threshold Gate & Prompt Assembly (src/rag_pipeline.py)
       |  If no chunk meets threshold -> immediate grounded fallback message
       v
  Local LLM Inference via Ollama (src/llm_handler.py)
       |  Low temperature (0.1), strict system prompt against hallucination
       v
  Generated Answer + Source References (document_name, page, score, excerpt)
```

---

## 3. Module Responsibilities

| File | Responsibility |
| :--- | :--- |
| `app.py` | Streamlit presentation layer: file uploads, chunking settings, document list, chat session state, and expandable citation cards. |
| `src/document_loader.py` | Validates `.pdf` extension, `%PDF-` signature, file size, encryption status, and extracts cleaned page text with 1-based page numbers. |
| `src/text_processor.py` | Uses LangChain's `RecursiveCharacterTextSplitter` to split pages on paragraph/sentence boundaries with overlap while preserving all metadata. |
| `src/embeddings.py` | Loads and caches `sentence-transformers/all-MiniLM-L6-v2` on local CPU with L2 vector normalization enabled. |
| `src/vector_store.py` | Wraps `langchain-chroma` for persistent disk storage (`data/chroma_db/`), scoped similarity search, and full deletion by `document_id`. |
| `src/llm_handler.py` | Checks Ollama availability (`/api/tags`), verifies the configured model is pulled, and invokes `ChatOllama` with timeout handling. |
| `src/rag_pipeline.py` | Connects retrieval and generation, enforces the relevance threshold, formats source references, and enforces the strict "not found" fallback. |
| `src/document_manager.py` | Coordinates SHA-256 deduplication, local file persistence (`data/uploads/`), manifest tracking (`data/documents_manifest.json`), and rollback on ingestion error. |

---

## 4. Key Engineering Decisions

### Why Chunk Overlap Matters
Splitting strictly at fixed character counts can cut a policy rule in half (e.g., separating "Full-time employees receive..." from "...20 days of annual leave"). A 150-character overlap ensures boundary sentences appear intact in adjacent chunks.

### Why SHA-256 Deduplication
Re-uploading the same 50-page PDF would duplicate every vector in ChromaDB, skewing top-K retrieval so the same paragraph fills multiple slots. Hashing file bytes prevents duplicate indexing even if a user renames the file.

### Preventing Hallucination
Hallucination control works at three layers:
1. **Relevance threshold**: Low-similarity chunks are discarded before calling the LLM.
2. **Low temperature (`0.1`)**: Encourages deterministic, factual extraction over creative prose.
3. **Explicit fallback instruction**: Instructs the model to return the exact not-found message whenever the retrieved context is insufficient.

### Clean Multi-Document Isolation
Every chunk carries `document_id`, `document_name`, and `page`. Users can query across all uploaded PDFs without losing source attribution, filter retrieval to a single document via ChromaDB metadata filters, and cleanly purge all embeddings belonging to a deleted document.
