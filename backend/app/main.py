"""FastAPI entrypoint for MEDNEXUS Medical AI."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .evidence import retrieve_evidence
from .health_routes import router as health_router
from .imaging_routes import router as imaging_router
from .research_routes import router as research_router
from .providers import (
    GroundedLocalAdapter,
    OllamaAdapter,
    select_active_adapter,
)
from .safety import evaluate_safety
from .schemas import (
    DocumentSummaryRequest,
    DocumentSummaryResponse,
    HealthStatusResponse,
    MedicalChatRequest,
    MedicalChatResponse,
)

app = FastAPI(
    title="MEDNEXUS Medical AI Service",
    version="0.1.0",
    description="Local-first, provider-independent medical education, safety, and health platform API.",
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


@app.get("/api/health", response_model=HealthStatusResponse)
async def health_check() -> HealthStatusResponse:
    ollama = OllamaAdapter()
    adapter, models, ollama_available = await select_active_adapter()
    return HealthStatusResponse(
        status="ok",
        ollama_available=ollama_available,
        ollama_url=ollama.base_url,
        available_models=models,
        active_adapter=adapter.name,
    )


@app.post("/api/ai/chat", response_model=MedicalChatResponse)
async def medical_chat(req: MedicalChatRequest) -> MedicalChatResponse:
    safety = evaluate_safety(req.message, req.context)

    context_terms = [
        *req.context.medications,
        *req.context.allergies,
        *req.context.conditions,
        *req.context.pain_observations,
    ]
    history_text = " ".join(turn.content for turn in req.history[-4:])
    citations, docs = retrieve_evidence(
        req.message,
        context_terms=context_terms,
        history_text=history_text,
        top_k=3,
    )

    adapter, _, _ = await select_active_adapter()
    try:
        reply_text, model_used = await adapter.generate_medical_reply(
            message=req.message,
            audience_mode=req.audience_mode,
            context=req.context,
            history=req.history,
            docs=docs,
            safety=safety,
            preferred_model=req.preferred_model,
        )
        provider_used = adapter.name
    except Exception:
        fallback = GroundedLocalAdapter()
        reply_text, model_used = await fallback.generate_medical_reply(
            message=req.message,
            audience_mode=req.audience_mode,
            context=req.context,
            history=req.history,
            docs=docs,
            safety=safety,
        )
        provider_used = fallback.name

    # Collect differential considerations ONLY for professional mode
    differentials: list[str] = []
    if req.audience_mode == "professional":
        for doc in docs:
            for item in doc.differential_considerations:
                if item not in differentials:
                    differentials.append(item)

    questions: list[str] = []
    for doc in docs:
        for q in doc.questions_for_doctor:
            if q not in questions:
                questions.append(q)
    if not questions:
        questions = [
            "What could explain these symptoms given my medical history?",
            "What warning signs mean I should seek urgent care?",
        ]

    if citations:
        confidence = "educational-high" if citations[0].relevance_score >= 0.5 else "moderate"
        uncertainty_note = (
            "General educational guidance cannot account for your physical exam or diagnostic tests; "
            "confidence in any individual cause remains uncertain without clinical evaluation."
        )
    else:
        confidence = "limited"
        uncertainty_note = (
            "Limited local reference matches for this exact query. Please consult a qualified clinician for personalized guidance."
        )

    return MedicalChatResponse(
        reply=reply_text,
        uncertainty_note=uncertainty_note,
        confidence_level=confidence,
        citations=citations,
        safety=safety,
        differential_considerations=differentials[:6],
        questions_for_doctor=questions[:4],
        provider_used=provider_used,
        model_used=model_used,
    )


@app.post("/api/ai/summarize-document", response_model=DocumentSummaryResponse)
async def summarize_document(req: DocumentSummaryRequest) -> DocumentSummaryResponse:
    safety = evaluate_safety(req.document_text)
    adapter, _, _ = await select_active_adapter()
    try:
        summary, key_points, questions, model_used = await adapter.summarize_document(
            document_text=req.document_text,
            audience_mode=req.audience_mode,
            safety=safety,
        )
        provider_used = adapter.name
    except Exception:
        fallback = GroundedLocalAdapter()
        summary, key_points, questions, model_used = await fallback.summarize_document(
            document_text=req.document_text,
            audience_mode=req.audience_mode,
            safety=safety,
        )
        provider_used = fallback.name

    return DocumentSummaryResponse(
        summary=summary,
        key_points=key_points,
        questions_for_doctor=questions,
        safety=safety,
        provider_used=provider_used,
        model_used=model_used,
    )
