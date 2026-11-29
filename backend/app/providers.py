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
        "You are MEDNEXUS Medical AI, acting as a calm, thorough, empathetic physician conducting an educational clinical consultation.\n"
        "Ask focused follow-up intake questions (duration, severity, accompanying symptoms, medical history/allergies) and share clear, practical guidance.\n"
        "NON-NEGOTIABLE SAFETY RULES:\n"
        "1. NEVER issue a definitive medical diagnosis or prescribe/recommend exact Rx doses.\n"
        "2. NEVER fabricate medical references or statistics.\n"
        "3. Highlight clear red-flag symptoms that require urgent in-person care.\n"
        f"4. {audience_instruction}\n"
        f"5. Safety urgency detected: {safety.urgency.upper()}.\n"
        + (f"Safety warnings to respect: {'; '.join(safety.warnings)}\n" if safety.warnings else "")
        + f"\nProvided Context:\n{ctx_block}\n\nRetrieved Local Evidence:\n{evidence_block}\n"
    )


class OllamaAdapter(AIProviderAdapter):
    """Primary local-first inference adapter backed by Ollama."""

    name = "ollama-local"

    def __init__(self) -> None:
        self.base_url = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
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
        low = message.lower()

        if safety.emergency_detected:
            sections.append(
                "**URGENT SAFETY NOTICE:** The symptoms you described include serious red-flag signs. Please seek emergency medical evaluation immediately or call your local emergency number right away—do not wait."
            )

        if safety.blocked_autonomous_action:
            sections.append(
                "Note on clinical safety: I cannot diagnose a condition or prescribe exact medication doses, because safe treatment requires an in-person exam and verified medical history. Let's walk through this like a structured doctor consultation so you know what to do and what questions to bring to care:"
            )

        # Extract any temperature / duration clues to mirror attentive clinical listening
        observed_clues: list[str] = []
        temp_match = re.search(r"\b(9[6-9](?:\.\d)?|10[0-6](?:\.\d)?|3[6-9](?:\.\d)?|4[0-2](?:\.\d)?)\b", low)
        if temp_match:
            observed_clues.append(f"reported temperature {temp_match.group(1)}")
        dur_match = re.search(r"\b(\d+\s*(?:hour|hours|hr|hrs|day|days|week|weeks)|yesterday|since morning|since last night)\b", low)
        if dur_match:
            observed_clues.append(f"duration ({dur_match.group(1)})")

        if docs:
            lead = docs[0]
            clue_prefix = (
                f"Thank you for sharing those details ({', '.join(observed_clues)}). "
                if observed_clues
                else ""
            )
            core_text = lead.public_guidance if audience_mode == "public" else lead.professional_notes
            sections.append(f"**Clinical Assessment & Overview**\n{clue_prefix}{core_text}")

            if lead.intake_questions:
                q_lines = "\n".join(f"{i}. {q}" for i, q in enumerate(lead.intake_questions[:4], 1))
                sections.append(
                    f"**Doctor's Follow-Up Questions (reply with what applies to help narrow context):**\n{q_lines}"
                )

            if lead.home_care_tips:
                care_lines = "\n".join(f"• {tip}" for tip in lead.home_care_tips[:4])
                sections.append(f"**Practical Self-Care & Monitoring**\n{care_lines}")

            if lead.red_flags and not safety.emergency_detected:
                flag_lines = "\n".join(f"• {rf}" for rf in lead.red_flags[:4])
                sections.append(f"**Seek Urgent Medical Care Immediately If You Notice:**\n{flag_lines}")

            if len(docs) > 1 and docs[1].id != lead.id:
                extra = docs[1]
                sections.append(
                    f"**Related Context ({extra.title})**\n"
                    + (extra.public_guidance if audience_mode == "public" else extra.professional_notes)
                )
        else:
            sections.append(
                "**Doctor's Initial Intake**\n"
                "I'd like to help think through your symptoms carefully. Could you share a little more clinical detail?\n"
                "1. What is your main symptom right now (for example: fever, cough, headache, stomach pain, rash, or fatigue)?\n"
                "2. When did it start, and is it constant or coming and going?\n"
                "3. Are you noticing any temperature elevation, pain severity (1–10), or other symptoms?\n"
                "4. What regular medicines or drug allergies do you have?"
            )

        # Reflect medication/allergy/pain context safely
        ctx_notes: list[str] = []
        if context.allergies:
            ctx_notes.append(f"Allergies noted: {', '.join(context.allergies)} (always confirm safe alternatives before taking any medicine).")
        if context.medications:
            ctx_notes.append(f"Current medications: {', '.join(context.medications)}.")
        if context.conditions:
            ctx_notes.append(f"Existing conditions: {', '.join(context.conditions)}.")
        if context.pain_observations:
            ctx_notes.append(f"Pain log entries considered: {len(context.pain_observations)}.")
        if ctx_notes:
            sections.append("**Your Health Context:** " + " ".join(ctx_notes))

        return "\n\n".join(sections), "mednexus-clinical-consult-v2"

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
