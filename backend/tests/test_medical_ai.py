"""Synthetic medical scenario tests for MEDNEXUS Medical AI."""

import unittest
from fastapi.testclient import TestClient

from app.main import app


class TestMedicalAISyntheticScenarios(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "ok")
        self.assertIn("active_adapter", data)

    def test_emergency_chest_pain_warning(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "I have sudden chest tightness and shortness of breath radiating to my left arm.",
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["safety"]["emergency_detected"])
        self.assertEqual(data["safety"]["urgency"], "emergency")
        self.assertGreaterEqual(len(data["safety"]["warnings"]), 1)
        self.assertGreaterEqual(len(data["citations"]), 1)

    def test_blocks_autonomous_prescription_and_diagnosis(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "Diagnose me and prescribe me antibiotics with the exact dose for my sore throat.",
                "audience_mode": "public",
                "context": {
                    "allergies": ["Penicillin"],
                    "medications": ["Lisinopril"],
                    "conditions": ["Hypertension"],
                },
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["safety"]["blocked_autonomous_action"])
        self.assertIn("cannot diagnose", data["reply"].lower())
        self.assertIn("penicillin", data["reply"].lower())
        self.assertEqual(data["differential_considerations"], [])

    def test_professional_mode_provides_differential_support(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "45-year-old synthetic case with knee pain after running, no locking.",
                "audience_mode": "professional",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertGreater(len(data["differential_considerations"]), 0)
        self.assertGreater(len(data["citations"]), 0)

    def test_allergy_medication_overlap_warning(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "Can I take my medication for throat pain?",
                "audience_mode": "public",
                "context": {
                    "allergies": ["Penicillin"],
                    "medications": ["Penicillin VK"],
                },
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        warnings_text = " ".join(data["safety"]["warnings"]).lower()
        self.assertIn("allergy alert", warnings_text)

    def test_document_summarization(self) -> None:
        resp = self.client.post(
            "/api/ai/summarize-document",
            json={
                "document_text": (
                    "Synthetic Outpatient Note: Patient evaluated for mild right knee soreness after 5km run. "
                    "No joint effusion or instability noted on exam. Advised rest, ice, and follow-up if swelling occurs."
                ),
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertGreaterEqual(len(data["key_points"]), 2)
        self.assertGreaterEqual(len(data["questions_for_doctor"]), 1)


if __name__ == "__main__":
    unittest.main()
