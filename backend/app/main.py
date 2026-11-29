"""FastAPI entrypoint for MEDNEXUS Clinical Intelligence Platform."""

from __future__ import annotations

import shutil
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .anatomy_audit import run_anatomy_catalog_audit
from .anatomy_rag import find_anatomy_structures
from .auth import get_current_user
from .clinical_guardrails import verify_llm_output
from .clinical_parsers import (
    analyze_medications,
    detect_local_ocr_engine,
    explain_imaging_report,
    extract_text_from_upload,
    parse_lab_report,
    parse_medical_document,
)
from .clinical_reasoning import build_clinical_reasoning, build_doctor_copilot_draft
from .eval_framework import run_clinical_evaluation
from .clinical_triage import (
    evaluate_clinical_triage,
    extract_clinical_state,
    select_progressive_questions,
)
from .db import get_conn, write_audit_log
from .evidence import retrieve_evidence
from .evidence_intelligence import retrieve_traceable_evidence
from .health_routes import _has_active_consent, router as health_router
from .health_schemas import UserPublic
from .imaging_routes import router as imaging_router
from .providers import (
    GroundedLocalAdapter,
    OllamaAdapter,
    ProviderTimeoutError,
    ProviderUnavailableError,
    describe_providers,
    select_active_adapter,
)
from .research_routes import router as research_router
from .safety import STANDARD_DISCLAIMER, evaluate_safety
from .schemas import (
    AnatomyReferenceItem,
    ClinicalReasoningPayload,
    DifferentialItem,
    DoctorCopilotRequest,
    DocumentSummaryRequest,
    DocumentSummaryResponse,
    EvidenceCitation,
    HealthStatusResponse,
    ImagingReportRequest,
    IntakeStateSummary,
    MedicalChatRequest,
    MedicalChatResponse,
    MedicationAnalysisRequest,
    SafetyAssessment,
)

app = FastAPI(
    title="MEDNEXUS Clinical Intelligence Service",
    version="0.2.0",
    description="Local-first, provider-independent clinical triage, anatomy-aware AI, lab/document intelligence, and consented health platform API.",
)

app.include_router(health_router)
app.include_router(imaging_router)
app.include_router(research_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3050",
        "http://127.0.0.1:3050",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _fetch_consented_records_for_user(
    actor: UserPublic | None,
    target_patient_id: str | None,
) -> list[dict]:
    """Loads longitudinal patient records ONLY if caller is authenticated & authorized."""
    if not actor:
        return []
    pid = target_patient_id or (actor.id if actor.role == "patient" else None)
    if not pid:
        return []
    with get_conn() as conn:
        if actor.role == "patient" and actor.id != pid:
            return []
        if actor.role == "doctor" and not _has_active_consent(conn, pid, actor.id):
            return []
        rows = conn.execute(
            """
            SELECT * FROM health_records
            WHERE patient_id = ?
            ORDER BY recorded_date DESC, created_at DESC
            """,
            (pid,),
        ).fetchall()
        return [dict(r) for r in rows]


def _try_resolve_optional_user(request: Request) -> UserPublic | None:
    auth_hdr = request.headers.get("authorization", "")
    if not auth_hdr.lower().startswith("bearer "):
        return None
    try:
        return get_current_user(authorization=auth_hdr)
    except Exception:
        return None


@app.get("/api/health", response_model=HealthStatusResponse)
async def health_check() -> HealthStatusResponse:
    ollama = OllamaAdapter()
    providers_meta = await describe_providers()
    ollama_meta = next((p for p in providers_meta if p["name"] == "ollama-local"), {})
    ext_meta = next((p for p in providers_meta if p["name"] == "external-compatible"), {})

    ollama_available = bool(ollama_meta.get("available"))
    if ollama_available:
        models = list(ollama_meta.get("models") or [])
        active_name = "ollama-local"
    elif ext_meta.get("available"):
        models = list(ext_meta.get("models") or [])
        active_name = "external-compatible"
    else:
        models = []
        active_name = "clinical-rules-engine"

    ocr_engine = detect_local_ocr_engine()
    return HealthStatusResponse(
        status="ok",
        ollama_available=ollama_available,
        ollama_url=ollama.base_url,
        available_models=models,
        active_adapter=active_name,
        default_timeout_seconds=ollama.default_timeout,
        pdf_extraction_available=True,
        ocr_available=bool(ocr_engine),
        ocr_engine=ocr_engine,
        provider_registry=providers_meta,
    )


@app.post("/api/ai/chat", response_model=MedicalChatResponse)
async def medical_chat(req: MedicalChatRequest, request: Request) -> MedicalChatResponse:
    # 1. Merge consented EHR context if authenticated caller authorized it
    actor = _try_resolve_optional_user(request)
    consented_records = _fetch_consented_records_for_user(actor, req.patient_id)
    merged_ctx = req.context.model_copy(deep=True)
    for rec in consented_records:
        if rec["category"] == "allergy" and rec["title"] not in merged_ctx.allergies:
            merged_ctx.allergies.append(rec["title"])
        elif rec["category"] == "medication" and rec["title"] not in merged_ctx.medications:
            merged_ctx.medications.append(rec["title"])
        elif rec["category"] == "condition" and rec["title"] not in merged_ctx.conditions:
            merged_ctx.conditions.append(rec["title"])

    # 2. Extract progressive non-redundant clinical state + rules-based 4-tier triage
    state = extract_clinical_state(req.message, req.history, merged_ctx)
    triage = evaluate_clinical_triage(req.message, state)
    assistant_turns = sum(1 for t in req.history if t.role == "assistant")
    missing_questions = select_progressive_questions(state, assistant_turns)

    # 3. Retrieve grounded local clinical evidence + real catalog.json anatomy links
    context_terms = [
        *merged_ctx.medications,
        *merged_ctx.allergies,
        *merged_ctx.conditions,
        *merged_ctx.pain_observations,
    ]
    history_text = " ".join(t.content for t in req.history[-4:])
    base_citations, docs, evidence_provenance = await retrieve_traceable_evidence(
        req.message,
        context_terms=context_terms,
        history_text=history_text,
        top_k=3,
        include_live_pubmed=req.use_live_evidence,
    )
    citations = [
        c.model_copy(
            update={"evidence_type": c.evidence_type or "Established Medical Knowledge"}
        )
        for c in base_citations
    ]

    region_label, raw_anatomy = find_anatomy_structures(
        f"{req.message} {' '.join(state.positive_symptoms)}",
        max_results=5,
    )
    linked_anatomy = [
        AnatomyReferenceItem(
            part_id=a.part_id,
            name=a.name,
            system=a.system,
            group=a.group,
            description=a.description,
        )
        for a in raw_anatomy
    ]

    # 4. Authoritative Clinical Rules First + Optional Grounded Local LLM Explanation
    legacy_safety = SafetyAssessment(
        urgency=triage.legacy_urgency,
        triage_tier=triage.tier,
        triage_label=triage.tier_label,
        emergency_detected=triage.emergency_detected,
        warnings=triage.warnings,
        triggered_rules=triage.triggered_rules,
        blocked_autonomous_action=triage.blocked_autonomous_action,
        disclaimer=STANDARD_DISCLAIMER,
        safety_note=triage.safety_note,
    )

    rules_reply, rules_model, rules_provider = _compose_progressive_clinical_reply(
        req=req,
        state=state,
        triage=triage,
        missing_questions=missing_questions,
        docs=docs,
        region_label=region_label,
        linked_anatomy=linked_anatomy,
    )

    deterministic_rules_summary = {
        "triage_tier": triage.tier,
        "triage_label": triage.tier_label,
        "emergency_detected": triage.emergency_detected,
        "triggered_rules": triage.triggered_rules,
        "blocked_autonomous_action": triage.blocked_autonomous_action,
        "anatomy_region": region_label,
        "answered_slots": {
            "symptoms": state.positive_symptoms,
            "duration": state.duration,
            "temperature": state.temperature,
            "severity": state.severity,
        },
    }

    reply_text = rules_reply
    model_used = rules_model
    provider_used = rules_provider
    model_generated_explanation: str | None = None
    inference_status = "rules_fallback_ollama_offline"
    fallback_reason: str | None = None
    guardrail_audit: dict = {
        "passed": True,
        "interventions": [],
        "false_reassurance_blocked": False,
        "autonomous_claim_blocked": False,
        "unsupported_citation_blocked": False,
        "emergency_locked": triage.emergency_detected,
    }

    adapter, _, ollama_available = await select_active_adapter(req.preferred_provider)
    if triage.emergency_detected:
        inference_status = "rules_only_emergency_locked"
        fallback_reason = "Emergency red flag locked to deterministic clinical safety protocol; generative override blocked."
    elif not req.use_llm or req.preferred_provider == "clinical-rules-engine":
        inference_status = "rules_only_requested"
        fallback_reason = "Deterministic clinical rules mode selected."
    elif adapter.name in ("ollama-local", "external-compatible") and (ollama_available or adapter.name == "external-compatible"):
        try:
            raw_llm_text, llm_model = await adapter.generate_medical_reply(
                message=req.message,
                audience_mode=req.audience_mode,
                context=merged_ctx,
                history=req.history,
                docs=docs,
                safety=legacy_safety,
                preferred_model=req.preferred_model,
                timeout_seconds=req.timeout_seconds,
                intake_summary={
                    "Symptoms": ", ".join(state.positive_symptoms),
                    "Duration": state.duration,
                    "Temperature": state.temperature,
                    "Severity": state.severity,
                    "Pertinent Negatives": "; ".join(state.negative_findings),
                },
                missing_questions=missing_questions,
            )
            audit = verify_llm_output(
                raw_llm_text,
                triage_tier=triage.tier,
                emergency_detected=triage.emergency_detected,
                retrieved_doc_ids={c.id for c in citations},
            )
            model_generated_explanation = audit.safe_text
            guardrail_audit = audit.to_dict()
            model_used = llm_model
            provider_used = adapter.name
            inference_status = "hybrid_ollama" if adapter.name == "ollama-local" else f"hybrid_{adapter.name}"
        except ProviderTimeoutError as exc:
            inference_status = "rules_fallback_ollama_timeout"
            fallback_reason = str(exc)
        except ProviderUnavailableError as exc:
            inference_status = "rules_fallback_ollama_offline"
            fallback_reason = str(exc)
        except Exception as exc:
            inference_status = "rules_fallback_ollama_error"
            fallback_reason = f"Local generative provider failed safely ({exc}); deterministic clinical rules active."
    else:
        inference_status = "rules_fallback_ollama_offline"
        fallback_reason = "Ollama local runtime is not running or has no pulled models; deterministic clinical rules active."

    # 5. Structured Clinical Reasoning payload
    reasoning_dict = build_clinical_reasoning(
        state=state,
        triage=triage,
        docs=docs,
        missing_questions=missing_questions,
        anatomy_matches=raw_anatomy,
        region_label=region_label,
    )
    clinical_reasoning = ClinicalReasoningPayload(
        clinical_summary=reasoning_dict["clinical_summary"],
        positive_findings=reasoning_dict["positive_findings"],
        negative_findings=reasoning_dict["negative_findings"],
        missing_information=reasoning_dict["missing_information"],
        differentials=[DifferentialItem(**d) for d in reasoning_dict["differentials"]]
        if req.audience_mode == "professional"
        else [],
        suggested_workup=reasoning_dict["suggested_workup"]
        if req.audience_mode == "professional"
        else [],
        uncertainty_limitations=reasoning_dict["uncertainty_limitations"],
    )

    differentials_list = (
        [d["condition"] for d in reasoning_dict["differentials"]]
        if req.audience_mode == "professional"
        else []
    )

    questions: list[str] = []
    for doc in docs:
        for q in doc.questions_for_doctor:
            if q not in questions:
                questions.append(q)
    if not questions:
        questions = [
            "What could explain these symptoms given my health history?",
            "What warning signs mean I should seek urgent in-person care?",
        ]

    if citations:
        confidence = "educational-high" if citations[0].relevance_score >= 0.5 else "moderate"
        uncertainty_note = reasoning_dict["uncertainty_limitations"]
    else:
        confidence = "limited"
        uncertainty_note = (
            "Limited direct matches in the local medical reference corpus. "
            "Do not treat absence of red flags as clinical clearance; consult a qualified clinician."
        )

    return MedicalChatResponse(
        reply=reply_text,
        uncertainty_note=uncertainty_note,
        confidence_level=confidence,
        citations=citations,
        safety=legacy_safety,
        differential_considerations=differentials_list[:6],
        questions_for_doctor=questions[:4],
        intake_state=IntakeStateSummary(
            positive_symptoms=state.positive_symptoms,
            negative_findings=state.negative_findings,
            duration=state.duration,
            onset=state.onset,
            temperature=state.temperature,
            severity=state.severity,
            progression=state.progression,
            missing_questions=missing_questions,
            contradiction_note=state.has_contradiction,
        ),
        anatomy_region=region_label,
        linked_anatomy=linked_anatomy,
        clinical_reasoning=clinical_reasoning,
        provider_used=provider_used,
        model_used=model_used,
        inference_status=inference_status,
        fallback_reason=fallback_reason,
        model_generated_explanation=model_generated_explanation,
        evidence_provenance=evidence_provenance,
        deterministic_rules_summary=deterministic_rules_summary,
        guardrail_audit=guardrail_audit,
    )


def _compose_progressive_clinical_reply(
    *,
    req: MedicalChatRequest,
    state,
    triage,
    missing_questions: list[str],
    docs,
    region_label: str | None,
    linked_anatomy: list[AnatomyReferenceItem],
) -> tuple[str, str, str]:
    """
    Deterministic, progressive, non-repetitive clinical rules consultation response
    when Ollama generative LLM is not running locally.
    """
    sections: list[str] = []

    if triage.emergency_detected:
        sections.append(
            "**1. Immediate Emergency Action Required**\n"
            + "\n".join(f"• {w}" for w in triage.warnings)
            + "\nPlease call emergency services or go to the nearest emergency department immediately—do not delay for further chat."
        )
        return "\n\n".join(sections), "mednexus-clinical-rules-v3", "clinical-rules-engine"

    if triage.blocked_autonomous_action:
        sections.append(
            "I cannot diagnose a condition, prescribe medicines, or instruct you to stop a prescription. "
            "Here is safe, structured guidance to review with a clinician:"
        )

    # Anatomy-specific function explanation vs clinical symptom triage
    is_anatomy_question = bool(
        linked_anatomy
        and not state.positive_symptoms
        and any(w in req.message.lower() for w in ("explain", "function", "what is", "where is", "anatomy"))
    )

    if is_anatomy_question:
        top = linked_anatomy[0]
        extra_names = ", ".join(a.name for a in linked_anatomy[1:4])
        sections.append(
            f"**1. Anatomical Understanding — {top.name} ({top.system.title()} System)**\n"
            f"{top.description or f'{top.name} belongs to the {top.group} group in the {top.system} system.'}"
        )
        if extra_names:
            sections.append(f"**2. Nearby / Related Structures in MEDNEXUS 3D**\n• {extra_names}")
        sections.append(
            "**3. Interactive 3D Exploration**\n"
            f"You can inspect **{top.name}** directly in the 3D Anatomy Studio using the linked preview card below."
        )
        return "\n\n".join(sections), "mednexus-anatomy-rag-v1", "clinical-rules-engine"

    # 1. Understanding concern + Urgency tier
    lead = docs[0] if docs else None
    concern_text = (
        (lead.public_guidance if req.audience_mode == "public" else lead.professional_notes)
        if lead
        else "Thank you for describing what you are experiencing. Let's gather the key clinical details safely step by step."
    )
    if region_label and linked_anatomy:
        anat_list = ", ".join(a.name for a in linked_anatomy[:3])
        concern_text += (
            f"\n\nIn the **{region_label}**, key underlying structures include **{anat_list}**. "
            "Surface pain location alone cannot confirm which deeper organ is involved without examination and testing."
        )
    sections.append(f"**1. Understanding Your Concern ({triage.tier_label})**\n{concern_text}")

    # 2. Important information gathered (never re-asked!)
    gathered: list[str] = []
    if state.positive_symptoms:
        gathered.append("Symptoms reported: " + ", ".join(s.replace("_", " ") for s in state.positive_symptoms))
    if state.duration:
        gathered.append(f"Duration/onset: {state.duration}" + (f" ({state.onset})" if state.onset else ""))
    if state.temperature:
        gathered.append(f"Temperature: {state.temperature}")
    if state.severity:
        gathered.append(f"Severity: {state.severity}")
    if state.negative_findings:
        gathered.append("Pertinent negatives: " + "; ".join(state.negative_findings))
    if state.medications or state.allergies or state.conditions:
        ctx_bits = []
        if state.conditions:
            ctx_bits.append(f"Conditions ({', '.join(state.conditions)})")
        if state.medications:
            ctx_bits.append(f"Meds ({', '.join(state.medications)})")
        if state.allergies:
            ctx_bits.append(f"Allergies ({', '.join(state.allergies)})")
        gathered.append("Health context: " + ", ".join(ctx_bits))

    if gathered:
        sections.append("**2. Information Gathered So Far**\n" + "\n".join(f"• {g}" for g in gathered))

    # 3. Progressive follow-up questions (ONLY missing slots!)
    if missing_questions:
        sections.append(
            "**3. Follow-Up Questions (Progressive Intake — Answer Only What Is New)**\n"
            + "\n".join(f"{i}. {q}" for i, q in enumerate(missing_questions, 1))
        )

    # 4. Safe next steps / potential explanations
    if lead and lead.differential_considerations and req.audience_mode == "public":
        exps = "; ".join(lead.differential_considerations[:3])
        sections.append(
            f"**4. Potential Educational Explanations (Not a Diagnosis)**\nCommon possibilities clinicians consider range from {exps} — depending on exam and testing."
        )

    if lead and lead.home_care_tips:
        sections.append(
            "**5. Practical Self-Care & Recommended Next Steps**\n"
            + "\n".join(f"• {tip}" for tip in lead.home_care_tips[:3])
        )

    if lead and lead.red_flags:
        sections.append(
            "**6. Warning Signs to Watch For (Seek Urgent Medical Care Immediately If Present)**\n"
            + "\n".join(f"• {rf}" for rf in lead.red_flags[:4])
        )

    return "\n\n".join(sections), "mednexus-clinical-rules-v3", "clinical-rules-engine"


@app.post("/api/ai/summarize-document", response_model=DocumentSummaryResponse)
async def summarize_document(req: DocumentSummaryRequest) -> DocumentSummaryResponse:
    safety = evaluate_safety(req.document_text)
    parsed = parse_medical_document(req.document_text, req.audience_mode)
    key_pts = [f"{f['category']}: {f['fact']}" for f in parsed["extracted_facts"][:6]]
    adapter, _, ollama_available = await select_active_adapter()
    if ollama_available:
        try:
            summary, llm_key_points, questions, model_used = await adapter.summarize_document(
                document_text=req.document_text,
                audience_mode=req.audience_mode,
                safety=safety,
            )
            merged_points = llm_key_points if len(llm_key_points) >= 2 else key_pts
            return DocumentSummaryResponse(
                summary=summary,
                key_points=merged_points,
                questions_for_doctor=questions,
                safety=safety,
                provider_used=adapter.name,
                model_used=model_used,
            )
        except Exception:
            pass

    return DocumentSummaryResponse(
        summary=parsed["interpretation_summary"],
        key_points=key_pts,
        questions_for_doctor=parsed["questions_for_doctor"],
        safety=safety,
        provider_used="clinical-rules-engine",
        model_used="mednexus-doc-extractor-v2",
    )


@app.post("/api/ai/analyze-labs")
async def analyze_labs_endpoint(
    request: Request,
    file: UploadFile | None = File(default=None),
    report_text: str | None = Form(default=None),
    patient_id: str | None = Form(default=None),
):
    """Parses uploaded PDF/text/JSON/scanned lab reports without inventing missing ranges."""
    raw_text = (report_text or "").strip()
    ocr_engine = detect_local_ocr_engine()
    meta: dict = {"extraction_method": "pasted-text", "ocr_available": bool(ocr_engine), "ocr_engine": ocr_engine}

    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type and not raw_text:
        body = await request.json()
        raw_text = str(body.get("report_text", "")).strip()
        patient_id = patient_id or body.get("patient_id")
    elif file is not None:
        raw_bytes = await file.read()
        if len(raw_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Uploaded lab file exceeds 15 MB limit.")
        extracted, meta = extract_text_from_upload(file.filename or "report.txt", raw_bytes)
        raw_text = f"{extracted}\n{raw_text}".strip()

    if not raw_text:
        return {
            "collection_date": None,
            "laboratory": None,
            "parsed_count": 0,
            "abnormal_count": 0,
            "items": [],
            "extraction": meta,
            "disclaimer": meta.get("notice") or "No readable text found in uploaded lab document.",
        }

    actor = _try_resolve_optional_user(request)
    consented_records = _fetch_consented_records_for_user(actor, patient_id)
    parsed = parse_lab_report(raw_text, historical_records=consented_records)
    parsed["extraction"] = meta
    return parsed


@app.post("/api/ai/analyze-document")
async def analyze_document_endpoint(
    request: Request,
    file: UploadFile | None = File(default=None),
    document_text: str | None = Form(default=None),
    audience_mode: str = Form(default="public"),
):
    """Analyzes clinical notes, discharge summaries, prescriptions, preserving verbatim source quotes."""
    raw_text = (document_text or "").strip()
    ocr_engine = detect_local_ocr_engine()
    meta: dict = {"extraction_method": "pasted-text", "ocr_available": bool(ocr_engine), "ocr_engine": ocr_engine}

    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type and not raw_text:
        body = await request.json()
        raw_text = str(body.get("document_text", "")).strip()
        audience_mode = body.get("audience_mode", "public")
    elif file is not None:
        raw_bytes = await file.read()
        if len(raw_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Uploaded document exceeds 15 MB limit.")
        extracted, meta = extract_text_from_upload(file.filename or "note.txt", raw_bytes)
        raw_text = f"{extracted}\n{raw_text}".strip()

    if not raw_text:
        return {
            "interpretation_summary": meta.get("notice") or "No readable text extracted from document.",
            "extracted_facts": [],
            "medications_mentioned": [],
            "dates_found": [],
            "missing_or_unclear": ["Source text unavailable."],
            "questions_for_doctor": [],
            "extraction": meta,
        }

    parsed = parse_medical_document(raw_text, audience_mode)
    parsed["extraction"] = meta
    return parsed


@app.post("/api/ai/analyze-medications")
async def analyze_medications_endpoint(req: MedicationAnalysisRequest):
    return analyze_medications(req.medications, req.allergies, req.conditions)


@app.post("/api/ai/analyze-imaging-report")
async def analyze_imaging_report_endpoint(req: ImagingReportRequest):
    return explain_imaging_report(req.report_text, req.audience_mode)


@app.post("/api/ai/doctor-copilot")
async def doctor_copilot_endpoint(
    req: DoctorCopilotRequest,
    current_user: UserPublic = Depends(get_current_user),
):
    """Consented clinician-only workflow returning an editable non-signed SOAP draft."""
    if current_user.role != "doctor":
        raise HTTPException(
            status_code=403,
            detail="Doctor Copilot requires an authenticated clinician (doctor) session.",
        )

    with get_conn() as conn:
        if not _has_active_consent(conn, req.patient_id, current_user.id):
            write_audit_log(
                conn,
                actor_id=current_user.id,
                actor_name=current_user.full_name,
                actor_role=current_user.role,
                action="DOCTOR_COPILOT_DRAFT",
                target_patient_id=req.patient_id,
                outcome="denied",
                detail="Denied Doctor Copilot draft: patient consent not active.",
            )
            raise HTTPException(
                status_code=403,
                detail="Consent required before opening Doctor Copilot for this patient.",
            )

        pat_row = conn.execute(
            "SELECT full_name FROM users WHERE id = ?", (req.patient_id,)
        ).fetchone()
        if not pat_row:
            raise HTTPException(status_code=404, detail="Patient not found.")

        rows = conn.execute(
            "SELECT * FROM health_records WHERE patient_id = ? ORDER BY recorded_date DESC",
            (req.patient_id,),
        ).fetchall()
        records = [dict(r) for r in rows]

        write_audit_log(
            conn,
            actor_id=current_user.id,
            actor_name=current_user.full_name,
            actor_role=current_user.role,
            action="DOCTOR_COPILOT_DRAFT",
            target_patient_id=req.patient_id,
            outcome="allowed",
            detail="Generated clinician review SOAP draft from consented timeline.",
        )

    from .schemas import PatientContext

    ctx = PatientContext(
        conditions=[r["title"] for r in records if r["category"] == "condition"],
        medications=[r["title"] for r in records if r["category"] == "medication"],
        allergies=[r["title"] for r in records if r["category"] == "allergy"],
        pain_observations=req.pain_observations,
    )
    state = extract_clinical_state(req.chief_complaint, [], ctx)
    triage = evaluate_clinical_triage(req.chief_complaint, state)
    _, docs = retrieve_evidence(req.chief_complaint, context_terms=[*ctx.conditions, *ctx.medications])
    _, anatomy_matches = find_anatomy_structures(req.chief_complaint, max_results=4)
    missing = select_progressive_questions(state)
    reasoning = build_clinical_reasoning(state, triage, docs, missing, anatomy_matches, None)

    draft = build_doctor_copilot_draft(
        patient_name=pat_row["full_name"],
        patient_id=req.patient_id,
        chief_complaint=req.chief_complaint,
        records=records,
        pain_observations=req.pain_observations,
        reasoning=reasoning,
        triage=triage,
    )
    return {
        "draft": draft,
        "reasoning": reasoning,
        "linked_anatomy": [
            {"part_id": a.part_id, "name": a.name, "system": a.system, "group": a.group}
            for a in anatomy_matches
        ],
    }


@app.get("/api/ai/eval-summary")
def clinical_eval_summary_endpoint():
    """Clinician-reviewable safety, OCR, guardrail, and extraction accuracy benchmark."""
    return run_clinical_evaluation()


@app.get("/api/ai/anatomy-audit")
def anatomy_catalog_audit_endpoint():
    """Programmatic audit of all 1,065 catalog entries, GLB meshes, deep-links, and coverage gaps."""
    return run_anatomy_catalog_audit()
