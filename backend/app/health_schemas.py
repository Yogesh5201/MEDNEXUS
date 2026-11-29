"""Pydantic schemas for Phase 6 Authentication, Health Records, Consent & Audit Logs."""

from typing import Literal
from pydantic import BaseModel, Field


UserRole = Literal["patient", "doctor"]
RecordCategory = Literal[
    "condition",
    "medication",
    "allergy",
    "lab",
    "imaging",
    "symptom",
    "surgery",
]
RecordOrigin = Literal["verified_clinical", "self_reported", "ai_note"]
ConsentStatus = Literal["granted", "revoked"]


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=120)
    role: UserRole = "patient"
    specialty: str | None = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    id: str
    email: str
    full_name: str
    role: UserRole
    specialty: str | None = None
    is_synthetic: bool = True


class AuthResponse(BaseModel):
    token: str
    user: UserPublic


class HealthRecordCreate(BaseModel):
    patient_id: str | None = None
    category: RecordCategory
    title: str = Field(..., min_length=2, max_length=160)
    summary: str = Field(..., min_length=3, max_length=2000)
    record_origin: RecordOrigin = "self_reported"
    recorded_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    numeric_value: float | None = None
    unit: str | None = Field(default=None, max_length=40)
    reference_range: str | None = Field(default=None, max_length=80)


class HealthRecordOut(BaseModel):
    id: str
    patient_id: str
    category: RecordCategory
    title: str
    summary: str
    record_origin: RecordOrigin
    recorded_date: str
    numeric_value: float | None = None
    unit: str | None = None
    reference_range: str | None = None
    author_id: str
    author_name: str
    created_at: str


class ConsentUpdateRequest(BaseModel):
    doctor_id: str = Field(..., min_length=2, max_length=80)
    status: ConsentStatus
    scopes: list[str] = Field(default_factory=lambda: ["records", "labs", "imaging", "timeline"])
    notes: str = Field(default="", max_length=300)


class ConsentOut(BaseModel):
    id: str
    patient_id: str
    patient_name: str
    doctor_id: str
    doctor_name: str
    doctor_specialty: str | None = None
    status: ConsentStatus
    scopes: list[str]
    notes: str
    updated_at: str


class AuditLogOut(BaseModel):
    id: str
    actor_id: str
    actor_name: str
    actor_role: str
    action: str
    target_patient_id: str | None = None
    outcome: Literal["allowed", "denied"]
    detail: str
    created_at: str
