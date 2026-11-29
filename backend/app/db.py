"""Local SQLite storage with synthetic seed data for Phase 6 (PostgreSQL-portable schema)."""

from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
from typing import Iterator


DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "mednexus_local.db"


def get_db_path() -> Path:
    env_path = os.getenv("MEDNEXUS_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    actual_salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        actual_salt.encode("utf-8"),
        120_000,
    ).hex()
    return digest, actual_salt


def verify_password(password: str, expected_hash: str, salt: str) -> bool:
    computed, _ = hash_password(password, salt)
    return hmac.compare_digest(computed, expected_hash)


def init_db() -> None:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('patient', 'doctor')),
                specialty TEXT,
                is_synthetic INTEGER NOT NULL DEFAULT 1,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS health_records (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                category TEXT NOT NULL CHECK(category IN ('condition', 'medication', 'allergy', 'lab', 'imaging', 'symptom', 'surgery')),
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                record_origin TEXT NOT NULL CHECK(record_origin IN ('verified_clinical', 'self_reported', 'ai_note')),
                recorded_date TEXT NOT NULL,
                numeric_value REAL,
                unit TEXT,
                reference_range TEXT,
                author_id TEXT NOT NULL,
                author_name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS consents (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('granted', 'revoked')),
                scopes TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL,
                UNIQUE(patient_id, doctor_id),
                FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                actor_id TEXT NOT NULL,
                actor_name TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                action TEXT NOT NULL,
                target_patient_id TEXT,
                outcome TEXT NOT NULL CHECK(outcome IN ('allowed', 'denied')),
                detail TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )

        # Seed synthetic demo accounts and records only when empty
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count == 0:
            _seed_synthetic_data(conn)
        conn.commit()
    finally:
        conn.close()


def _seed_synthetic_data(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()

    p1_hash, p1_salt = hash_password("PatientDemo!2026")
    p2_hash, p2_salt = hash_password("PatientDemo!2026")
    d1_hash, d1_salt = hash_password("DoctorDemo!2026")

    users = [
        (
            "pat-maya-001",
            "maya.patel@synthetic.mednexus.local",
            "Maya Patel (Synthetic)",
            "patient",
            None,
            1,
            p1_hash,
            p1_salt,
            now,
        ),
        (
            "pat-rohan-002",
            "rohan.verma@synthetic.mednexus.local",
            "Rohan Verma (Synthetic)",
            "patient",
            None,
            1,
            p2_hash,
            p2_salt,
            now,
        ),
        (
            "doc-arjun-001",
            "dr.arjun.rao@synthetic.mednexus.local",
            "Dr. Arjun Rao (Synthetic)",
            "doctor",
            "Internal Medicine",
            1,
            d1_hash,
            d1_salt,
            now,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO users (id, email, full_name, role, specialty, is_synthetic, password_hash, salt, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        users,
    )

    # Maya grants consent to Dr. Arjun; Rohan has revoked/no consent
    consents = [
        (
            "con-001",
            "pat-maya-001",
            "doc-arjun-001",
            "granted",
            json.dumps(["records", "labs", "imaging", "timeline"]),
            "Primary care follow-up access (synthetic consent)",
            now,
        ),
        (
            "con-002",
            "pat-rohan-002",
            "doc-arjun-001",
            "revoked",
            json.dumps(["records"]),
            "Access currently revoked by patient (synthetic test case)",
            now,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO consents (id, patient_id, doctor_id, status, scopes, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        consents,
    )

    records = [
        (
            "rec-001",
            "pat-maya-001",
            "condition",
            "Mild Essential Hypertension",
            "Monitored through lifestyle modifications and low-dose ACE inhibitor therapy.",
            "verified_clinical",
            "2025-09-14",
            None,
            None,
            None,
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-002",
            "pat-maya-001",
            "medication",
            "Lisinopril 10 mg",
            "Once daily oral tablet taken in the morning for blood pressure control.",
            "verified_clinical",
            "2025-09-14",
            10.0,
            "mg/day",
            None,
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-003",
            "pat-maya-001",
            "allergy",
            "Penicillin (Rash / Hives)",
            "Documented moderate cutaneous hypersensitivity reaction in 2019; avoid beta-lactam penicillins.",
            "verified_clinical",
            "2019-06-10",
            None,
            None,
            None,
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-004",
            "pat-maya-001",
            "surgery",
            "Laparoscopic Appendectomy",
            "Uncomplicated surgical removal of the appendix; full recovery.",
            "verified_clinical",
            "2018-03-22",
            None,
            None,
            None,
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-005",
            "pat-maya-001",
            "imaging",
            "Chest X-Ray (PA & Lateral)",
            "Clear lung fields, normal cardiomediastinal silhouette, no acute cardiopulmonary abnormality.",
            "verified_clinical",
            "2026-02-11",
            None,
            None,
            None,
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        # Longitudinal biomarker trends (HbA1c & Systolic BP)
        (
            "rec-006",
            "pat-maya-001",
            "lab",
            "HbA1c",
            "Baseline preventive metabolic screening.",
            "verified_clinical",
            "2025-10-05",
            6.1,
            "%",
            "4.0 - 5.6 %",
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-007",
            "pat-maya-001",
            "lab",
            "HbA1c",
            "3-month dietary and walking follow-up.",
            "verified_clinical",
            "2026-03-18",
            5.9,
            "%",
            "4.0 - 5.6 %",
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-008",
            "pat-maya-001",
            "lab",
            "HbA1c",
            "Improved glycemic trend on latest synthetic lab panel.",
            "verified_clinical",
            "2026-10-12",
            5.7,
            "%",
            "4.0 - 5.6 %",
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-009",
            "pat-maya-001",
            "lab",
            "Systolic Blood Pressure",
            "Pre-medication baseline clinic reading.",
            "verified_clinical",
            "2025-09-14",
            136.0,
            "mmHg",
            "90 - 120 mmHg",
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-010",
            "pat-maya-001",
            "lab",
            "Systolic Blood Pressure",
            "Home cuff morning average.",
            "self_reported",
            "2026-04-20",
            126.0,
            "mmHg",
            "90 - 120 mmHg",
            "pat-maya-001",
            "Maya Patel (Synthetic)",
            now,
        ),
        (
            "rec-011",
            "pat-maya-001",
            "lab",
            "Systolic Blood Pressure",
            "Recent clinic follow-up blood pressure.",
            "verified_clinical",
            "2026-10-12",
            121.0,
            "mmHg",
            "90 - 120 mmHg",
            "doc-arjun-001",
            "Dr. Arjun Rao (Synthetic)",
            now,
        ),
        (
            "rec-012",
            "pat-maya-001",
            "symptom",
            "Mild Right Knee Soreness After 5km Run",
            "Patient-logged observation; resolved with 48h rest. Educational note generated for discussion.",
            "ai_note",
            "2026-11-15",
            None,
            None,
            None,
            "pat-maya-001",
            "Maya Patel (Synthetic)",
            now,
        ),
        (
            "rec-013",
            "pat-rohan-002",
            "condition",
            "Seasonal Allergic Rhinitis",
            "Protected synthetic record belonging to Rohan Verma (requires active consent for clinician access).",
            "verified_clinical",
            "2026-04-02",
            None,
            None,
            None,
            "pat-rohan-002",
            "Rohan Verma (Synthetic)",
            now,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO health_records (
            id, patient_id, category, title, summary, record_origin,
            recorded_date, numeric_value, unit, reference_range,
            author_id, author_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        records,
    )

    conn.execute(
        """
        INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_patient_id, outcome, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "aud-seed-001",
            "pat-maya-001",
            "Maya Patel (Synthetic)",
            "patient",
            "consent.grant",
            "pat-maya-001",
            "allowed",
            "Synthetic seed: granted read/write clinical consent to Dr. Arjun Rao.",
            now,
        ),
    )


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    init_db()
    conn = sqlite3.connect(str(get_db_path()), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def write_audit_log(
    conn: sqlite3.Connection,
    *,
    actor_id: str,
    actor_name: str,
    actor_role: str,
    action: str,
    target_patient_id: str | None,
    outcome: str,
    detail: str,
) -> None:
    conn.execute(
        """
        INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_patient_id, outcome, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            f"aud-{secrets.token_hex(6)}",
            actor_id,
            actor_name,
            actor_role,
            action,
            target_patient_id,
            outcome,
            detail,
            utc_now_iso(),
        ),
    )
    conn.commit()
