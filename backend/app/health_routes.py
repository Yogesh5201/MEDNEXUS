"""Phase 6 Health Platform routes: auth, personal health records, consent, RBAC, audit logs, FHIR preview."""

import json
import secrets
import sqlite3
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

from .auth import create_session, get_current_user
from .db import get_conn, hash_password, utc_now_iso, verify_password, write_audit_log
from .health_schemas import (
    AuditLogOut,
    AuthResponse,
    ConsentOut,
    ConsentUpdateRequest,
    HealthRecordCreate,
    HealthRecordOut,
    LoginRequest,
    RegisterRequest,
    UserPublic,
)

router = APIRouter(tags=["Phase 6 Health Platform"])


def _has_active_consent(conn: sqlite3.Connection, patient_id: str, doctor_id: str) -> bool:
    row = conn.execute(
        """
        SELECT status FROM consents
        WHERE patient_id = ? AND doctor_id = ?
        """,
        (patient_id, doctor_id),
    ).fetchone()
    return row is not None and row["status"] == "granted"


def _row_to_record(row: sqlite3.Row) -> HealthRecordOut:
    return HealthRecordOut(
        id=row["id"],
        patient_id=row["patient_id"],
        category=row["category"],
        title=row["title"],
        summary=row["summary"],
        record_origin=row["record_origin"],
        recorded_date=row["recorded_date"],
        numeric_value=row["numeric_value"],
        unit=row["unit"],
        reference_range=row["reference_range"],
        author_id=row["author_id"],
        author_name=row["author_name"],
        created_at=row["created_at"],
    )


@router.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest) -> AuthResponse:
    email = req.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Valid email address required.")

    user_id = f"{'doc' if req.role == 'doctor' else 'pat'}-{secrets.token_hex(4)}"
    pw_hash, salt = hash_password(req.password)
    now = utc_now_iso()

    with get_conn() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing is not None:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

        conn.execute(
            """
            INSERT INTO users (id, email, full_name, role, specialty, is_synthetic, password_hash, salt, created_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
            """,
            (user_id, email, req.full_name.strip(), req.role, req.specialty, pw_hash, salt, now),
        )
        token = create_session(conn, user_id)
        write_audit_log(
            conn,
            actor_id=user_id,
            actor_name=req.full_name.strip(),
            actor_role=req.role,
            action="auth.register",
            target_patient_id=user_id if req.role == "patient" else None,
            outcome="allowed",
            detail=f"Registered new {req.role} account.",
        )

    return AuthResponse(
        token=token,
        user=UserPublic(
            id=user_id,
            email=email,
            full_name=req.full_name.strip(),
            role=req.role,
            specialty=req.specialty,
            is_synthetic=True,
        ),
    )


@router.post("/api/auth/login", response_model=AuthResponse)
def login(req: LoginRequest) -> AuthResponse:
    email = req.email.strip().lower()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if row is None or not verify_password(req.password, row["password_hash"], row["salt"]):
            write_audit_log(
                conn,
                actor_id=row["id"] if row else "anonymous",
                actor_name=email,
                actor_role=row["role"] if row else "unknown",
                action="auth.login",
                target_patient_id=row["id"] if row and row["role"] == "patient" else None,
                outcome="denied",
                detail="Invalid email or password attempt.",
            )
            raise HTTPException(status_code=401, detail="Invalid email or password.")

        token = create_session(conn, row["id"])
        write_audit_log(
            conn,
            actor_id=row["id"],
            actor_name=row["full_name"],
            actor_role=row["role"],
            action="auth.login",
            target_patient_id=row["id"] if row["role"] == "patient" else None,
            outcome="allowed",
            detail="Signed in to MEDNEXUS Health Platform.",
        )
        return AuthResponse(
            token=token,
            user=UserPublic(
                id=row["id"],
                email=row["email"],
                full_name=row["full_name"],
                role=row["role"],
                specialty=row["specialty"],
                is_synthetic=bool(row["is_synthetic"]),
            ),
        )


@router.post("/api/auth/logout")
def logout(
    authorization: str | None = Header(default=None),
    user: UserPublic = Depends(get_current_user),
) -> dict[str, str]:
    token = authorization.split(" ", 1)[1].strip() if authorization else ""
    with get_conn() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="auth.logout",
            target_patient_id=user.id if user.role == "patient" else None,
            outcome="allowed",
            detail="Signed out.",
        )
    return {"status": "signed_out"}


@router.get("/api/auth/me", response_model=UserPublic)
def me(user: UserPublic = Depends(get_current_user)) -> UserPublic:
    return user


@router.get("/api/health-platform/records", response_model=list[HealthRecordOut])
def list_records(
    patient_id: str | None = Query(default=None),
    user: UserPublic = Depends(get_current_user),
) -> list[HealthRecordOut]:
    target_id = patient_id or user.id

    with get_conn() as conn:
        if user.role == "patient":
            if target_id != user.id:
                write_audit_log(
                    conn,
                    actor_id=user.id,
                    actor_name=user.full_name,
                    actor_role=user.role,
                    action="records.read",
                    target_patient_id=target_id,
                    outcome="denied",
                    detail="Patient attempted to read another patient's records.",
                )
                raise HTTPException(status_code=403, detail="Patients may only access their own records.")
        else:
            if not patient_id:
                raise HTTPException(status_code=400, detail="Doctor requests must specify patient_id.")
            if not _has_active_consent(conn, target_id, user.id):
                write_audit_log(
                    conn,
                    actor_id=user.id,
                    actor_name=user.full_name,
                    actor_role=user.role,
                    action="records.read",
                    target_patient_id=target_id,
                    outcome="denied",
                    detail="Blocked clinician read without active patient consent.",
                )
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: patient consent is required to view these records.",
                )

        rows = conn.execute(
            """
            SELECT * FROM health_records
            WHERE patient_id = ?
            ORDER BY recorded_date DESC, created_at DESC
            """,
            (target_id,),
        ).fetchall()

        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="records.read",
            target_patient_id=target_id,
            outcome="allowed",
            detail=f"Viewed {len(rows)} health record(s).",
        )
        return [_row_to_record(r) for r in rows]


@router.post("/api/health-platform/records", response_model=HealthRecordOut, status_code=status.HTTP_201_CREATED)
def create_record(
    req: HealthRecordCreate,
    user: UserPublic = Depends(get_current_user),
) -> HealthRecordOut:
    target_id = req.patient_id or user.id

    with get_conn() as conn:
        if user.role == "patient":
            if target_id != user.id:
                raise HTTPException(status_code=403, detail="Patients may only add records to their own profile.")
            # Patients cannot forge verified_clinical records
            origin = "ai_note" if req.record_origin == "ai_note" else "self_reported"
        else:
            if not req.patient_id:
                raise HTTPException(status_code=400, detail="Doctor must specify patient_id.")
            if not _has_active_consent(conn, target_id, user.id):
                write_audit_log(
                    conn,
                    actor_id=user.id,
                    actor_name=user.full_name,
                    actor_role=user.role,
                    action="records.create",
                    target_patient_id=target_id,
                    outcome="denied",
                    detail="Blocked clinician write without active patient consent.",
                )
                raise HTTPException(status_code=403, detail="Patient consent is required to add clinical records.")
            origin = "verified_clinical"

        rec_id = f"rec-{secrets.token_hex(5)}"
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO health_records (
                id, patient_id, category, title, summary, record_origin,
                recorded_date, numeric_value, unit, reference_range,
                author_id, author_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec_id,
                target_id,
                req.category,
                req.title.strip(),
                req.summary.strip(),
                origin,
                req.recorded_date,
                req.numeric_value,
                req.unit,
                req.reference_range,
                user.id,
                user.full_name,
                now,
            ),
        )
        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="records.create",
            target_patient_id=target_id,
            outcome="allowed",
            detail=f"Added {req.category} ({origin}): {req.title.strip()}",
        )
        row = conn.execute("SELECT * FROM health_records WHERE id = ?", (rec_id,)).fetchone()
        return _row_to_record(row)


@router.delete("/api/health-platform/records/{record_id}")
def delete_record(
    record_id: str,
    user: UserPublic = Depends(get_current_user),
) -> dict[str, str]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM health_records WHERE id = ?", (record_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Record not found.")

        allowed = (user.role == "patient" and row["patient_id"] == user.id) or (
            user.role == "doctor"
            and row["author_id"] == user.id
            and _has_active_consent(conn, row["patient_id"], user.id)
        )
        if not allowed:
            write_audit_log(
                conn,
                actor_id=user.id,
                actor_name=user.full_name,
                actor_role=user.role,
                action="records.delete",
                target_patient_id=row["patient_id"],
                outcome="denied",
                detail=f"Unauthorized delete attempt on record {record_id}.",
            )
            raise HTTPException(status_code=403, detail="You are not authorized to delete this record.")

        conn.execute("DELETE FROM health_records WHERE id = ?", (record_id,))
        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="records.delete",
            target_patient_id=row["patient_id"],
            outcome="allowed",
            detail=f"Deleted record: {row['title']}",
        )
    return {"status": "deleted"}


@router.get("/api/health-platform/consents", response_model=list[ConsentOut])
def list_consents(user: UserPublic = Depends(get_current_user)) -> list[ConsentOut]:
    with get_conn() as conn:
        if user.role == "patient":
            # Return existing consents plus any registered doctors not yet consented
            doctors = conn.execute("SELECT id, full_name, specialty FROM users WHERE role = 'doctor'").fetchall()
            existing = {
                r["doctor_id"]: r
                for r in conn.execute("SELECT * FROM consents WHERE patient_id = ?", (user.id,)).fetchall()
            }
            out: list[ConsentOut] = []
            for doc in doctors:
                c = existing.get(doc["id"])
                out.append(
                    ConsentOut(
                        id=c["id"] if c else f"pending-{doc['id']}",
                        patient_id=user.id,
                        patient_name=user.full_name,
                        doctor_id=doc["id"],
                        doctor_name=doc["full_name"],
                        doctor_specialty=doc["specialty"],
                        status=c["status"] if c else "revoked",
                        scopes=json.loads(c["scopes"]) if c else ["records", "labs", "imaging", "timeline"],
                        notes=c["notes"] if c else "No active consent granted.",
                        updated_at=c["updated_at"] if c else utc_now_iso(),
                    )
                )
            return out

        # Doctor view: list all patients and their consent status for this doctor (no clinical data exposed!)
        patients = conn.execute("SELECT id, full_name FROM users WHERE role = 'patient'").fetchall()
        existing = {
            r["patient_id"]: r
            for r in conn.execute("SELECT * FROM consents WHERE doctor_id = ?", (user.id,)).fetchall()
        }
        out = []
        for pat in patients:
            c = existing.get(pat["id"])
            out.append(
                ConsentOut(
                    id=c["id"] if c else f"none-{pat['id']}",
                    patient_id=pat["id"],
                    patient_name=pat["full_name"],
                    doctor_id=user.id,
                    doctor_name=user.full_name,
                    doctor_specialty=user.specialty,
                    status=c["status"] if c else "revoked",
                    scopes=json.loads(c["scopes"]) if c else [],
                    notes=c["notes"] if c else "Patient has not granted consent.",
                    updated_at=c["updated_at"] if c else utc_now_iso(),
                )
            )
        return out


@router.post("/api/health-platform/consents", response_model=ConsentOut)
def update_consent(
    req: ConsentUpdateRequest,
    user: UserPublic = Depends(get_current_user),
) -> ConsentOut:
    with get_conn() as conn:
        if user.role != "patient":
            write_audit_log(
                conn,
                actor_id=user.id,
                actor_name=user.full_name,
                actor_role=user.role,
                action="consent.update",
                target_patient_id=None,
                outcome="denied",
                detail="Clinician attempted to alter patient consent directly.",
            )
            raise HTTPException(
                status_code=403,
                detail="Only patients can grant or revoke their own consent.",
            )

        doc = conn.execute(
            "SELECT id, full_name, specialty FROM users WHERE id = ? AND role = 'doctor'",
            (req.doctor_id,),
        ).fetchone()
        if doc is None:
            raise HTTPException(status_code=404, detail="Doctor account not found.")

        now = utc_now_iso()
        existing = conn.execute(
            "SELECT id FROM consents WHERE patient_id = ? AND doctor_id = ?",
            (user.id, doc["id"]),
        ).fetchone()
        con_id = existing["id"] if existing else f"con-{secrets.token_hex(4)}"

        conn.execute(
            """
            INSERT INTO consents (id, patient_id, doctor_id, status, scopes, notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(patient_id, doctor_id) DO UPDATE SET
                status = excluded.status,
                scopes = excluded.scopes,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            """,
            (con_id, user.id, doc["id"], req.status, json.dumps(req.scopes), req.notes, now),
        )
        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action=f"consent.{req.status}",
            target_patient_id=user.id,
            outcome="allowed",
            detail=f"Consent {req.status} for {doc['full_name']}.",
        )
        return ConsentOut(
            id=con_id,
            patient_id=user.id,
            patient_name=user.full_name,
            doctor_id=doc["id"],
            doctor_name=doc["full_name"],
            doctor_specialty=doc["specialty"],
            status=req.status,
            scopes=req.scopes,
            notes=req.notes,
            updated_at=now,
        )


@router.get("/api/health-platform/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    user: UserPublic = Depends(get_current_user),
) -> list[AuditLogOut]:
    with get_conn() as conn:
        if user.role == "patient":
            rows = conn.execute(
                """
                SELECT * FROM audit_logs
                WHERE target_patient_id = ? OR actor_id = ?
                ORDER BY created_at DESC
                LIMIT 50
                """,
                (user.id, user.id),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM audit_logs
                WHERE actor_id = ?
                ORDER BY created_at DESC
                LIMIT 50
                """,
                (user.id,),
            ).fetchall()

        return [
            AuditLogOut(
                id=r["id"],
                actor_id=r["actor_id"],
                actor_name=r["actor_name"],
                actor_role=r["actor_role"],
                action=r["action"],
                target_patient_id=r["target_patient_id"],
                outcome=r["outcome"],
                detail=r["detail"],
                created_at=r["created_at"],
            )
            for r in rows
        ]


@router.get("/api/health-platform/fhir-preview")
def fhir_bundle_preview(
    patient_id: str | None = Query(default=None),
    user: UserPublic = Depends(get_current_user),
) -> dict:
    """Return an educational HL7 FHIR R4 Bundle preview for synthetic records."""
    target_id = patient_id or user.id
    with get_conn() as conn:
        if user.role == "patient" and target_id != user.id:
            raise HTTPException(status_code=403, detail="Unauthorized FHIR export target.")
        if user.role == "doctor":
            if not patient_id or not _has_active_consent(conn, target_id, user.id):
                raise HTTPException(status_code=403, detail="Active patient consent required for FHIR export.")

        pat = conn.execute("SELECT id, full_name, email FROM users WHERE id = ?", (target_id,)).fetchone()
        if pat is None:
            raise HTTPException(status_code=404, detail="Patient not found.")

        rows = conn.execute(
            "SELECT * FROM health_records WHERE patient_id = ? ORDER BY recorded_date DESC",
            (target_id,),
        ).fetchall()

        entries: list[dict] = [
            {
                "resource": {
                    "resourceType": "Patient",
                    "id": pat["id"],
                    "name": [{"text": pat["full_name"]}],
                    "meta": {"tag": [{"code": "synthetic-test-patient"}]},
                }
            }
        ]
        for r in rows:
            if r["category"] == "lab":
                obs: dict = {
                    "resourceType": "Observation",
                    "id": r["id"],
                    "status": "final" if r["record_origin"] == "verified_clinical" else "preliminary",
                    "code": {"text": r["title"]},
                    "subject": {"reference": f"Patient/{pat['id']}"},
                    "effectiveDateTime": r["recorded_date"],
                    "note": [{"text": f"Origin: {r['record_origin']} — {r['summary']}"}],
                }
                if r["numeric_value"] is not None:
                    obs["valueQuantity"] = {
                        "value": r["numeric_value"],
                        "unit": r["unit"] or "",
                    }
                entries.append({"resource": obs})
            elif r["category"] == "condition":
                entries.append(
                    {
                        "resource": {
                            "resourceType": "Condition",
                            "id": r["id"],
                            "code": {"text": r["title"]},
                            "subject": {"reference": f"Patient/{pat['id']}"},
                            "recordedDate": r["recorded_date"],
                            "note": [{"text": r["summary"]}],
                        }
                    }
                )
            elif r["category"] == "medication":
                entries.append(
                    {
                        "resource": {
                            "resourceType": "MedicationStatement",
                            "id": r["id"],
                            "status": "active",
                            "medicationCodeableConcept": {"text": r["title"]},
                            "subject": {"reference": f"Patient/{pat['id']}"},
                            "dateAsserted": r["recorded_date"],
                        }
                    }
                )
            elif r["category"] == "allergy":
                entries.append(
                    {
                        "resource": {
                            "resourceType": "AllergyIntolerance",
                            "id": r["id"],
                            "code": {"text": r["title"]},
                            "patient": {"reference": f"Patient/{pat['id']}"},
                            "recordedDate": r["recorded_date"],
                        }
                    }
                )

        write_audit_log(
            conn,
            actor_id=user.id,
            actor_name=user.full_name,
            actor_role=user.role,
            action="fhir.preview",
            target_patient_id=target_id,
            outcome="allowed",
            detail="Generated educational HL7 FHIR R4 Bundle preview.",
        )
        return {
            "resourceType": "Bundle",
            "type": "collection",
            "timestamp": utc_now_iso(),
            "entry": entries,
        }
