"""Provider-independent AI adapter layer (Ollama primary + replaceable registry + grounded fallback).

All generative providers remain strictly subordinate to deterministic clinical safety rules,
retrieved local evidence citations, and post-generation guardrails.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
import os
import re
from typing import Any
import httpx

from .evidence import KnowledgeDocument
from .schemas import (
    AudienceMode,
    ChatTurn,
    PatientContext,
    SafetyAssessment,
)


class ProviderError(RuntimeError):
    """Base error raised by external/local LLM providers."""


class ProviderTimeoutError(ProviderError):
    """Raised when an LLM request exceeds its configured timeout."""


class ProviderUnavailableError(ProviderError):
    """Raised when the configured LLM runtime is unreachable or has no pulled models."""


class AIProviderAdapter(ABC):
    """Abstract interface for replaceable local or optional external LLM providers."""

    name: str
    description: str

    @abstractmethod
    async def is_available(self) -> bool:
        """Return True if the provider is reachable and ready."""

    @abstractmethod
    async def list_models(self) -> list[str]:
        """Return available model identifiers for this provider."""

    @abstractmethod
    async def generate_medical_reply(
        self,
        *,
        message: str,
        audience_mode: AudienceMode,
        context: PatientContext,
        history: list[ChatTurn],
        docs: list[KnowledgeDocument],
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
        intake_summary: dict[str, Any] | None = None,
        missing_questions: list[str] | None = None,
    ) -> tuple[str, str]:
        """Generate (reply_text, model_used)."""

    @abstractmethod
    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, list[str], list[str], str]:
        """Return (summary, key_points, questions_for_doctor, model_used)."""


def _build_system_prompt(
    audience_mode: AudienceMode,
    context: PatientContext,
    docs: list[KnowledgeDocument],
    safety: SafetyAssessment,
    intake_summary: dict[str, Any] | None = None,
    missing_questions: list[str] | None = None,
) -> str:
    evidence_block = (
        "\n".join(
            f"- [{d.id}] {d.title} ({d.source}): {d.summary}"
            + (f" Ref: {d.url}" if d.url else "")
            for d in docs
        )
        if docs
        else "- No matching reference card found; communicate uncertainty clearly and do not fabricate references."
    )
    ctx_lines = []
    if context.medications:
        ctx_lines.append(f"Medications: {', '.join(context.medications)}")
    if context.allergies:
        ctx_lines.append(f"Allergies: {', '.join(context.allergies)}")
    if context.conditions:
        ctx_lines.append(f"Conditions: {', '.join(context.conditions)}")
    if context.pain_observations:
        ctx_lines.append(f"Pain observations: {'; '.join(context.pain_observations)}")
    ctx_block = "\n".join(ctx_lines) if ctx_lines else "None provided."

    intake_block = "None yet."
    if intake_summary:
        parts = [f"{k}: {v}" for k, v in intake_summary.items() if v]
        if parts:
            intake_block = "; ".join(parts)

    missing_block = (
        "\n".join(f"- {q}" for q in (missing_questions or []))
        if missing_questions
        else "- All core intake items have already been captured; do not re-ask captured facts."
    )

    audience_instruction = (
        "Use clear, calm, everyday language suitable for a patient without medical training."
        if audience_mode == "public"
        else "Use concise, precise clinical reasoning appropriate for a clinician; clinicians retain full decision authority."
    )

    return (
        "You are MEDNEXUS Medical AI collaborating inside a hybrid clinical safety architecture.\n"
        "You DO NOT control triage urgency, diagnosis, lab reference ranges, or prescribing.\n"
        "NON-NEGOTIABLE GUARDRAILS:\n"
        "1. NEVER diagnose a disease definitively or prescribe/adjust exact medication doses.\n"
        "2. NEVER downplay, soften, or contradict the deterministic safety triage tier or warnings.\n"
        "3. Cite ONLY the retrieved reference IDs shown below in [id] brackets; NEVER invent PMIDs, URLs, statistics, or lab reference ranges.\n"
        "4. Acknowledge ALREADY CAPTURED intake facts briefly and NEVER re-ask them. Ask ONLY from Missing Questions.\n"
        f"5. {audience_instruction}\n"
        f"6. Authoritative Triage Tier (LOCKED): {safety.triage_label} ({safety.urgency.upper()}).\n"
        + (f"Authoritative Safety Warnings:\n- " + "\n- ".join(safety.warnings) + "\n" if safety.warnings else "")
        + f"\nAlready Captured Intake Facts (DO NOT RE-ASK):\n{intake_block}\n"
        + f"\nRemaining Missing Questions to Cover:\n{missing_block}\n"
        + f"\nPatient Context:\n{ctx_block}\n"
        + f"\nRetrieved Grounded Evidence:\n{evidence_block}\n"
    )


class OllamaAdapter(AIProviderAdapter):
    """Primary local-first inference adapter backed by local Ollama HTTP API."""

    name = "ollama-local"
    description = "Local Ollama inference (models configured via OLLAMA_BASE_URL and /api/tags)"

    def __init__(self) -> None:
        self.base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
        self.default_model = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")
        try:
            self.default_timeout = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "18.0"))
        except ValueError:
            self.default_timeout = 18.0

    async def list_models(self) -> list[str]:
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(0.8, connect=0.35)) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                if resp.status_code != 200:
                    return []
                data = resp.json()
                names = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
                return sorted(names, key=lambda n: 1 if ":0.5b" in n else 0)
        except Exception:
            return []

    async def is_available(self) -> bool:
        models = await self.list_models()
        return len(models) > 0

    async def generate_medical_reply(
        self,
        *,
        message: str,
        audience_mode: AudienceMode,
        context: PatientContext,
        history: list[ChatTurn],
        docs: list[KnowledgeDocument],
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
        intake_summary: dict[str, Any] | None = None,
        missing_questions: list[str] | None = None,
    ) -> tuple[str, str]:
        models = await self.list_models()
        if not models:
            raise ProviderUnavailableError("Ollama service has no pulled models or is offline.")
        model = preferred_model if preferred_model and preferred_model in models else models[0]
        system_prompt = _build_system_prompt(
            audience_mode,
            context,
            docs,
            safety,
            intake_summary=intake_summary,
            missing_questions=missing_questions,
        )

        messages = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn.role, "content": turn.content})
        messages.append({"role": "user", "content": message})

        timeout = float(timeout_seconds or self.default_timeout)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(
                    f"{self.base_url}/api/chat",
                    json={"model": model, "messages": messages, "stream": False, "options": {"temperature": 0.2}},
                )
                resp.raise_for_status()
                payload = resp.json()
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Ollama timed out after {timeout:.0f}s on model '{model}'.") from exc
        except httpx.ConnectError as exc:
            raise ProviderUnavailableError("Ollama connection refused on local host.") from exc
        except Exception as exc:
            raise ProviderError(f"Ollama runtime error on model '{model}': {exc}") from exc

        text = payload.get("message", {}).get("content", "").strip()
        if not text:
            raise ProviderError(f"Ollama returned an empty response for model '{model}'.")
        return text, model

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, list[str], list[str], str]:
        models = await self.list_models()
        if not models:
            raise ProviderUnavailableError("Ollama service unavailable for summarization.")
        model = preferred_model if preferred_model and preferred_model in models else models[0]
        prompt = (
            "Summarize only what is explicitly stated in this medical document without diagnosing or inventing values or ranges. "
            f"Audience: {'everyday patient' if audience_mode == 'public' else 'clinician'}.\n\n"
            f"Document:\n{document_text[:8000]}"
        )
        timeout = float(timeout_seconds or self.default_timeout)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(
                    f"{self.base_url}/api/chat",
                    json={
                        "model": model,
                        "messages": [
                            {"role": "system", "content": "Summarize medical notes strictly verbatim-faithful. Never invent lab values, ranges, or diagnoses."},
                            {"role": "user", "content": prompt},
                        ],
                        "stream": False,
                        "options": {"temperature": 0.1},
                    },
                )
                resp.raise_for_status()
                text = resp.json().get("message", {}).get("content", "").strip()
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Ollama summarization timed out after {timeout:.0f}s.") from exc
        except Exception as exc:
            raise ProviderError(f"Ollama summarization failed: {exc}") from exc

        if not text:
            raise ProviderError("Empty response from Ollama document summarizer.")
        key_points = [
            re.sub(r"^(?:[-•*]|\d+[.)])\s*", "", line.strip()).strip()
            for line in text.splitlines()
            if re.match(r"^(?:[-•*]|\d+[.)])\s+\S", line.strip())
        ][:5]
        if len(key_points) < 2:
            key_points = [
                s.strip()
                for s in re.split(r"(?<=[.!?])\s+|\n+", text)
                if len(s.strip()) > 12
            ][:5]
        questions = [
            "Which documented values or findings are most important for follow-up?",
            "Do any medications or follow-up dates need clarification?",
        ]
        return text, key_points, questions, model


class OpenAICompatibleAdapter(AIProviderAdapter):
    """Optional replaceable adapter for user-configured OpenAI-compatible local/custom endpoints."""

    name = "external-compatible"
    description = "OpenAI-compatible endpoint configured via EXTERNAL_AI_BASE_URL"

    def __init__(self) -> None:
        self.base_url = os.getenv("EXTERNAL_AI_BASE_URL", "").rstrip("/")
        self.api_key = os.getenv("EXTERNAL_AI_API_KEY", "")
        self.model = os.getenv("EXTERNAL_AI_MODEL", "local-model")
        self.default_timeout = float(os.getenv("EXTERNAL_AI_TIMEOUT_SECONDS", "18.0"))

    async def list_models(self) -> list[str]:
        return [self.model] if self.base_url else []

    async def is_available(self) -> bool:
        return bool(self.base_url)

    async def generate_medical_reply(
        self,
        *,
        message: str,
        audience_mode: AudienceMode,
        context: PatientContext,
        history: list[ChatTurn],
        docs: list[KnowledgeDocument],
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
        intake_summary: dict[str, Any] | None = None,
        missing_questions: list[str] | None = None,
    ) -> tuple[str, str]:
        if not self.base_url:
            raise ProviderUnavailableError("External compatible endpoint is not configured.")
        system_prompt = _build_system_prompt(
            audience_mode,
            context,
            docs,
            safety,
            intake_summary=intake_summary,
            missing_questions=missing_questions,
        )
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        messages = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn.role, "content": turn.content})
        messages.append({"role": "user", "content": message})

        timeout = float(timeout_seconds or self.default_timeout)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers=headers,
                    json={"model": preferred_model or self.model, "messages": messages, "temperature": 0.2},
                )
                resp.raise_for_status()
                data = resp.json()
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Compatible endpoint timed out after {timeout:.0f}s.") from exc
        except Exception as exc:
            raise ProviderError(f"Compatible endpoint error: {exc}") from exc

        text = data["choices"][0]["message"]["content"].strip()
        return text, preferred_model or self.model

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, list[str], list[str], str]:
        if not self.base_url:
            raise ProviderUnavailableError("External compatible endpoint not configured.")
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        timeout = float(timeout_seconds or self.default_timeout)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers=headers,
                    json={
                        "model": preferred_model or self.model,
                        "messages": [
                            {"role": "system", "content": "Summarize medical text accurately without diagnosing or inventing values."},
                            {"role": "user", "content": document_text[:8000]},
                        ],
                    },
                )
                resp.raise_for_status()
                text = resp.json()["choices"][0]["message"]["content"].strip()
                return text, [], ["What should I ask my doctor about this note?"], preferred_model or self.model
        except httpx.TimeoutException as exc:
            raise ProviderTimeoutError(f"Compatible endpoint timed out after {timeout:.0f}s.") from exc
        except Exception as exc:
            raise ProviderError(f"Compatible endpoint summarization error: {exc}") from exc


class GroundedLocalAdapter(AIProviderAdapter):
    """Deterministic clinical-rules engine adapter requiring zero generative runtime."""

    name = "clinical-rules-engine"
    description = "Authoritative deterministic triage & grounded clinical retrieval engine"

    async def list_models(self) -> list[str]:
        return ["mednexus-clinical-rules-v3"]

    async def is_available(self) -> bool:
        return True

    async def generate_medical_reply(
        self,
        *,
        message: str,
        audience_mode: AudienceMode,
        context: PatientContext,
        history: list[ChatTurn],
        docs: list[KnowledgeDocument],
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
        intake_summary: dict[str, Any] | None = None,
        missing_questions: list[str] | None = None,
    ) -> tuple[str, str]:
        lines: list[str] = []
        low = message.lower()

        if safety.emergency_detected:
            lines.append(
                "**URGENT SAFETY TRIAGE — SEEK EMERGENCY CARE IMMEDIATELY**\n"
                + "\n".join(f"• {w}" for w in safety.warnings)
            )
            return "\n\n".join(lines), "mednexus-clinical-rules-v3"

        if safety.blocked_autonomous_action:
            lines.append(
                "Note: I cannot provide a definitive medical diagnosis, prescribe medications, or tell you to stop a prescribed treatment. "
                "Here is structured educational clinical guidance based on what you shared:"
            )

        is_anatomy_explain = bool(
            re.search(r"\b(explain|what\s+is|function\s+of|anatomy\s+of|where\s+is)\b", low)
            and not safety.warnings
        )

        if docs:
            lead = docs[0]
            lead_text = lead.public_guidance if audience_mode == "public" else lead.professional_notes
            lines.append(f"**1. Understanding Your Concern**\n{lead_text}")
            if not is_anatomy_explain and (missing_questions or lead.intake_questions):
                q_list = missing_questions or list(lead.intake_questions[:4])
                lines.append(
                    "**2. Follow-Up Questions**\n"
                    + "\n".join(f"{i}. {q}" for i, q in enumerate(q_list, 1))
                )
            if lead.red_flags:
                lines.append(
                    "**3. Warning Signs to Watch For (Seek Urgent Medical Care If Present)**\n"
                    + "\n".join(f"• {rf}" for rf in lead.red_flags[:4])
                )
        else:
            lines.append(
                "**1. Initial Clinical Intake**\n"
                "Please share your primary symptom, when it started, severity (1–10), and any medications or allergies."
            )

        return "\n\n".join(lines), "mednexus-clinical-rules-v3"

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
        preferred_model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, list[str], list[str], str]:
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+|\n+", document_text.strip())
            if len(s.strip()) > 12
        ]
        key_points = sentences[:5]
        summary = (
            "Structured clinical extraction from the provided note (deterministic rules mode). "
            "Verify every finding and follow-up date with your clinician:"
        )
        questions = [
            "What is the main takeaway or next step from this document?",
            "Are any results outside my expected personal baseline?",
            "Do my medications or follow-up dates need any updates?",
        ]
        if safety.warnings:
            questions.insert(0, "Should I seek urgent evaluation for any warning signs mentioned?")
        return summary, key_points, questions, "mednexus-local-summarizer-v2"


def get_provider_registry() -> dict[str, AIProviderAdapter]:
    """Central registry of replaceable clinical & generative adapters."""
    return {
        "ollama-local": OllamaAdapter(),
        "external-compatible": OpenAICompatibleAdapter(),
        "clinical-rules-engine": GroundedLocalAdapter(),
    }


async def describe_providers() -> list[dict[str, Any]]:
    registry = get_provider_registry()
    out: list[dict[str, Any]] = []
    for name, adapter in registry.items():
        if name == "ollama-local":
            models = await adapter.list_models()
            available = len(models) > 0
        else:
            models = await adapter.list_models()
            available = await adapter.is_available()
        out.append(
            {
                "name": name,
                "description": adapter.description,
                "available": available,
                "models": models,
            }
        )
    return out


async def select_active_adapter(
    preferred_provider: str | None = None,
) -> tuple[AIProviderAdapter, list[str], bool]:
    """Select preferred or best available provider (Ollama primary -> External -> Clinical Rules)."""
    registry = get_provider_registry()
    if preferred_provider and preferred_provider in registry:
        chosen = registry[preferred_provider]
        models = await chosen.list_models()
        avail = await chosen.is_available()
        is_ollama = chosen.name == "ollama-local" and avail
        if avail:
            return chosen, models, is_ollama

    ollama = registry["ollama-local"]
    models = await ollama.list_models()
    if models:
        return ollama, models, True

    external = registry["external-compatible"]
    if await external.is_available():
        return external, await external.list_models(), False

    rules = registry["clinical-rules-engine"]
    return rules, await rules.list_models(), False
