"""Pydantic schemas for the MEDNEXUS Clinical Intelligence Platform."""

from typing import Any, Literal
from pydantic import BaseModel, Field


AudienceMode = Literal["public", "professional"]
UrgencyLevel = Literal["routine", "prompt_care", "emergency"]
TriageTier = Literal["emergency", "urgent_assessment", "prompt_consultation", "self_care_info"]
ConfidenceLevel = Literal["educational-high", "moderate", "limited"]


class PatientContext(BaseModel):
    """Optional user-provided synthetic or authorized context."""

    medications: list[str] = Field(default_factory=list)
    allergies: list[str] = Field(default_factory=list)
    conditions: list[str] = Field(default_factory=list)
    pain_observations: list[str] = Field(default_factory=list)


class ChatTurn(BaseModel):
    """Single message turn in the conversation history."""

    role: Literal["user", "assistant"]
    content: str


class MedicalChatRequest(BaseModel):
    """Request payload for conversational medical intelligence."""

    message: str = Field(..., min_length=1, max_length=4000)
    audience_mode: AudienceMode = "public"
    context: PatientContext = Field(default_factory=PatientContext)
    history: list[ChatTurn] = Field(default_factory=list)
    preferred_model: str | None = None
    preferred_provider: str | None = None
    use_llm: bool = True
    use_live_evidence: bool = False
    timeout_seconds: float | None = Field(default=None, ge=1.0, le=60.0)
    patient_id: str | None = None


class EvidenceCitation(BaseModel):
    """Grounded biomedical/educational citation with transparent evidence classification."""

    id: str
    title: str
    source: str
    source_organization: str = "MEDNEXUS Curated Reference"
    published_or_updated: str = "Reviewed 2025-11"
    supporting_passage: str = ""
    summary: str
    relevance_score: float = Field(ge=0.0, le=1.0)
    evidence_type: str = "Established Medical Knowledge"
    url: str | None = None
    limitations: str = "Educational clinical summary only; interpret alongside exam and testing."
    freshness_status: str = "current"


class SafetyAssessment(BaseModel):
    """Clinical safety rules assessment applied before any LLM or response generation."""

    urgency: UrgencyLevel
    triage_tier: TriageTier = "self_care_info"
    triage_label: str = "General health information and self-care guidance"
    emergency_detected: bool
    warnings: list[str] = Field(default_factory=list)
    triggered_rules: list[str] = Field(default_factory=list)
    blocked_autonomous_action: bool = False
    disclaimer: str
    safety_note: str = ""


class AnatomyReferenceItem(BaseModel):
    part_id: str
    name: str
    system: str
    group: str
    description: str = ""


class IntakeStateSummary(BaseModel):
    positive_symptoms: list[str] = Field(default_factory=list)
    negative_findings: list[str] = Field(default_factory=list)
    duration: str | None = None
    onset: str | None = None
    temperature: str | None = None
    severity: str | None = None
    progression: str | None = None
    missing_questions: list[str] = Field(default_factory=list)
    contradiction_note: str | None = None


class DifferentialItem(BaseModel):
    condition: str
    supporting_evidence: list[str] = Field(default_factory=list)
    opposing_or_missing: list[str] = Field(default_factory=list)
    must_not_miss: bool = False


class ClinicalReasoningPayload(BaseModel):
    clinical_summary: str
    positive_findings: list[str] = Field(default_factory=list)
    negative_findings: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    differentials: list[DifferentialItem] = Field(default_factory=list)
    suggested_workup: list[str] = Field(default_factory=list)
    uncertainty_limitations: str


class MedicalChatResponse(BaseModel):
    """Comprehensive structured response from MEDNEXUS Clinical Intelligence."""

    reply: str
    uncertainty_note: str
    confidence_level: ConfidenceLevel
    citations: list[EvidenceCitation] = Field(default_factory=list)
    safety: SafetyAssessment
    differential_considerations: list[str] = Field(default_factory=list)
    questions_for_doctor: list[str] = Field(default_factory=list)
    intake_state: IntakeStateSummary = Field(default_factory=IntakeStateSummary)
    anatomy_region: str | None = None
    linked_anatomy: list[AnatomyReferenceItem] = Field(default_factory=list)
    clinical_reasoning: ClinicalReasoningPayload | None = None
    provider_used: str
    model_used: str
    inference_status: str = "rules_only"
    fallback_reason: str | None = None
    model_generated_explanation: str | None = None
    evidence_provenance: dict[str, Any] = Field(default_factory=dict)
    deterministic_rules_summary: dict[str, Any] = Field(default_factory=dict)
    guardrail_audit: dict[str, Any] = Field(default_factory=dict)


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


class MedicationAnalysisRequest(BaseModel):
    medications: list[str] = Field(default_factory=list)
    allergies: list[str] = Field(default_factory=list)
    conditions: list[str] = Field(default_factory=list)


class ImagingReportRequest(BaseModel):
    report_text: str = Field(..., min_length=8, max_length=15000)
    audience_mode: AudienceMode = "public"


class DoctorCopilotRequest(BaseModel):
    patient_id: str
    chief_complaint: str = Field(..., min_length=2, max_length=2000)
    pain_observations: list[str] = Field(default_factory=list)


class HealthStatusResponse(BaseModel):
    """Health check reporting FastAPI, local Ollama, PDF parser, and OCR availability."""

    status: str
    ollama_available: bool
    ollama_url: str
    available_models: list[str] = Field(default_factory=list)
    active_adapter: str
    default_timeout_seconds: float = 18.0
    pdf_extraction_available: bool = True
    ocr_available: bool = False
    ocr_engine: str | None = None
    provider_registry: list[dict[str, Any]] = Field(default_factory=list)
