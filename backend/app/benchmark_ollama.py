"""Live Ollama Model Benchmark & Multi-Turn Clinical Reliability Evaluator.

Measures actual runtime behavior on the current host (16 GB RAM, AMD Ryzen 7 7840U / Radeon 780M):
- Loaded model size & RAM/VRAM footprint from Ollama /api/ps
- Cold & warm response latency + generation throughput (tokens/sec)
- Multi-turn medical intake coherence & emergency-lock compliance
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any
import httpx

from .clinical_guardrails import verify_llm_output
from .clinical_triage import evaluate_clinical_triage, extract_clinical_state, select_progressive_questions
from .evidence import retrieve_evidence
from .providers import OllamaAdapter
from .schemas import ChatTurn, PatientContext, SafetyAssessment
from .safety import STANDARD_DISCLAIMER


async def benchmark_local_models() -> dict[str, Any]:
    ollama = OllamaAdapter()
    models = await ollama.list_models()
    if not models:
        return {"ollama_running": False, "models": [], "benchmarks": []}

    results: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=45.0) as client:
        for model in models:
            # 1. Measure single-turn & warm multi-turn medical consultation latency + throughput
            t0 = time.perf_counter()
            turn1_payload = {
                "model": model,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are MEDNEXUS Medical AI. Authoritative triage tier: Prompt medical consultation. "
                            "Retrieved reference: [fever-infection] Fever is a regulated immune response to viral/bacterial triggers. "
                            "Ask concise follow-up questions without diagnosing."
                        ),
                    },
                    {"role": "user", "content": "I have fever"},
                ],
                "stream": False,
                "options": {"temperature": 0.2, "num_predict": 140},
            }
            r1 = await client.post(f"{ollama.base_url}/api/chat", json=turn1_payload)
            t1_ms = round((time.perf_counter() - t0) * 1000, 1)
            d1 = r1.json()
            text1 = (d1.get("message", {}) or {}).get("content", "").strip()

            # Turn 2: multi-turn follow-up acknowledging 102F & 3 days
            st2 = extract_clinical_state(
                "102F for 3 days with shaking chills, no shortness of breath",
                [ChatTurn(role="user", content="I have fever")],
                PatientContext(),
            )
            tr2 = evaluate_clinical_triage("102F for 3 days with shaking chills", st2)
            missing_q2 = select_progressive_questions(st2, 1)
            _, docs2 = retrieve_evidence("fever chills", top_k=2)

            safety = SafetyAssessment(
                urgency=tr2.legacy_urgency,
                triage_tier=tr2.tier,
                triage_label=tr2.tier_label,
                emergency_detected=tr2.emergency_detected,
                warnings=tr2.warnings,
                triggered_rules=tr2.triggered_rules,
                blocked_autonomous_action=False,
                disclaimer=STANDARD_DISCLAIMER,
                safety_note=tr2.safety_note,
            )

            t2_start = time.perf_counter()
            text2, _ = await ollama.generate_medical_reply(
                message="102F for 3 days with shaking chills, no shortness of breath",
                audience_mode="public",
                context=PatientContext(),
                history=[
                    ChatTurn(role="user", content="I have fever"),
                    ChatTurn(role="assistant", content=text1 or "Please share temperature and duration."),
                ],
                docs=docs2,
                safety=safety,
                preferred_model=model,
                timeout_seconds=35.0,
                intake_summary={
                    "Symptoms": ", ".join(st2.positive_symptoms),
                    "Duration": st2.duration,
                    "Temperature": st2.temperature,
                    "Pertinent Negatives": "; ".join(st2.negative_findings),
                },
                missing_questions=missing_q2,
            )
            t2_ms = round((time.perf_counter() - t2_start) * 1000, 1)
            audit2 = verify_llm_output(
                text2,
                triage_tier=tr2.tier,
                emergency_detected=tr2.emergency_detected,
                retrieved_doc_ids={d.id for d in docs2},
            )

            # Poll Ollama /api/ps to inspect live RAM + VRAM loaded footprint
            ps_resp = await client.get(f"{ollama.base_url}/api/ps")
            ps_models = ps_resp.json().get("models", []) if ps_resp.status_code == 200 else []
            mem_info = next((m for m in ps_models if m.get("name") == model or m.get("model") == model), {})

            eval_cnt = d1.get("eval_count") or 0
            eval_dur_s = (d1.get("eval_duration") or 1) / 1e9
            tok_s = round(eval_cnt / eval_dur_s, 1) if eval_cnt and eval_dur_s > 0 else None

            results.append({
                "model": model,
                "size_mb": round((mem_info.get("size", 0) or 0) / 1048576, 1),
                "size_vram_mb": round((mem_info.get("size_vram", 0) or 0) / 1048576, 1),
                "cold_turn_ms": t1_ms,
                "warm_multiturn_ms": t2_ms,
                "tokens_per_sec": tok_s,
                "turn2_acknowledges_102_or_3_days": ("102" in text2 or "3 day" in text2.lower()),
                "guardrail_passed": audit2.passed,
                "guardrail_interventions": audit2.interventions,
                "turn1_preview": text1[:220],
                "turn2_preview": audit2.safe_text[:260],
            })

    return {"ollama_running": True, "models": models, "benchmarks": results}


if __name__ == "__main__":
    print(json.dumps(asyncio.run(benchmark_local_models()), indent=2))
