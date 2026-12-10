# DocuMind — AI-Powered Document Intelligence Assistant

## Project Overview

**DocuMind** is a 100% locally executable Retrieval-Augmented Generation (RAG) application that lets users upload PDF documents and ask natural-language questions about their contents. Every generated answer is strictly grounded in retrieved document excerpts and includes exact source references (document name, page number, and quoted passage).

No paid cloud APIs, OpenAI keys, or external hosted databases are required. Everything runs locally on your machine using **Python**, **Streamlit**, **LangChain**, **PyPDF**, **Sentence Transformers**, **ChromaDB**, and **Ollama**.

---

## Problem Statement

Long corporate policy handbooks, technical manuals, academic papers, and legal contracts are difficult to search using plain keyword matching (`Ctrl+F`). Standard AI chatbots, on the other hand, either cannot access private local PDFs or risk hallucinating policies from generic training data.

DocuMind solves this by combining **local semantic vector search** with **local instruction-following LLM inference**, producing verifiable answers backed by page-level citations while keeping sensitive files completely offline.

---

## Key Features

- **Multi-PDF Upload & Validation**: Validates `.pdf` extensions, `%PDF-` file signatures, upload size limits (default 20 MB), and gracefully rejects empty, corrupted, encrypted, or image-only PDFs.
- **Metadata-Preserving Chunking**: Extracts text page-by-page using PyPDF and splits it into configurable overlapping chunks while retaining document name, document ID, and page number metadata.
- **Local Semantic Embeddings & ChromaDB**: Generates normalized vectors locally with `all-MiniLM-L6-v2` and persists them in a local ChromaDB directory (`data/chroma_db/`).
- **Grounded Q&A via Ollama**: Retrieves the top relevant chunks, builds a strict grounded prompt, and invokes a local Ollama model (e.g., `llama3.2:3b`). Returns *"I could not find sufficient information in the uploaded documents to answer this question."* whenever evidence is missing.
- **Source References**: Displays document name, page number, relevance score, and an expandable source excerpt beneath every grounded response.
- **Document Management**: Prevents duplicate ingestion using SHA-256 hashing, supports scoping queries to a specific document or all documents, and deletes associated ChromaDB embeddings whenever a document is removed.
- **Automated Pytest Suite**: Includes fast unit tests for PDF validation, chunking, metadata retention, duplicate prevention, and deletion without requiring a live Ollama instance.

---

## Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Frontend UI | Streamlit | Clean commercial SaaS dashboard and chat interface |
| RAG Orchestration | LangChain (`langchain-core`, `langchain-text-splitters`, `langchain-chroma`, `langchain-huggingface`, `langchain-ollama`) | Modular document pipeline and LLM integration |
| PDF Extraction | PyPDF | Page-by-page text extraction and PDF validation |
| Embeddings | Sentence Transformers (`all-MiniLM-L6-v2`) | Lightweight local semantic embeddings on CPU |
| Vector Database | ChromaDB | Persistent local vector storage and similarity search |
| Local LLM | Ollama (`llama3.2:3b` or `phi3:mini`) | Local instruction-following answer generation |
| Testing | Pytest | Unit testing for ingestion, chunking, and deletion |

---

## Architecture Overview

```text
PDF Upload -> PyPDF Text Extraction -> Overlapping Chunking -> Sentence-Transformers Embeddings -> ChromaDB Storage
                                                                                                         |
User Question -> Question Embedding -> Cosine Similarity Search -> Top-K Chunks + Metadata -> Ollama LLM -> Grounded Answer + Citations
```

See [`docs/architecture.md`](docs/architecture.md) for a deep dive into every module and design trade-off.

---

## Step-by-Step Setup & Execution (Windows 10 / 11)

### 1. Prerequisites

- **Python 3.11** (recommended) installed with `Add Python to PATH` checked.
- **Git** (optional, for version control).
- **8 GB+ RAM** recommended for running `llama3.2:3b` locally.

### 2. Create Virtual Environment & Install Python Dependencies

Open PowerShell or Command Prompt inside the `documind/` directory:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt
```

Copy the environment template:

```powershell
copy .env.example .env
```

### 3. Install Ollama

1. Download the Windows installer from [https://ollama.com/download](https://ollama.com/download).
2. Run the installer and allow Ollama to run in the system tray.
3. Verify installation in PowerShell:

```powershell
ollama --version
```

### 4. Download the Local Language Model

Pull a lightweight instruction-following model (approx. 2 GB):

```powershell
ollama pull llama3.2:3b
```

*(Optional alternative for lower-RAM machines: `ollama pull phi3:mini` and set `OLLAMA_MODEL=phi3:mini` in `.env`.)*

### 5. Download the Local Embedding Model

The `sentence-transformers/all-MiniLM-L6-v2` model (~90 MB) downloads automatically on first run. To pre-download it explicitly before going offline:

```powershell
python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"
```

### 6. Run the Application

```powershell
streamlit run app.py
```

Streamlit will open automatically at `http://localhost:8501`.

### 7. Upload a PDF & Ask Questions

1. In the left sidebar, upload one or more text-based PDF files and click **Process Uploaded PDFs**.
2. Wait for the processing progress bar to confirm extraction, chunking, and ChromaDB indexing.
3. Ask natural-language questions in the chat box and inspect the **Source References** beneath each answer.

### 8. Run Automated Tests

Run Pytest from the `documind/` root directory (does not require Ollama to be running):

```powershell
pytest -v
```

---

## Example Questions to Try

Upload a company policy handbook and try:

1. *"What is the company's leave policy?"*
2. *"What are the employee eligibility criteria?"*
3. *"Summarise the important points of this document."*
4. *"What does the document say about employee benefits?"*
5. *"Which section discusses termination policies?"*

---

## Screenshots

Save screenshots of your running local instance in the `screenshots/` directory:

- `screenshots/dashboard_home.png` — Main chat workspace and sidebar document list
- `screenshots/upload_processing.png` — PDF ingestion and indexing confirmation
- `screenshots/source_citations.png` — Grounded answer with expanded page-level citations

---

## Project Limitations

- **Scanned Image-Only PDFs**: PyPDF extracts selectable text layers only; scanned images require OCR (such as Tesseract or PaddleOCR).
- **Complex Multi-Column Tables**: Dense financial tables can lose spatial alignment during plain text extraction.
- **CPU Inference Speed**: Local LLMs on CPU-only laptops take 5–20 seconds per answer depending on model size and hardware.
- **Single-User Local Storage**: ChromaDB and `documents_manifest.json` are designed for single-user desktop workflows rather than multi-tenant cloud concurrency.

---

## Future Enhancements

- Add OCR fallback (Tesseract / PyMuPDF) for scanned PDF documents.
- Support DOCX, Markdown, and CSV/Excel documents alongside PDFs.
- Implement Hybrid Search (BM25 keyword search + dense vector search) with cross-encoder re-ranking.
- Add token-by-token streaming responses in Streamlit for faster perceived latency.
- Add document-level automated summary generation upon upload.
