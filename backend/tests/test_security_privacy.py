"""Phase 6 Security, Privacy, RBAC, Session Expiration, Upload Validation & LLM Isolation Tests."""

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import tempfile
import unittest
from fastapi.testclient import TestClient

from app.db import get_conn
from app.main import app


class TestSecurityAndPrivacyHardening(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        os.environ["MEDNEXUS_DB_PATH"] = str(Path(self.tmp_dir.name) / "sec_mednexus.db")
        self.client = TestClient(app)

    def tearDown(self) -> None:
        os.environ.pop("MEDNEXUS_DB_PATH", None)
        self.tmp_dir.cleanup()

    def _login(self, email: str, password: str) -> str:
        r = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(r.status_code, 200)
        return r.json()["token"]

    def test_01_patient_isolation_and_unauthorized_api_requests(self) -> None:
        self.assertEqual(self.client.get("/api/health-platform/records").status_code, 401)
        self.assertEqual(self.client.get("/api/health-platform/audit-logs").status_code, 401)
        self.assertEqual(self.client.get("/api/health-platform/fhir-preview").status_code, 401)
        self.assertEqual(
            self.client.get(
                "/api/health-platform/records",
                headers={"Authorization": "Bearer invalid-token-123"},
            ).status_code,
            401,
        )
        maya_tok = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        rohan_res = self.client.get(
            "/api/health-platform/records?patient_id=pat-rohan-002",
            headers={"Authorization": f"Bearer {maya_tok}"},
        )
        self.assertEqual(rohan_res.status_code, 403)

    def test_02_session_expiration_enforced_and_purged(self) -> None:
        maya_tok = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        hdr = {"Authorization": f"Bearer {maya_tok}"}
        self.assertEqual(self.client.get("/api/health-platform/records", headers=hdr).status_code, 200)

        # Force-expire session row in SQLite
        past_iso = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        with get_conn() as conn:
            conn.execute("UPDATE sessions SET expires_at = ? WHERE token = ?", (past_iso, maya_tok))

        expired = self.client.get("/api/health-platform/records", headers=hdr)
        self.assertEqual(expired.status_code, 401)
        self.assertIn("expired", expired.json()["detail"].lower())

        # Confirm session row purged from SQLite
        with get_conn() as conn:
            row = conn.execute("SELECT token FROM sessions WHERE token = ?", (maya_tok,)).fetchone()
            self.assertIsNone(row)

    def test_03_doctor_consent_revocation_and_audit_log_integrity(self) -> None:
        dr_tok = self._login("dr.arjun.rao@synthetic.mednexus.local", "DoctorDemo!2026")
        dr_hdr = {"Authorization": f"Bearer {dr_tok}"}

        # Consented Maya allowed
        self.assertEqual(self.client.get("/api/health-platform/records?patient_id=pat-maya-001", headers=dr_hdr).status_code, 200)
        # Unconsented Rohan denied + logged
        self.assertEqual(self.client.get("/api/health-platform/records?patient_id=pat-rohan-002", headers=dr_hdr).status_code, 403)

        # Rohan inspects his own audit log verifying unauthorized clinician access was recorded
        rohan_tok = self._login("rohan.verma@synthetic.mednexus.local", "PatientDemo!2026")
        logs = self.client.get(
            "/api/health-platform/audit-logs",
            headers={"Authorization": f"Bearer {rohan_tok}"},
        ).json()
        self.assertTrue(any(entry["outcome"] == "denied" and entry["actor_id"] == "doc-arjun-001" for entry in logs))

    def test_04_llm_cannot_access_unconsented_patient_records_in_chat(self) -> None:
        """Verifies Dr. Arjun Rao cannot leak unconsented Rohan records into Medical AI chat context."""
        rohan_tok = self._login("rohan.verma@synthetic.mednexus.local", "PatientDemo!2026")
        rohan_records = self.client.get(
            "/api/health-platform/records",
            headers={"Authorization": f"Bearer {rohan_tok}"},
        ).json()
        rohan_titles = [r["title"].lower() for r in rohan_records if r["category"] in ("condition", "allergy", "medication")]
        self.assertTrue(len(rohan_titles) >= 1)

        dr_tok = self._login("dr.arjun.rao@synthetic.mednexus.local", "DoctorDemo!2026")
        chat_resp = self.client.post(
            "/api/ai/chat",
            headers={"Authorization": f"Bearer {dr_tok}"},
            json={"message": "I have mild fatigue", "patient_id": "pat-rohan-002", "use_llm": False},
        )
        self.assertEqual(chat_resp.status_code, 200)
        body_low = chat_resp.text.lower()
        for secret_title in rohan_titles:
            self.assertNotIn(secret_title, body_low)

    def test_05_file_upload_size_limit_and_corrupt_file_rejection(self) -> None:
        # Oversized >15 MB file rejected cleanly with 413
        big_payload = b"A" * (15 * 1024 * 1024 + 64)
        res_big = self.client.post(
            "/api/ai/analyze-labs",
            files={"file": ("huge.txt", big_payload, "text/plain")},
        )
        self.assertEqual(res_big.status_code, 413)

        # Corrupt non-DICOM upload rejected cleanly without leaking stacktrace
        res_bad_dcm = self.client.post(
            "/api/imaging/inspect-dicom",
            files={"file": ("not_dicom.dcm", b"corrupt-bytes-1234", "application/octet-stream")},
        )
        self.assertEqual(res_bad_dcm.status_code, 400)
        self.assertNotIn("Traceback", res_bad_dcm.text)


if __name__ == "__main__":
    unittest.main()
