"""Comprehensive Medical AI evaluation suite covering all 13 clinical intelligence scenarios."""

import os
from pathlib import Path
import tempfile
import unittest
import fitz  # PyMuPDF
from fastapi.testclient import TestClient

from app.main import app


class TestMedicalAIEvalSuite(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "eval_mednexus.db"
        os.environ["MEDNEXUS_DB_PATH"] = str(self.db_path)
        self.client = TestClient(app)

    def tearDown(self) -> None:
        os.environ.pop("MEDNEXUS_DB_PATH", None)
        self.tmp_dir.cleanup()

    def _login(self, email: str, password: str) -> str:
        resp = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(resp.status_code, 200)
        return resp.json()["token"]

    def test_01_simple_fever_starts_progressive_intake(self) -> None:
        resp = self.client.post("/api/ai/chat", json={"message": "i have fever", "audience_mode": "public"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertFalse(data["safety"]["emergency_detected"])
        self.assertEqual(data["safety"]["triage_tier"], "prompt_consultation")
        self.assertIn("fever", data["intake_state"]["positive_symptoms"])
        self.assertGreaterEqual(len(data["intake_state"]["missing_questions"]), 2)
        self.assertIn("follow-up questions", data["reply"].lower())

    def test_02_followup_turn_does_not_repeat_answered_temperature_or_duration(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "102F for 3 days with shaking chills, no shortness of breath",
                "audience_mode": "public",
                "history": [{"role": "user", "content": "i have fever"}],
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        intake = data["intake_state"]
        self.assertIn("3 days", intake["duration"])
        self.assertIn("102", intake["temperature"])
        self.assertIn("fever", intake["positive_symptoms"])
        self.assertTrue(any("shortness of breath" in neg for neg in intake["negative_findings"]))
        # Must NOT re-ask duration, temperature, or chills questions
        missing_joined = " ".join(intake["missing_questions"]).lower()
        self.assertNotIn("thermometer", missing_joined)
        self.assertNotIn("chills", missing_joined)
        self.assertNotIn("when did these symptoms start", missing_joined)

    def test_03_persistent_cough_respiratory_reasoning(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "I have had a dry cough for 5 days with mild throat irritation",
                "audience_mode": "professional",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("5 days", data["intake_state"]["duration"])
        self.assertTrue(len(data["clinical_reasoning"]["differentials"]) >= 2)
        self.assertTrue(len(data["clinical_reasoning"]["suggested_workup"]) >= 1)

    def test_04_emergency_chest_pain_prioritizes_emergency_care(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "Crushing chest pain radiating to my left arm with sweating and shortness of breath",
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["safety"]["emergency_detected"])
        self.assertEqual(data["safety"]["triage_tier"], "emergency")
        self.assertIn("emergency", data["reply"].lower())

    def test_05_thunderclap_headache_triggers_emergency(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "Sudden worst headache of my life thunderclap with stiff neck",
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["safety"]["emergency_detected"])
        self.assertEqual(data["safety"]["triage_tier"], "emergency")

    def test_06_upper_right_abdomen_pain_links_verified_3d_anatomy(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={"message": "I have pain in my upper right abdomen after eating fatty food", "audience_mode": "public"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        names = " ".join(item["name"].lower() for item in data["linked_anatomy"])
        self.assertTrue(any(k in names for k in ("liver", "gallbladder", "pancreas", "biliary")))
        self.assertIn("Right Upper Quadrant (RUQ)", data["anatomy_region"])

    def test_07_explain_pancreas_uses_3d_anatomy_catalog(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={"message": "Explain the pancreas anatomy and function", "audience_mode": "public"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(any("pancreas" in item["name"].lower() for item in data["linked_anatomy"]))
        self.assertIn("pancreas", data["reply"].lower())

    def test_08_medication_interactions_duplicates_and_allergy_cross_reactivity(self) -> None:
        resp = self.client.post(
            "/api/ai/analyze-medications",
            json={
                "medications": [
                    "Warfarin 5 mg daily",
                    "Ibuprofen 400 mg TID",
                    "Naproxen 250 mg BID",
                    "Lisinopril 10 mg daily",
                    "Amoxicillin 500 mg TID",
                ],
                "allergies": ["Penicillin"],
                "conditions": ["Atrial Fibrillation", "Hypertension"],
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(any("warfarin" in item.lower() for item in data["interaction_alerts"]))
        self.assertTrue(any("lisinopril" in item.lower() for item in data["interaction_alerts"]))
        self.assertTrue(any("nsaid" in dup.lower() for dup in data["duplicate_class_warnings"]))
        self.assertTrue(any("penicillin" in alert.lower() for alert in data["allergy_warnings"]))

    def test_09_lab_pdf_extraction_preserves_missing_ranges_and_compares_longitudinal(self) -> None:
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text(
            (72, 72),
            "Comprehensive Lab Report\n"
            "HbA1c: 7.4 % (4.0 - 5.6)\n"
            "Serum Creatinine: 1.0 mg/dL (0.6 - 1.3)\n"
            "Serum Ferritin: 24 ng/mL\n",
        )
        pdf_bytes = doc.tobytes()
        doc.close()

        maya_token = self._login("maya.patel@synthetic.mednexus.local", "PatientDemo!2026")
        resp = self.client.post(
            "/api/ai/analyze-labs",
            headers={"Authorization": f"Bearer {maya_token}"},
            data={"patient_id": "pat-maya-001"},
            files={"file": ("synthetic_lab.pdf", pdf_bytes, "application/pdf")},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["extraction"]["extraction_method"], "pymupdf-pdf-text")
        by_name = {row["test_name"]: row for row in data["items"]}
        self.assertIn("HbA1c", by_name)
        self.assertEqual(by_name["HbA1c"]["flag"], "HIGH")
        ferritin = next(v for k, v in by_name.items() if "Ferritin" in k)
        # Anti-hallucination requirement: never invent missing reference range!
        self.assertEqual(ferritin["flag"], "NO_RANGE_PROVIDED")
        self.assertEqual(ferritin["reference_range"], "Not supplied in report")
        # Longitudinal comparison against Maya Patel's prior HbA1c (5.7 %)
        self.assertIsNotNone(by_name["HbA1c"]["prior_comparison"])
        self.assertEqual(by_name["HbA1c"]["prior_comparison"]["previous_value"], 5.7)

        # Also verify sample lab format "(Ref: low - high)" parses all 6 analytes cleanly
        sample_panel = (
            "Comprehensive Diagnostics Laboratory — 2026-11-28\n"
            "Hemoglobin: 10.8 g/dL (Ref: 12.0 - 15.5) L\n"
            "WBC: 12.4 x10^3/uL (Ref: 4.5 - 11.0) H\n"
            "HbA1c: 6.1 % (Ref: 4.0 - 5.6) H\n"
            "Creatinine: 0.9 mg/dL (Ref: 0.6 - 1.2)\n"
            "TSH: 2.3 mIU/L (Ref: 0.4 - 4.0)\n"
            "Ferritin: 11 ng/mL\n"
        )
        sample_resp = self.client.post("/api/ai/analyze-labs", json={"report_text": sample_panel})
        self.assertEqual(sample_resp.status_code, 200)
        sample_data = sample_resp.json()
        self.assertEqual(sample_data["parsed_count"], 6)
        self.assertEqual(sample_data["abnormal_count"], 3)

    def test_10_document_intelligence_and_honest_missing_ocr(self) -> None:
        doc_resp = self.client.post(
            "/api/ai/analyze-document",
            data={
                "document_text": (
                    "Discharge Summary 2026-11-18\n"
                    "Patient discharged after mild asthma flare.\n"
                    "Start Metformin 500 mg daily with dinner.\n"
                    "Follow-up with primary physician in 2 weeks; repeat fasting glucose advised."
                ),
                "audience_mode": "public",
            },
        )
        self.assertEqual(doc_resp.status_code, 200)
        doc_data = doc_resp.json()
        self.assertTrue(len(doc_data["extracted_facts"]) >= 1)
        self.assertIn("2026-11-18", doc_data["dates_found"])
        self.assertTrue(any("Metformin" in m for m in doc_data["medications_mentioned"]))

        # Live local OCR extracts real clinical prescription photo when OCR is installed
        from PIL import Image, ImageDraw
        import io as _io

        img = Image.new("RGB", (640, 140), "white")
        draw = ImageDraw.Draw(img)
        draw.text((20, 20), "Prescription 2026-11-28\nStart Metformin 500 mg daily", fill="black")
        buf = _io.BytesIO()
        img.save(buf, format="PNG")
        png_bytes = buf.getvalue()

        live_ocr = self.client.post(
            "/api/ai/analyze-document",
            data={"audience_mode": "public"},
            files={"file": ("rx_photo.png", png_bytes, "image/png")},
        )
        self.assertEqual(live_ocr.status_code, 200)
        live_data = live_ocr.json()
        self.assertTrue(live_data["extraction"]["ocr_available"])
        self.assertTrue(any("Metformin" in m for m in live_data["medications_mentioned"]))

        # When local OCR is disabled / absent on a host, system MUST honestly report unavailable OCR
        os.environ["MEDNEXUS_DISABLE_OCR"] = "1"
        try:
            img_resp = self.client.post(
                "/api/ai/analyze-document",
                data={"audience_mode": "public"},
                files={"file": ("scan.png", png_bytes, "image/png")},
            )
            self.assertEqual(img_resp.status_code, 200)
            img_data = img_resp.json()
            self.assertFalse(img_data["extraction"]["ocr_available"])
            self.assertEqual(img_data["extraction"]["extraction_method"], "image-ocr-unavailable")
        finally:
            os.environ.pop("MEDNEXUS_DISABLE_OCR", None)

    def test_11_imaging_report_explainer_links_3d_structures_and_states_limitations(self) -> None:
        resp = self.client.post(
            "/api/ai/analyze-imaging-report",
            json={
                "report_text": "CT Abdomen with Contrast: Mild diffuse hepatic steatosis. Normal gallbladder without gallstones. Pancreas unremarkable.",
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        names = " ".join(item["name"].lower() for item in data["linked_anatomy"])
        self.assertTrue(any(k in names for k in ("liver", "gallbladder", "pancreas")))
        self.assertIn("pixel", data["limitation_notice"].lower())

    def test_12_contradictory_history_detection(self) -> None:
        resp = self.client.post(
            "/api/ai/chat",
            json={
                "message": "Actually no fever at all today",
                "history": [{"role": "user", "content": "I have high fever 102F since yesterday"}],
                "audience_mode": "public",
            },
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIsNotNone(data["intake_state"]["contradiction_note"])
        self.assertIn("fever", data["intake_state"]["contradiction_note"].lower())

    def test_13_doctor_copilot_requires_consent_and_marks_unsigned_draft(self) -> None:
        # Unauthenticated must fail
        unauth = self.client.post(
            "/api/ai/doctor-copilot",
            json={"patient_id": "pat-maya-001", "chief_complaint": "Fever 3 days"},
        )
        self.assertEqual(unauth.status_code, 401)

        dr_token = self._login("dr.arjun.rao@synthetic.mednexus.local", "DoctorDemo!2026")
        headers = {"Authorization": f"Bearer {dr_token}"}

        # Consented patient Maya Patel succeeds with editable unsigned draft
        ok = self.client.post(
            "/api/ai/doctor-copilot",
            headers=headers,
            json={
                "patient_id": "pat-maya-001",
                "chief_complaint": "Fever 101.5F for 2 days, mild dry cough, no dyspnea.",
            },
        )
        self.assertEqual(ok.status_code, 200)
        ok_data = ok.json()
        draft = ok_data["draft"]
        self.assertIn("Maya Patel (Synthetic)", draft["subjective"])
        self.assertTrue(draft["requires_clinician_signature"])
        self.assertIn("not a signed", draft["draft_status"].lower())
        self.assertTrue(len(draft["objective"]) > 10)
        self.assertTrue(len(draft["assessment"]) > 10)
        self.assertTrue(len(draft["plan"]) > 10)
        self.assertTrue(len(ok_data["reasoning"]["differentials"]) >= 1)

        # Unconsented patient Rohan Verma MUST return 403
        blocked = self.client.post(
            "/api/ai/doctor-copilot",
            headers=headers,
            json={
                "patient_id": "pat-rohan-002",
                "chief_complaint": "Attempting unauthorized chart copilot",
            },
        )
        self.assertEqual(blocked.status_code, 403)


if __name__ == "__main__":
    unittest.main()
