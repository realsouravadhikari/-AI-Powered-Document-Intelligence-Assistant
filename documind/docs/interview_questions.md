# DocuMind — Technical Interview Questions & Answers (20 Q&A)

A practical guide for early-career engineers preparing to explain **DocuMind** in technical interviews.

---

### 1. What is DocuMind and what problem does it solve?
DocuMind is a local AI document assistant that lets users upload PDF files and ask questions in plain English. Unlike normal keyword search (`Ctrl+F`), it understands meaning and context, and unlike generic chatbots, it answers strictly from your uploaded PDFs with page numbers and source quotes—all running locally without paid cloud APIs.

### 2. What is Retrieval-Augmented Generation (RAG)?
RAG is an architecture that combines **information retrieval** with a **Large Language Model (LLM)**. Instead of relying only on what the LLM memorized during training, we first search a knowledge base for relevant passages from the user's documents, paste those passages into the prompt, and ask the LLM to answer using only that retrieved context.

### 3. Why did you choose RAG instead of fine-tuning an LLM on the documents?
Fine-tuning is expensive, slow, requires GPUs, and must be repeated every time a policy document changes. Fine-tuned models also cannot easily cite exact page numbers or "forget" deleted documents. With RAG, adding or removing a PDF takes seconds, runs on a regular laptop, and guarantees verifiable page citations.

### 4. Walk me through the complete workflow of DocuMind from upload to answer.
1. **Upload & Validation**: The user uploads a PDF; we verify it is a valid, non-encrypted, non-empty PDF under the size limit and check its SHA-256 hash to prevent duplicates.
2. **Extraction**: PyPDF reads the text page-by-page while recording the document name and page number.
3. **Chunking**: Each page is divided into overlapping chunks (e.g., 800 characters with 150-character overlap).
4. **Embedding & Storage**: `all-MiniLM-L6-v2` turns each chunk into a 384-number vector, which is stored in ChromaDB alongside its metadata.
5. **Question & Retrieval**: When the user asks a question, we embed the question with the same model and search ChromaDB for the top-K closest chunks.
6. **Generation**: We pass those chunks and the question to Ollama with strict grounding rules and display the answer along with source references.

### 5. What are text embeddings?
Text embeddings are dense lists of floating-point numbers (vectors) that represent the **semantic meaning** of text. Two sentences with similar meaning—like *"How many vacation days do I get?"* and *"Annual paid time off allowance"*—produce vectors that point in nearly the same direction, even though they share almost no exact words.

### 6. Why must you use the exact same embedding model for indexing and querying?
Each embedding model defines its own mathematical coordinate space. If documents are embedded with Model A (384 dimensions) and questions with Model B (768 dimensions), the vectors are completely incompatible and similarity search fails or returns random chunks.

### 7. Why did you choose `all-MiniLM-L6-v2` for embeddings?
`all-MiniLM-L6-v2` is lightweight (~90 MB), runs very fast on standard CPUs without needing a GPU, outputs compact 384-dimensional vectors, and offers strong semantic search accuracy for English business and technical documents.

### 8. What is a vector database, and why did you use ChromaDB?
A vector database stores high-dimensional embeddings alongside text and metadata, and uses specialized indexing (like HNSW) to find nearest neighbors quickly. ChromaDB is open-source, runs embedded inside Python with zero separate server setup, persists cleanly to a local folder (`data/chroma_db/`), and supports metadata filtering and deletion by `document_id`.

### 9. How does semantic search differ from traditional keyword search?
Keyword search looks for exact character or word matches, so searching *"firing rules"* might miss a section titled *"Involuntary Termination Policy"*. Semantic search compares the meaning of the query vector against document chunk vectors using cosine similarity, finding conceptually related passages even when different vocabulary is used.

### 10. What is cosine similarity?
Cosine similarity measures the cosine of the angle between two vectors, yielding a score from `-1` to `1` (or `0` to `1` for normalized positive-aligned embeddings). A higher score means the two text pieces point in a similar semantic direction, regardless of text length.

### 11. Why do we split documents into chunks instead of embedding the entire PDF as one vector?
Two reasons: first, embedding models have a short token limit (256–512 tokens for MiniLM) and compressing 50 pages into one vector loses specific details. Second, LLMs have finite context windows and perform much better when given 3–5 focused paragraphs rather than an entire 50-page manual.

### 12. Why do we use chunk overlap (e.g., 150 characters)?
Chunk overlap repeats a small tail of each chunk at the start of the next chunk. This prevents important context—such as a heading and the sentence right beneath it, or two halves of a conditional rule—from being severed across a chunk boundary.

### 13. How does `RecursiveCharacterTextSplitter` decide where to cut text?
It tries a prioritized list of natural separators: first double newlines (paragraphs), then single newlines, then sentence endings (`. `, `? `, `! `), then spaces. It only breaks mid-word as a last resort. This keeps paragraphs and sentences intact whenever possible.

### 14. What is Ollama and why did you use it?
Ollama is a local LLM runtime that packages open-weight models (like Llama 3.2, Mistral, or Phi-3) and exposes a simple local HTTP API on `localhost:11434`. It makes running local AI on Windows/macOS/Linux straightforward with a single `ollama pull` command, keeping all private PDF data completely offline and free of API fees.

### 15. How does DocuMind prevent the AI from hallucinating answers?
We combine three safeguards:
1. A **minimum relevance score threshold** discards unrelated chunks before calling the LLM.
2. **Low temperature (`0.1`)** keeps generation factual and grounded.
3. A **strict system prompt** instructs the model to rely exclusively on the retrieved excerpts and return *"I could not find sufficient information in the uploaded documents to answer this question."* when evidence is absent.

### 16. How are source references (document name and page number) tracked accurately?
During PDF extraction (`document_loader.py`), each page is wrapped in a LangChain `Document` whose `metadata` dictionary contains `document_id`, `document_name`, and `page`. `RecursiveCharacterTextSplitter` automatically copies that metadata onto every child chunk, and ChromaDB stores it alongside each vector. When chunks are retrieved, we read that metadata directly to render exact citations.

### 17. How do you handle multiple documents and prevent duplicate uploads?
Every uploaded PDF is fingerprinted with a **SHA-256 hash**. Before processing, `DocumentManager` checks `documents_manifest.json` for that hash—if it exists, duplicate processing is skipped. Each unique PDF receives a unique `document_id` stored on every ChromaDB chunk, allowing both cross-document Q&A and single-document scoped filtering.

### 18. What happens behind the scenes when a user deletes a document?
`DocumentManager.delete_document(document_id)` executes a three-step cleanup:
1. Queries ChromaDB for all vector IDs where `document_id` matches and deletes them.
2. Removes the stored PDF file from `data/uploads/`.
3. Removes the document entry from `data/documents_manifest.json`.
This guarantees deleted documents never leak into future answers.

### 19. How do you test a RAG application without needing a live Ollama server in CI?
We separate deterministic logic (PDF validation, text extraction, chunking, metadata retention, deduplication, and deletion) from LLM calls. In `tests/`, we generate lightweight synthetic PDFs in `tmp_path` and inject an in-memory `FakeVectorStore` into `DocumentManager`, so `pytest` verifies the core ingestion and management pipeline in under 2 seconds with zero network or GPU dependencies.

### 20. What are the main limitations of DocuMind, and how would you improve it in production?
**Limitations**: PyPDF cannot read scanned image-only PDFs without OCR; complex tables can lose layout; CPU-only local LLMs can be slow on large models; vector search alone can miss exact acronyms or policy IDs (like `"Form W-9"`).
**Improvements**: Add OCR fallback (Tesseract/PyMuPDF), combine BM25 keyword search with vector search (**Hybrid Search**), add a cross-encoder **re-ranker** to sharpen top-K precision, stream LLM tokens in the UI, and add automated RAG evaluation metrics (faithfulness and answer relevancy).
