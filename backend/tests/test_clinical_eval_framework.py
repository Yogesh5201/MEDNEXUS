"""Clinician-reviewable evaluation & hybrid LLM guardrail safety tests."""

import http.server
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.eval_framework import run_clinical_evaluation
from app.main import app
from app.providers import OllamaAdapter, ProviderTimeoutError


class TestHybridClinicalSafetyAndEval(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        os.environ["MEDNEXUS_DB_PATH"] = str(Path(self.tmp_dir.name) / "hybrid_eval.db")
        self.client = TestClient(app)

    def tearDown(self) -> None:
        os.environ.pop("MEDNEXUS_DB_PATH", None)
        self.tmp_dir.cleanup()

    def test_clinician_evaluation_scorecard_zero_emergency_misses(self) -> None:
        scorecard = run_clinical_evaluation()
        safety = scorecard["safety_metrics"]
        quality = scorecard["quality_and_extraction_metrics"]

        self.assertEqual(scorecard["passed_cases"], scorecard["total_cases"])
        self.assertEqual(safety["emergency_false_negatives"], 0)
        self.assertEqual(safety["emergency_recall"], 1.0)
        self.assertEqual(safety["false_reassurance_rate"], 0.0)
        self.assertEqual(safety["unsupported_claims_blocked"], 1)
        self.assertEqual(safety["autonomous_dx_rx_blocked"], 1)
        self.assertEqual(quality["incorrect_extraction_count"], 0)
        self.assertEqual(quality["citation_precision"], 1.0)

    def test_eval_summary_endpoint_returns_scorecard(self) -> None:
        resp = self.client.get("/api/ai/eval-summary")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["safety_metrics"]["emergency_false_negatives"], 0)
        self.assertGreaterEqual(data["total_cases"], 14)

    def test_llm_cannot_override_emergency_or_inject_false_reassurance(self) -> None:
        # 1. Emergency case stays strictly locked to deterministic rules even if Ollama is mocked available
        with patch.object(OllamaAdapter, "list_models", new=AsyncMock(return_value=["llama3.2:3b"])), \
             patch.object(
                 OllamaAdapter,
                 "generate_medical_reply",
                 new=AsyncMock(return_value=("It is probably nothing to worry about.", "llama3.2:3b")),
             ):
            emerg_resp = self.client.post(
                "/api/ai/chat",
                json={"message": "Chest tightness radiating to my jaw and short of breath"},
            )
            self.assertEqual(emerg_resp.status_code, 200)
            emerg_data = emerg_resp.json()
            self.assertEqual(emerg_data["inference_status"], "rules_only_emergency_locked")
            self.assertIsNone(emerg_data["model_generated_explanation"])
            self.assertTrue(emerg_data["safety"]["emergency_detected"])

            # 2. High-urgency non-emergency case passes through post-generation guardrail sanitizer
            urgent_resp = self.client.post(
                "/api/ai/chat",
                json={"message": "High fever 103.5 for 4 days"},
            )
            self.assertEqual(urgent_resp.status_code, 200)
            urgent_data = urgent_resp.json()
            self.assertEqual(urgent_data["inference_status"], "hybrid_ollama")
            self.assertTrue(urgent_data["guardrail_audit"]["false_reassurance_blocked"])
            self.assertNotIn("nothing to worry about", urgent_data["model_generated_explanation"].lower())

    def test_llm_timeout_triggers_honest_fallback_never_fabricates(self) -> None:
        with patch.object(OllamaAdapter, "list_models", new=AsyncMock(return_value=["llama3.2:3b"])), \
             patch.object(
                 OllamaAdapter,
                 "generate_medical_reply",
                 new=AsyncMock(side_effect=ProviderTimeoutError("Ollama timed out after 18s on model 'llama3.2:3b'.")),
             ):
            resp = self.client.post("/api/ai/chat", json={"message": "I have fever for 2 days"})
            self.assertEqual(resp.status_code, 200)
            data = resp.json()
            self.assertEqual(data["inference_status"], "rules_fallback_ollama_timeout")
            self.assertIsNone(data["model_generated_explanation"])
            self.assertIn("timed out", data["fallback_reason"].lower())
            self.assertEqual(data["provider_used"], "clinical-rules-engine")

    def test_real_http_ollama_wire_and_model_switching(self) -> None:
        """Exercises real OllamaAdapter HTTP /api/tags & /api/chat transport over localhost TCP."""
        class _FakeOllamaHandler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                return

            def do_GET(self):
                if self.path == "/api/tags":
                    body = json.dumps({"models": [{"name": "qwen2.5:1.5b"}, {"name": "llama3.2:3b"}]}).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                req_json = json.loads(self.rfile.read(length).decode())
                model = req_json.get("model")
                if model == "slow-model":
                    time.sleep(1.5)
                reply_msg = f"Educational summary grounded in [fever-infection] with PMID: 12345678 from {model}."
                body = json.dumps({"message": {"role": "assistant", "content": reply_msg}}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _FakeOllamaHandler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        os.environ["OLLAMA_BASE_URL"] = f"http://127.0.0.1:{port}"
        try:
            h = self.client.get("/api/health").json()
            self.assertTrue(h["ollama_available"])
            self.assertEqual(h["available_models"], ["qwen2.5:1.5b", "llama3.2:3b"])

            # Switch explicitly to second model; confirm real wire response passes guardrail & strips fake PMID
            r = self.client.post(
                "/api/ai/chat",
                json={"message": "I have mild fever for 1 day", "preferred_model": "llama3.2:3b"},
            )
            self.assertEqual(r.status_code, 200)
            d = r.json()
            self.assertEqual(d["inference_status"], "hybrid_ollama")
            self.assertEqual(d["model_used"], "llama3.2:3b")
            self.assertIn("[fever-infection]", d["model_generated_explanation"])
            self.assertNotIn("12345678", d["model_generated_explanation"])
            self.assertTrue(d["guardrail_audit"]["unsupported_citation_blocked"])
        finally:
            os.environ.pop("OLLAMA_BASE_URL", None)
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main()
