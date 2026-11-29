"""Provider-independent AI adapter layer (Ollama primary + replaceable adapters + local grounded fallback)."""

from abc import ABC, abstractmethod
import os
import re
import httpx

from .evidence import KnowledgeDocument
from .schemas import (
    AudienceMode,
    ChatTurn,
    PatientContext,
    SafetyAssessment,
)


class AIProviderAdapter(ABC):
    """Abstract interface for local or optional external AI providers."""

    name: str

    @abstractmethod
    async def is_available(self) -> bool:
        """Return True if the provider is reachable and ready."""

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
    ) -> tuple[str, str]:
        """Generate (reply_text, model_used)."""

    @abstractmethod
    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
    ) -> tuple[str, list[str], list[str], str]:
        """Return (summary, key_points, questions_for_doctor, model_used)."""


def _build_system_prompt(
    audience_mode: AudienceMode,
    context: PatientContext,
    docs: list[KnowledgeDocument],
    safety: SafetyAssessment,
) -> str:
    evidence_block = (
        "\n".join(f"- [{d.id}] {d.title} ({d.source}): {d.summary}" for d in docs)
        if docs
        else "- No matching reference card found; communicate uncertainty clearly."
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

    audience_instruction = (
        "Use clear, calm, everyday language suitable for a patient without medical training."
        if audience_mode == "public"
        else "Use precise clinical terminology appropriate for a qualified clinician, while keeping clinicians responsible for all decisions."
    )

    return (
        "You are MEDNEXUS Medical AI, an educational health intelligence assistant.\n"
        "NON-NEGOTIABLE SAFETY RULES:\n"
        "1. NEVER autonomously diagnose a condition or prescribe/recommend exact medication doses.\n"
        "2. NEVER fabricate medical references or statistics.\n"
        "3. Clearly communicate uncertainty and distinguish general education from medical advice.\n"
        f"4. {audience_instruction}\n"
        f"5. Safety urgency detected: {safety.urgency.upper()}.\n"
        + (f"Safety warnings to respect: {'; '.join(safety.warnings)}\n" if safety.warnings else "")
        + f"\nProvided Context:\n{ctx_block}\n\nRetrieved Local Evidence:\n{evidence_block}\n"
    )


class OllamaAdapter(AIProviderAdapter):
    """Primary local-first inference adapter backed by Ollama."""

    name = "ollama-local"

    def __init__(self) -> None:
        self.base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
        self.default_model = os.getenv("OLLAMA_MODEL", "llama3.2:3b")

    async def list_models(self) -> list[str]:
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                if resp.status_code != 200:
                    return []
                data = resp.json()
                return [m.get("name", "") for m in data.get("models", []) if m.get("name")]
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
    ) -> tuple[str, str]:
        models = await self.list_models()
        model = preferred_model if preferred_model and preferred_model in models else (models[0] if models else self.default_model)
        system_prompt = _build_system_prompt(audience_mode, context, docs, safety)

        messages = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn.role, "content": turn.content})
        messages.append({"role": "user", "content": message})

        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{self.base_url}/api/chat",
                json={"model": model, "messages": messages, "stream": False},
            )
            resp.raise_for_status()
            payload = resp.json()
            text = payload.get("message", {}).get("content", "").strip()
            return text, model

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
    ) -> tuple[str, list[str], list[str], str]:
        models = await self.list_models()
        model = models[0] if models else self.default_model
        prompt = (
            "Summarize this medical document clearly without diagnosing or inventing facts. "
            f"Audience: {'everyday patient' if audience_mode == 'public' else 'clinician'}.\n\n"
            f"Document:\n{document_text[:8000]}"
        )
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{self.base_url}/api/chat",
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": "Summarize medical notes accurately and plainly. Never invent lab values."},
                        {"role": "user", "content": prompt},
                    ],
                    "stream": False,
                },
            )
            resp.raise_for_status()
            text = resp.json().get("message", {}).get("content", "").strip()
            key_points = [line.strip("-• ").strip() for line in text.splitlines() if line.strip().startswith(("-", "•"))][:5]
            questions = [
                "Which values or findings in this note are most important for my follow-up?",
                "Do any medications or next steps need clarification?",
            ]
            return text, key_points, questions, model


class OpenAICompatibleAdapter(AIProviderAdapter):
    """Optional replaceable adapter for user-configured compatible endpoints."""

    name = "external-compatible"

    def __init__(self) -> None:
        self.base_url = os.getenv("EXTERNAL_AI_BASE_URL", "").rstrip("/")
        self.api_key = os.getenv("EXTERNAL_AI_API_KEY", "")
        self.model = os.getenv("EXTERNAL_AI_MODEL", "local-model")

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
    ) -> tuple[str, str]:
        system_prompt = _build_system_prompt(audience_mode, context, docs, safety)
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        messages = [{"role": "system", "content": system_prompt}]
        for turn in history[-6:]:
            messages.append({"role": turn.role, "content": turn.content})
        messages.append({"role": "user", "content": message})

        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json={"model": preferred_model or self.model, "messages": messages},
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"].strip()
            return text, preferred_model or self.model

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
    ) -> tuple[str, list[str], list[str], str]:
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json={
                    "model": self.model,
                    "messages": [
                        {"role": "system", "content": "Summarize medical text accurately without diagnosing."},
                        {"role": "user", "content": document_text[:8000]},
                    ],
                },
            )
            resp.raise_for_status()
            text = resp.json()["choices"][0]["message"]["content"].strip()
            return text, [], ["What should I ask my doctor about this note?"], self.model


class GroundedLocalAdapter(AIProviderAdapter):
    """Deterministic zero-dependency fallback when Ollama is not running locally."""

    name = "local-grounded-knowledge"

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
    ) -> tuple[str, str]:
        sections: list[str] = []

        if safety.emergency_detected:
            sections.append(
                "URGENT SAFETY NOTICE: Based on the symptoms described, please seek immediate emergency medical care or call local emergency services right away."
            )

        if safety.blocked_autonomous_action:
            sections.append(
                "I cannot diagnose a condition or prescribe medications/doses. I can, however, share general educational context and questions to prepare for a licensed clinician."
            )

        if docs:
            lead = docs[0]
            sections.append(
                lead.public_guidance if audience_mode == "public" else lead.professional_notes
            )
            if len(docs) > 1:
                extra = docs[1]
                sections.append(
                    extra.public_guidance if audience_mode == "public" else extra.professional_notes
                )
        else:
            sections.append(
                "I do not have enough specific local medical reference material matching all details of your question to give a tailored breakdown. "
                "A qualified healthcare professional can evaluate your full history, physical exam, and any needed tests."
            )

        # Reflect medication/allergy/pain context clearly
        ctx_notes: list[str] = []
        if context.allergies:
            ctx_notes.append(f"Recorded allergies to highlight during care: {', '.join(context.allergies)}.")
        if context.medications:
            ctx_notes.append(f"Current medications in context: {', '.join(context.medications)}.")
        if context.conditions:
            ctx_notes.append(f"Existing conditions in context: {', '.join(context.conditions)}.")
        if context.pain_observations:
            ctx_notes.append(f"Pain log entries considered: {len(context.pain_observations)}.")
        if ctx_notes:
            sections.append("Context noted: " + " ".join(ctx_notes))

        return "\n\n".join(sections), "mednexus-local-reference-v1"

    async def summarize_document(
        self,
        *,
        document_text: str,
        audience_mode: AudienceMode,
        safety: SafetyAssessment,
    ) -> tuple[str, list[str], list[str], str]:
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+|\n+", document_text.strip())
            if len(s.strip()) > 12
        ]
        key_points = sentences[:5]
        if audience_mode == "public":
            summary = (
                "Plain-language structured extraction from the provided note (local fallback mode). "
                "Review the key statements below with your doctor to confirm exact clinical meaning:"
            )
        else:
            summary = (
                "Structured clinical extraction from provided document text (local deterministic mode; verify against primary record):"
            )

        questions = [
            "What is the main takeaway or next step from this document?",
            "Are any results outside the expected range for me personally?",
            "Do my medications or follow-up dates need any updates?",
        ]
        if safety.warnings:
            questions.insert(0, "Should I seek urgent evaluation for any warning signs mentioned?")

        return summary, key_points, questions, "mednexus-local-summarizer-v1"


async def select_active_adapter() -> tuple[AIProviderAdapter, list[str], bool]:
    """Select local Ollama if running, else optional external adapter, else grounded local fallback."""
    ollama = OllamaAdapter()
    models = await ollama.list_models()
    if models:
        return ollama, models, True

    external = OpenAICompatibleAdapter()
    if await external.is_available():
        return external, [external.model], False

    return GroundedLocalAdapter(), [], False
