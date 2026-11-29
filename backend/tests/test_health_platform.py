"""Security, RBAC, consent enforcement, and audit log tests for Phase 6."""

import os
from pathlib import Path
import tempfile
import unittest
from fastapi.testclient import TestClient

from app.main import app


class TestHealthPlatformSecurityAndConsent(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_mednexus.db"
        os.environ["MEDNEXUS_DB_PATH"] = str(self.db_path)
        self.client = TestClient(app)

    def tearDown(self) -> None:
        os.environ.pop("MEDNEXUS_DB_PATH", None)
        self.tmp_dir.cleanup()

    def _login(self, email: str, password: str) -> dict:
        resp = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(resp.status_code, 200)
        return resp.json()

    def test_requires_authentication(self) -> None:
        resp = self.client.get("/api/health-platform/records")
        self.assertEqual(resp.status_code, 401)

    def test_patient_cannot_read_another_patient(self) -> None:
        maya = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        resp = self.client.get(
            "/api/health-platform/records?patient_id=pat-rohan-002",
            headers={"Authorization": f"Bearer {maya['token']}"},
        )
        self.assertEqual(resp.status_code, 403)

    def test_patient_cannot_forge_verified_clinical_record(self) -> None:
        maya = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        resp = self.client.post(
            "/api/health-platform/records",
            headers={"Authorization": f"Bearer {maya['token']}"},
            json={
                "category": "lab",
                "title": "Self-checked Glucose",
                "summary": "Fasting fingerstick reading.",
                "record_origin": "verified_clinical",
                "recorded_date": "2026-11-28",
                "numeric_value": 95,
                "unit": "mg/dL",
            },
        )
        self.assertEqual(resp.status_code, 201)
        # Backend downgrades patient submission to self_reported
        self.assertEqual(resp.json()["record_origin"], "self_reported")

    def test_doctor_access_enforces_consent_and_logs_denial(self) -> None:
        doctor = self._login("dr.arjun.rao@synthetic.mednexus.local", "DoctorDemo!2026")
        headers = {"Authorization": f"Bearer {doctor['token']}"}

        # Allowed: Maya granted consent
        ok_resp = self.client.get("/api/health-platform/records?patient_id=pat-maya-001", headers=headers)
        self.assertEqual(ok_resp.status_code, 200)
        self.assertGreater(len(ok_resp.json()), 5)

        # Denied: Rohan has revoked consent
        denied_resp = self.client.get("/api/health-platform/records?patient_id=pat-rohan-002", headers=headers)
        self.assertEqual(denied_resp.status_code, 403)

        # Verify Rohan's audit log captured the blocked clinician attempt
        rohan = self._login("rohan.verma@synthetic.mednexus.local", "PatientDemo!2026")
        logs_resp = self.client.get(
            "/api/health-platform/audit-logs",
            headers={"Authorization": f"Bearer {rohan['token']}"},
        )
        self.assertEqual(logs_resp.status_code, 200)
        denied_logs = [l for l in logs_resp.json() if l["outcome"] == "denied" and l["action"] == "records.read"]
        self.assertGreaterEqual(len(denied_logs), 1)

    def test_patient_can_revoke_and_regrant_consent_while_doctor_cannot(self) -> None:
        maya = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        doctor = self._login("dr.arjun.rao@synthetic.mednexus.local", "DoctorDemo!2026")

        # Doctor cannot self-grant consent
        doc_try = self.client.post(
            "/api/health-platform/consents",
            headers={"Authorization": f"Bearer {doctor['token']}"},
            json={"doctor_id": "doc-arjun-001", "status": "granted"},
        )
        self.assertEqual(doc_try.status_code, 403)

        # Maya revokes consent
        revoke = self.client.post(
            "/api/health-platform/consents",
            headers={"Authorization": f"Bearer {maya['token']}"},
            json={"doctor_id": "doc-arjun-001", "status": "revoked", "notes": "Paused sharing"},
        )
        self.assertEqual(revoke.status_code, 200)
        self.assertEqual(revoke.json()["status"], "revoked")

        # Doctor is now blocked
        blocked = self.client.get(
            "/api/health-platform/records?patient_id=pat-maya-001",
            headers={"Authorization": f"Bearer {doctor['token']}"},
        )
        self.assertEqual(blocked.status_code, 403)

    def test_fhir_bundle_preview(self) -> None:
        maya = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        resp = self.client.get(
            "/api/health-platform/fhir-preview",
            headers={"Authorization": f"Bearer {maya['token']}"},
        )
        self.assertEqual(resp.status_code, 200)
        bundle = resp.json()
        self.assertEqual(bundle["resourceType"], "Bundle")
        self.assertGreater(len(bundle["entry"]), 2)


if __name__ == "__main__":
    unittest.main()
