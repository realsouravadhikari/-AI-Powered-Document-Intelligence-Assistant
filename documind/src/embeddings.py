"""Local text embedding generator using Sentence Transformers."""

from __future__ import annotations

import logging
import os
from functools import lru_cache

from langchain_huggingface import HuggingFaceEmbeddings

logger = logging.getLogger(__name__)

DEFAULT_EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"


class EmbeddingInitError(Exception):
    """Raised when the local Sentence Transformers embedding model cannot be loaded."""


@lru_cache(maxsize=2)
def get_embedding_model(model_name: str | None = None) -> HuggingFaceEmbeddings:
    """
    Load and cache the local Sentence Transformers embedding model.

    Runs strictly on local CPU with normalized embeddings for accurate cosine similarity.
    """
    selected_model = model_name or os.getenv("EMBEDDING_MODEL_NAME", DEFAULT_EMBEDDING_MODEL)
    try:
        logger.info("Loading local embedding model: %s", selected_model)
        return HuggingFaceEmbeddings(
            model_name=selected_model,
            model_kwargs={"device": "cpu"},
            encode_kwargs={"normalize_embeddings": True},
        )
    except Exception as exc:
        logger.exception("Failed to initialize embedding model '%s'", selected_model)
        raise EmbeddingInitError(
            f"Could not load embedding model '{selected_model}'. "
            "Ensure sentence-transformers is installed and run once with internet access "
            f"to download the local model weights. Details: {exc}"
        ) from exc
