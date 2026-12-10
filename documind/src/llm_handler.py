"""Local Ollama LLM connection, health checks, and generation handler."""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass

import requests
from langchain_ollama import ChatOllama

logger = logging.getLogger(__name__)


class OllamaError(Exception):
    """Raised when Ollama is unreachable, missing the model, or times out."""


@dataclass
class OllamaStatus:
    """Health check status for the local Ollama runtime."""

    is_running: bool
    model_available: bool
    model_name: str
    installed_models: list[str]
    message: str


class OllamaHandler:
    """Manages local LLM inference through a running Ollama server."""

    def __init__(
        self,
        model_name: str | None = None,
        base_url: str | None = None,
        timeout_seconds: int | None = None,
    ) -> None:
        self.model_name = model_name or os.getenv("OLLAMA_MODEL", "llama3.2:3b")
        self.base_url = (base_url or os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")).rstrip("/")
        self.timeout_seconds = int(
            timeout_seconds or os.getenv("OLLAMA_TIMEOUT_SECONDS", "120")
        )

    def check_health(self) -> OllamaStatus:
        """Check whether Ollama is running locally and whether the configured model is pulled."""
        try:
            response = requests.get(f"{self.base_url}/api/tags", timeout=4)
            response.raise_for_status()
            payload = response.json()
        except requests.ConnectionError:
            return OllamaStatus(
                is_running=False,
                model_available=False,
                model_name=self.model_name,
                installed_models=[],
                message=(
                    f"Ollama is not running at {self.base_url}. "
                    "Install Ollama from https://ollama.com and start it before asking questions."
                ),
            )
        except requests.RequestException as exc:
            return OllamaStatus(
                is_running=False,
                model_available=False,
                model_name=self.model_name,
                installed_models=[],
                message=f"Unable to reach Ollama at {self.base_url}: {exc}",
            )

        models = [m.get("name", "") for m in payload.get("models", []) if m.get("name")]
        base_target = self.model_name.split(":")[0]
        is_available = any(
            m == self.model_name or m.startswith(f"{self.model_name}:") or m.split(":")[0] == base_target
            for m in models
        )

        if not is_available:
            return OllamaStatus(
                is_running=True,
                model_available=False,
                model_name=self.model_name,
                installed_models=models,
                message=(
                    f"Ollama is running, but model '{self.model_name}' is not downloaded yet. "
                    f"Run: ollama pull {self.model_name}"
                ),
            )

        return OllamaStatus(
            is_running=True,
            model_available=True,
            model_name=self.model_name,
            installed_models=models,
            message=f"Ollama ready ({self.model_name})",
        )

    def get_llm(self) -> ChatOllama:
        """Instantiate the LangChain ChatOllama client configured for low-hallucination RAG."""
        return ChatOllama(
            model=self.model_name,
            base_url=self.base_url,
            temperature=0.1,
            client_kwargs={"timeout": self.timeout_seconds},
        )

    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Invoke the local Ollama model with explicit error handling and timeout protection."""
        status = self.check_health()
        if not status.is_running or not status.model_available:
            raise OllamaError(status.message)

        try:
            llm = self.get_llm()
            response = llm.invoke(
                [
                    ("system", system_prompt),
                    ("human", user_prompt),
                ]
            )
            content = str(response.content).strip()
            if not content:
                raise OllamaError("Ollama returned an empty response.")
            return content
        except TimeoutError as exc:
            raise OllamaError(
                f"Model generation timed out after {self.timeout_seconds}s. "
                "Try a smaller model (such as llama3.2:3b) or ask a shorter question."
            ) from exc
        except OllamaError:
            raise
        except Exception as exc:
            logger.exception("Ollama generation failed")
            raise OllamaError(f"Local LLM error: {exc}") from exc
