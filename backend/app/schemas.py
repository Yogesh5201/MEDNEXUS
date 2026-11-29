"""Pydantic schemas for the MEDNEXUS Medical AI service."""

from typing import Literal
from pydantic import BaseModel, Field


AudienceMode = Literal["public", "professional"]
UrgencyLevel = Literal["routine", "prompt_care", "emergency"]
ConfidenceLevel = Literal["educational-high", "moderate", "limited"]


class PatientContext(BaseModel):
    """Optional user-provided synthetic or personal context."""

    medications: list[str] = Field(default_factory=list)
    allergies: list[str] = Field(default_factory=list)
    conditions: list[str] = Field(default_factory=list)
    pain_observations: list[str] = Field(default_factory=list)


class ChatTurn(BaseModel):
    """Single message turn in the conversation history."""

    role: Literal["user", "assistant"]
    content: str


class MedicalChatRequest(BaseModel):
    """Request payload for conversational medical information."""

    message: str = Field(..., min_length=1, max_length=4000)
    audience_mode: AudienceMode = "public"
    context: PatientContext = Field(default_factory=PatientContext)
    history: list[ChatTurn] = Field(default_factory=list)
    preferred_model: str | None = None


class EvidenceCitation(BaseModel):
    """Grounded biomedical/educational citation retrieved locally."""

    id: str
    title: str
    source: str
    summary: str
    relevance_score: float = Field(ge=0.0, le=1.0)


class SafetyAssessment(BaseModel):
    """Clinical safety check output applied to every AI response."""

    urgency: UrgencyLevel
    emergency_detected: bool
    warnings: list[str] = Field(default_factory=list)
    blocked_autonomous_action: bool = False
    disclaimer: str


class MedicalChatResponse(BaseModel):
    """Structured response from the provider-independent AI layer."""

    reply: str
    uncertainty_note: str
    confidence_level: ConfidenceLevel
    citations: list[EvidenceCitation] = Field(default_factory=list)
    safety: SafetyAssessment
    differential_considerations: list[str] = Field(default_factory=list)
    questions_for_doctor: list[str] = Field(default_factory=list)
    provider_used: str
    model_used: str


class DocumentSummaryRequest(BaseModel):
    """Request payload for summarizing a medical note or lab report."""

    document_text: str = Field(..., min_length=10, max_length=15000)
    audience_mode: AudienceMode = "public"


class DocumentSummaryResponse(BaseModel):
    """Plain-language or clinician-oriented summary of a medical document."""

    summary: str
    key_points: list[str] = Field(default_factory=list)
    questions_for_doctor: list[str] = Field(default_factory=list)
    safety: SafetyAssessment
    provider_used: str
    model_used: str


class HealthStatusResponse(BaseModel):
    """Health check reporting FastAPI and local Ollama status."""

    status: str
    ollama_available: bool
    ollama_url: str
    available_models: list[str] = Field(default_factory=list)
    active_adapter: str
