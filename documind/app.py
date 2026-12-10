"""DocuMind — AI-Powered Document Intelligence Assistant (Streamlit UI)."""

from __future__ import annotations

import logging
import os
from dotenv import load_dotenv
import streamlit as st

from src.document_loader import DocumentLoadError
from src.document_manager import DocumentManager
from src.embeddings import EmbeddingInitError, get_embedding_model
from src.llm_handler import OllamaError, OllamaHandler
from src.rag_pipeline import RAGPipeline
from src.vector_store import VectorStoreError, VectorStoreManager

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

st.set_page_config(
    page_title="DocuMind — Document Intelligence Assistant",
    page_icon="📄",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Clean commercial SaaS theme overrides (blue, white, dark-grey)
st.markdown(
    """
    <style>
    .stApp { background-color: #f8fafc; color: #0f172a; }
    section[data-testid="stSidebar"] { background-color: #ffffff; border-right: 1px solid #e2e8f0; }
    .documind-header {
        padding-bottom: 0.75rem;
        border-bottom: 1px solid #e2e8f0;
        margin-bottom: 1rem;
    }
    .documind-title { font-size: 1.6rem; font-weight: 700; color: #0f172a; margin: 0; }
    .documind-subtitle { font-size: 0.92rem; color: #475569; margin: 0.15rem 0 0 0; }
    .source-meta { font-size: 0.82rem; color: #475569; font-family: monospace; }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource(show_spinner="Initializing local embedding model and ChromaDB...")
def init_services() -> tuple[DocumentManager, VectorStoreManager, OllamaHandler]:
    """Initialize local embeddings, ChromaDB vector store, and Ollama handler once per session."""
    embeddings = get_embedding_model()
    vector_store = VectorStoreManager(embedding_function=embeddings)
    max_size = int(os.getenv("MAX_UPLOAD_SIZE_MB", "20"))
    doc_manager = DocumentManager(
        vector_store=vector_store,
        upload_dir=os.getenv("UPLOAD_DIR", "data/uploads"),
        max_upload_size_mb=max_size,
    )
    llm_handler = OllamaHandler()
    return doc_manager, vector_store, llm_handler


def format_size(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


def main() -> None:
    if "messages" not in st.session_state:
        st.session_state.messages = []

    try:
        doc_manager, vector_store, llm_handler = init_services()
    except (EmbeddingInitError, VectorStoreError) as exc:
        st.error(f"Initialization Error: {exc}")
        st.stop()

    ollama_status = llm_handler.check_health()

    # --- Sidebar: Document Upload, Chunking Config & Document Management ---
    with st.sidebar:
        st.markdown("### DocuMind")
        st.caption("Your intelligent document assistant")

        if ollama_status.is_running and ollama_status.model_available:
            st.success(ollama_status.message)
        elif ollama_status.is_running:
            st.warning(ollama_status.message)
        else:
            st.error(ollama_status.message)

        st.divider()
        st.markdown("#### Upload PDF Documents")

        with st.expander("Chunking settings", expanded=False):
            chunk_size = st.number_input(
                "Chunk size (characters)",
                min_value=200,
                max_value=2000,
                value=int(os.getenv("CHUNK_SIZE", "800")),
                step=100,
            )
            chunk_overlap = st.number_input(
                "Chunk overlap (characters)",
                min_value=0,
                max_value=400,
                value=int(os.getenv("CHUNK_OVERLAP", "150")),
                step=25,
            )

        uploaded_files = st.file_uploader(
            "Select one or more PDF files",
            type=["pdf"],
            accept_multiple_files=True,
            help=f"Maximum {doc_manager.max_upload_size_mb} MB per PDF.",
        )

        if uploaded_files and st.button("Process Uploaded PDFs", type="primary", use_container_width=True):
            progress = st.progress(0.0, text="Starting PDF processing...")
            total = len(uploaded_files)
            for idx, uploaded in enumerate(uploaded_files, start=1):
                progress.progress(idx / total, text=f"Processing {uploaded.name} ({idx}/{total})...")
                try:
                    record, is_dup = doc_manager.ingest_pdf_bytes(
                        filename=uploaded.name,
                        file_bytes=uploaded.getvalue(),
                        chunk_size=int(chunk_size),
                        chunk_overlap=int(chunk_overlap),
                    )
                    if is_dup:
                        st.info(f"Skipped duplicate: {record.filename}")
                    else:
                        st.success(
                            f"Indexed {record.filename} ({record.page_count} pages, {record.chunk_count} chunks)"
                        )
                except (DocumentLoadError, VectorStoreError, ValueError) as exc:
                    st.error(f"{uploaded.name}: {exc}")
            progress.empty()
            st.rerun()

        st.divider()
        documents = doc_manager.list_documents()
        st.markdown(f"#### Uploaded Documents ({len(documents)})")

        if not documents:
            st.caption("No documents indexed yet. Upload a PDF above to begin.")
        else:
            for doc in documents:
                col_info, col_del = st.columns([4, 1])
                with col_info:
                    st.markdown(f"**{doc.filename}**")
                    st.caption(
                        f"{doc.page_count} pages · {doc.chunk_count} chunks · {format_size(doc.size_bytes)}"
                    )
                with col_del:
                    if st.button("Delete", key=f"del_{doc.document_id}", help=f"Remove {doc.filename}"):
                        doc_manager.delete_document(doc.document_id)
                        st.rerun()

        st.divider()
        st.caption(f"Vector store: {vector_store.count_chunks()} chunks indexed locally")

    # --- Main Area: Header, Scope Filter & Conversational Chat ---
    header_col, action_col = st.columns([4, 1])
    with header_col:
        st.markdown(
            """
            <div class="documind-header">
                <p class="documind-title">DocuMind</p>
                <p class="documind-subtitle">Your intelligent document assistant — grounded local RAG with page-level source citations.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with action_col:
        if st.button("Clear Chat", use_container_width=True):
            st.session_state.messages = []
            st.rerun()

    documents = doc_manager.list_documents()
    scope_options = {"All Uploaded Documents": None}
    for doc in documents:
        scope_options[doc.filename] = doc.document_id

    selected_scope_label = st.selectbox(
        "Search scope",
        options=list(scope_options.keys()),
        index=0,
        disabled=len(documents) == 0,
    )
    selected_document_id = scope_options[selected_scope_label]

    if not st.session_state.messages:
        st.info(
            "Upload one or more PDF documents in the sidebar, then ask natural-language questions "
            "such as: 'What is the company leave policy?' or 'Summarize the employee benefits.'"
        )

    # Render conversation history
    for message in st.session_state.messages:
        with st.chat_message(message["role"]):
            st.markdown(message["content"])
            sources = message.get("sources") or []
            if sources:
                with st.expander(f"Source References ({len(sources)})", expanded=False):
                    for idx, src in enumerate(sources, start=1):
                        page_text = f"Page {src['page_number']}" if src.get("page_number") else "Page N/A"
                        st.markdown(
                            f"<div class='source-meta'>{idx}. {src['document_name']} · {page_text} · Score {src['score']:.2f}</div>",
                            unsafe_allow_html=True,
                        )
                        st.caption(src["excerpt"])
                        st.divider()

    # Chat input
    prompt = st.chat_input(
        "Ask a question about your uploaded PDF documents...",
        disabled=len(documents) == 0,
    )

    if prompt:
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        with st.chat_message("assistant"):
            with st.spinner("Searching documents and generating grounded answer..."):
                pipeline = RAGPipeline(
                    vector_store=vector_store,
                    llm_handler=llm_handler,
                    top_k=int(os.getenv("RETRIEVAL_TOP_K", "4")),
                )
                try:
                    result = pipeline.answer_question(
                        question=prompt,
                        document_id=selected_document_id,
                        chat_history=st.session_state.messages[:-1],
                    )
                    st.markdown(result.answer)

                    serialized_sources = [
                        {
                            "document_name": s.document_name,
                            "page_number": s.page_number,
                            "chunk_index": s.chunk_index,
                            "score": s.score,
                            "excerpt": s.excerpt,
                        }
                        for s in result.sources
                    ]
                    if serialized_sources:
                        with st.expander(
                            f"Source References ({len(serialized_sources)})", expanded=True
                        ):
                            for idx, src in enumerate(serialized_sources, start=1):
                                page_text = (
                                    f"Page {src['page_number']}"
                                    if src.get("page_number")
                                    else "Page N/A"
                                )
                                st.markdown(
                                    f"<div class='source-meta'>{idx}. {src['document_name']} · {page_text} · Score {src['score']:.2f}</div>",
                                    unsafe_allow_html=True,
                                )
                                st.caption(src["excerpt"])
                                st.divider()

                    st.session_state.messages.append(
                        {
                            "role": "assistant",
                            "content": result.answer,
                            "sources": serialized_sources,
                        }
                    )
                except (OllamaError, VectorStoreError) as exc:
                    st.error(str(exc))
                except Exception as exc:
                    st.error(f"Unexpected error while answering question: {exc}")


if __name__ == "__main__":
    main()
