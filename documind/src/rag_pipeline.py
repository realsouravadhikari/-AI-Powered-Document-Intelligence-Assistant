"""Retrieval-Augmented Generation (RAG) orchestration pipeline with source references."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import List, Sequence

from src.llm_handler import OllamaHandler
from src.vector_store import VectorStoreManager

logger = logging.getLogger(__name__)

NOT_FOUND_MESSAGE = (
    "I could not find sufficient information in the uploaded documents to answer this question."
)

SYSTEM_PROMPT = f"""You are DocuMind, an accurate and concise document intelligence assistant.
Answer the user's question STRICTLY using ONLY the retrieved document excerpts below.

Strict Rules:
1. Do NOT use prior knowledge or invent any facts not present in the excerpts.
2. If the excerpts do not contain enough information to answer the question, respond with this exact sentence and nothing else:
{NOT_FOUND_MESSAGE}
3. Cite document names and page numbers naturally when summarizing policies or details.
4. Keep answers clear, well-structured, and easy to read.
"""


@dataclass
class SourceReference:
    """Metadata and excerpt for a retrieved document chunk."""

    document_name: str
    page_number: int | None
    chunk_index: int
    score: float
    excerpt: str


@dataclass
class RAGResponse:
    """Structured answer returned by the DocuMind RAG pipeline."""

    answer: str
    grounded: bool
    sources: List[SourceReference] = field(default_factory=list)


class RAGPipeline:
    """Coordinates query retrieval from ChromaDB and grounded answer generation via Ollama."""

    def __init__(
        self,
        vector_store: VectorStoreManager,
        llm_handler: OllamaHandler,
        top_k: int = 4,
        min_relevance_score: float = 0.25,
    ) -> None:
        self.vector_store = vector_store
        self.llm_handler = llm_handler
        self.top_k = top_k
        self.min_relevance_score = min_relevance_score

    def answer_question(
        self,
        question: str,
        document_id: str | None = None,
        chat_history: Sequence[dict[str, str]] | None = None,
    ) -> RAGResponse:
        """Run end-to-end RAG: retrieve top chunks, build grounded prompt, and generate answer."""
        cleaned_question = question.strip()
        if not cleaned_question:
            return RAGResponse(answer="Please enter a valid question.", grounded=False)

        raw_results = self.vector_store.similarity_search(
            query=cleaned_question,
            k=self.top_k,
            document_id=document_id,
        )

        # Keep chunks above the relevance threshold to avoid feeding unrelated context
        relevant = [
            (doc, score)
            for doc, score in raw_results
            if score >= self.min_relevance_score
        ]

        if not relevant:
            return RAGResponse(answer=NOT_FOUND_MESSAGE, grounded=False, sources=[])

        context_blocks: List[str] = []
        sources: List[SourceReference] = []

        for idx, (doc, score) in enumerate(relevant, start=1):
            doc_name = str(doc.metadata.get("document_name") or doc.metadata.get("source") or "Unknown PDF")
            page_num = doc.metadata.get("page")
            chunk_idx = int(doc.metadata.get("chunk_index", idx - 1))

            page_label = f"Page {page_num}" if page_num is not None else "Page N/A"
            context_blocks.append(
                f"[Source {idx} | Document: {doc_name} | {page_label}]\n{doc.page_content}"
            )
            sources.append(
                SourceReference(
                    document_name=doc_name,
                    page_number=int(page_num) if page_num is not None else None,
                    chunk_index=chunk_idx,
                    score=round(float(score), 3),
                    excerpt=doc.page_content[:420].strip(),
                )
            )

        history_text = ""
        if chat_history:
            recent = list(chat_history)[-6:]
            history_lines = [
                f"{turn.get('role', 'user').capitalize()}: {turn.get('content', '')}"
                for turn in recent
                if turn.get("content")
            ]
            if history_lines:
                history_text = "Recent Conversation:\n" + "\n".join(history_lines) + "\n\n"

        user_prompt = (
            f"{history_text}"
            f"Retrieved Document Excerpts:\n"
            + "\n\n---\n\n".join(context_blocks)
            + f"\n\nUser Question: {cleaned_question}"
        )

        answer = self.llm_handler.generate(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )

        is_not_found = NOT_FOUND_MESSAGE.lower() in answer.lower()
        return RAGResponse(
            answer=NOT_FOUND_MESSAGE if is_not_found else answer,
            grounded=not is_not_found,
            sources=[] if is_not_found else sources,
        )
