"""Zero-cost Biomedical Research Intelligence routes (PubMed, ClinicalTrials.gov, UniProt + deterministic fallback)."""

from __future__ import annotations

import os
from typing import Literal
import httpx
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from .providers import select_active_adapter
from .safety import evaluate_safety

router = APIRouter(prefix="/api/research", tags=["research"])


class ResearchResultItem(BaseModel):
    id: str
    source: Literal["pubmed", "clinicaltrials", "uniprot"]
    title: str
    subtitle: str
    summary: str
    url: str
    published_or_status: str = ""
    anatomy_part_id: str | None = None
    anatomy_label: str | None = None
    live: bool = True


class ResearchSearchResponse(BaseModel):
    query: str
    source_filter: str
    live_sources_used: list[str]
    fallback_used: bool
    results: list[ResearchResultItem]


class ResearchSynthesisRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=300)
    audience_mode: Literal["public", "professional"] = "public"
    items: list[ResearchResultItem] = Field(default_factory=list)


class ResearchSynthesisResponse(BaseModel):
    summary: str
    model_used: str
    disclaimer: str


CURATED_FALLBACK_ITEMS: list[ResearchResultItem] = [
    ResearchResultItem(
        id="PMID:REF-HEART-01",
        source="pubmed",
        title="Chamber remodeling and myocardial strain in cardiovascular anatomy and physiology",
        subtitle="PubMed Educational Reference • Ventricular mechanics",
        summary="Open biomedical literature examines left ventricular ejection fraction, coronary perfusion architecture, and valvular leaflets.",
        url="https://pubmed.ncbi.nlm.nih.gov/?term=ventricular+myocardial+anatomy",
        published_or_status="Reference Review",
        anatomy_part_id="FMA7274",
        anatomy_label="Heart (wall)",
        live=False,
    ),
    ResearchResultItem(
        id="PMID:REF-UTERUS-01",
        source="pubmed",
        title="Uterus zonal anatomy, broad ligament support, and pelvic vascular landmarks",
        subtitle="PubMed Educational Reference • Female reproductive pelvis",
        summary="High-resolution pelvic anatomical studies characterize the uterus (fundus, body, and cervix), broad ligament attachments, and uterine artery trajectories.",
        url="https://pubmed.ncbi.nlm.nih.gov/?term=uterus+broad+ligament+anatomy",
        published_or_status="Reference Review",
        anatomy_part_id="VH_F_body_of_uterus",
        anatomy_label="Body of uterus",
        live=False,
    ),
    ResearchResultItem(
        id="NCT:REF-SPINE-01",
        source="clinicaltrials",
        title="Segmental Cervical and Thoracic Spinal Cord Imaging Biomarkers Cohort",
        subtitle="ClinicalTrials.gov Reference Study • Observational",
        summary="Multi-center neuroimaging protocol evaluating C1–T12 spinal cord cross-sectional area alongside neurological sensory-motor scores.",
        url="https://clinicaltrials.gov/search?term=spinal+cord+imaging",
        published_or_status="Observational",
        anatomy_part_id="VH_M_C1_segment_of_cervical_spinal_cord",
        anatomy_label="C1 spinal cord segment",
        live=False,
    ),
    ResearchResultItem(
        id="UNIPROT:P01019",
        source="uniprot",
        title="AGT — Angiotensinogen (Homo sapiens)",
        subtitle="UniProtKB/Swiss-Prot • Gene: AGT • Blood pressure regulation",
        summary="Essential precursor of the renin-angiotensin system regulating systemic vascular tone, renal sodium handling, and cardiac afterload.",
        url="https://www.uniprot.org/uniprotkb/P01019",
        published_or_status="Reviewed (Swiss-Prot)",
        anatomy_part_id="FMA7204",
        anatomy_label="Kidney",
        live=False,
    ),
    ResearchResultItem(
        id="UNIPROT:P68871",
        source="uniprot",
        title="HBB — Hemoglobin subunit beta (Homo sapiens)",
        subtitle="UniProtKB/Swiss-Prot • Gene: HBB • Oxygen transport",
        summary="Involved in oxygen transport from the alveolar capillary bed of the lungs to systemic peripheral tissues.",
        url="https://www.uniprot.org/uniprotkb/P68871",
        published_or_status="Reviewed (Swiss-Prot)",
        anatomy_part_id="FMA7333",
        anatomy_label="Superior lobe of the right lung",
        live=False,
    ),
    ResearchResultItem(
        id="PMID:REF-LIVER-01",
        source="pubmed",
        title="Hepatic segmental anatomy, portal triad branching, and biliary drainage",
        subtitle="PubMed Educational Reference • Digestive & hepatobiliary",
        summary="Couinaud hepatic segmentation divides liver parenchyma by portal venous and hepatic venous supply for radiological correlation.",
        url="https://pubmed.ncbi.nlm.nih.gov/?term=hepatic+segmental+anatomy",
        published_or_status="Reference Review",
        anatomy_part_id="FMA7197",
        anatomy_label="Liver",
        live=False,
    ),
]


def _guess_anatomy_link(text: str) -> tuple[str | None, str | None]:
    low = text.lower()
    if any(k in low for k in ("uterus", "uterine", "endometri", "cervix", "ovary")):
        return "VH_F_body_of_uterus", "Body of uterus"
    if any(k in low for k in ("heart", "cardiac", "myocard", "coronary", "ventricle", "aorta")):
        return "FMA7274", "Heart (wall)"
    if any(k in low for k in ("lung", "pulmon", "bronch", "respirat", "alveol", "hemoglobin")):
        return "FMA7333", "Superior lobe of the right lung"
    if any(k in low for k in ("liver", "hepat", "biliary", "gallbladder")):
        return "FMA7197", "Liver"
    if any(k in low for k in ("kidney", "renal", "nephr", "ureter", "angiotensin")):
        return "FMA7204", "Kidney"
    if any(k in low for k in ("brain", "cereb", "cortex", "hippocamp", "neuron")):
        return "FMA61822", "Cerebral hemispheres"
    if any(k in low for k in ("spinal", "vertebra", "cervical cord")):
        return "FMA12519", "Atlas (C1) / Spine"
    if any(k in low for k in ("lymph", "spleen", "thymus", "immune")):
        return "FMA7196", "Spleen"
    return None, None


async def _query_pubmed(client: httpx.AsyncClient, q: str, limit: int) -> list[ResearchResultItem]:
    es = await client.get(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi",
        params={"db": "pubmed", "term": q, "retmode": "json", "retmax": str(limit)},
    )
    es.raise_for_status()
    ids = es.json().get("esearchresult", {}).get("idlist", [])
    if not ids:
        return []

    sm = await client.get(
        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",
        params={"db": "pubmed", "id": ",".join(ids), "retmode": "json"},
    )
    sm.raise_for_status()
    result_map = sm.json().get("result", {})
    out: list[ResearchResultItem] = []
    for pmid in ids:
        rec = result_map.get(pmid)
        if not isinstance(rec, dict):
            continue
        title = rec.get("title") or f"PubMed Article {pmid}"
        journal = rec.get("fulljournalname") or rec.get("source") or "PubMed"
        pubdate = rec.get("pubdate") or ""
        part_id, part_label = _guess_anatomy_link(title)
        out.append(
            ResearchResultItem(
                id=f"PMID:{pmid}",
                source="pubmed",
                title=title,
                subtitle=journal,
                summary=f"Indexed MEDLINE/PubMed citation ({pubdate}) retrieved from NCBI E-utilities.",
                url=f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
                published_or_status=pubdate,
                anatomy_part_id=part_id,
                anatomy_label=part_label,
                live=True,
            )
        )
    return out


async def _query_clinical_trials(client: httpx.AsyncClient, q: str, limit: int) -> list[ResearchResultItem]:
    resp = await client.get(
        "https://clinicaltrials.gov/api/v2/studies",
        params={"query.term": q, "pageSize": str(limit)},
    )
    resp.raise_for_status()
    studies = resp.json().get("studies", [])
    out: list[ResearchResultItem] = []
    for st in studies:
        proto = st.get("protocolSection", {})
        ident = proto.get("identificationModule", {})
        status_mod = proto.get("statusModule", {})
        desc = proto.get("descriptionModule", {})
        cond = proto.get("conditionsModule", {})
        nct = ident.get("nctId", "")
        if not nct:
            continue
        title = ident.get("briefTitle") or ident.get("officialTitle") or nct
        conditions = ", ".join(cond.get("conditions", [])[:3]) or "Clinical study"
        summary = (desc.get("briefSummary") or "")[:240].strip()
        if len(desc.get("briefSummary") or "") > 240:
            summary += "..."
        part_id, part_label = _guess_anatomy_link(f"{title} {conditions}")
        out.append(
            ResearchResultItem(
                id=nct,
                source="clinicaltrials",
                title=title,
                subtitle=conditions,
                summary=summary or "Registered clinical research protocol on ClinicalTrials.gov.",
                url=f"https://clinicaltrials.gov/study/{nct}",
                published_or_status=status_mod.get("overallStatus", ""),
                anatomy_part_id=part_id,
                anatomy_label=part_label,
                live=True,
            )
        )
    return out


async def _query_uniprot(client: httpx.AsyncClient, q: str, limit: int) -> list[ResearchResultItem]:
    resp = await client.get(
        "https://rest.uniprot.org/uniprotkb/search",
        params={
            "query": f"({q}) AND (organism_id:9606) AND (reviewed:true)",
            "format": "json",
            "size": str(limit),
            "fields": "accession,id,protein_name,gene_names,cc_function",
        },
    )
    resp.raise_for_status()
    rows = resp.json().get("results", [])
    out: list[ResearchResultItem] = []
    for row in rows:
        acc = row.get("primaryAccession", "")
        if not acc:
            continue
        pname = (
            row.get("proteinDescription", {})
            .get("recommendedName", {})
            .get("fullName", {})
            .get("value")
            or row.get("uniProtkbId")
            or acc
        )
        genes = [
            g.get("geneName", {}).get("value")
            for g in row.get("genes", [])
            if g.get("geneName", {}).get("value")
        ]
        fn_text = ""
        for com in row.get("comments", []):
            if com.get("commentType") == "FUNCTION" and com.get("texts"):
                fn_text = com["texts"][0].get("value", "")
                break
        if len(fn_text) > 240:
            fn_text = fn_text[:240].strip() + "..."
        part_id, part_label = _guess_anatomy_link(f"{pname} {fn_text}")
        out.append(
            ResearchResultItem(
                id=f"UNIPROT:{acc}",
                source="uniprot",
                title=f"{pname}" + (f" ({genes[0]})" if genes else ""),
                subtitle=f"UniProtKB Homo sapiens • {acc}",
                summary=fn_text or "Reviewed human protein entry in UniProtKB/Swiss-Prot.",
                url=f"https://www.uniprot.org/uniprotkb/{acc}",
                published_or_status="Reviewed",
                anatomy_part_id=part_id,
                anatomy_label=part_label,
                live=True,
            )
        )
    return out


@router.get("/search", response_model=ResearchSearchResponse)
async def search_biomedical_research(
    q: str = Query(..., min_length=2, max_length=200),
    source: Literal["all", "pubmed", "clinicaltrials", "uniprot"] = "all",
    limit: int = Query(default=4, ge=1, le=10),
) -> ResearchSearchResponse:
    """Queries public NCBI PubMed, ClinicalTrials.gov, and UniProt with safe offline fallback."""
    offline_only = os.getenv("MEDNEXUS_OFFLINE_RESEARCH", "0") == "1"
    live_sources: list[str] = []
    items: list[ResearchResultItem] = []

    if not offline_only:
        async with httpx.AsyncClient(timeout=4.5) as client:
            if source in ("all", "pubmed"):
                try:
                    pm = await _query_pubmed(client, q, limit)
                    if pm:
                        live_sources.append("pubmed")
                        items.extend(pm)
                except Exception:
                    pass
            if source in ("all", "clinicaltrials"):
                try:
                    ct = await _query_clinical_trials(client, q, limit)
                    if ct:
                        live_sources.append("clinicaltrials")
                        items.extend(ct)
                except Exception:
                    pass
            if source in ("all", "uniprot"):
                try:
                    up = await _query_uniprot(client, q, limit)
                    if up:
                        live_sources.append("uniprot")
                        items.extend(up)
                except Exception:
                    pass

    fallback_used = False
    if not items:
        fallback_used = True
        ql = q.lower()
        tokens = [t for t in ql.split() if len(t) >= 3]
        matched = [
            it
            for it in CURATED_FALLBACK_ITEMS
            if (source == "all" or it.source == source)
            and any(
                tok in f"{it.title} {it.subtitle} {it.summary} {it.anatomy_label or ''}".lower()
                for tok in tokens
            )
        ]
        if not matched:
            matched = [it for it in CURATED_FALLBACK_ITEMS if source == "all" or it.source == source]
        items = matched[: limit * 2]

    return ResearchSearchResponse(
        query=q,
        source_filter=source,
        live_sources_used=live_sources,
        fallback_used=fallback_used,
        results=items,
    )


@router.post("/summarize-evidence", response_model=ResearchSynthesisResponse)
async def summarize_research_evidence(
    req: ResearchSynthesisRequest,
) -> ResearchSynthesisResponse:
    """Produces a structured, non-clinical educational synthesis of retrieved citations."""
    from .evidence import KnowledgeDocument
    from .schemas import ChatTurn, PatientContext

    safety = evaluate_safety(f"Explain biomedical evidence for {req.query}", PatientContext())
    docs = [
        KnowledgeDocument(
            id=it.id,
            title=it.title,
            source=f"{it.source.upper()} ({it.url})",
            keywords=tuple(req.query.lower().split()),
            summary=it.summary,
            public_guidance=it.summary,
            professional_notes=f"{it.subtitle} — {it.summary}",
            differential_considerations=(),
            questions_for_doctor=(
                f"How does evidence in {it.id} apply to my specific clinical context?",
            ),
        )
        for it in req.items[:6]
    ]
    adapter, _, _ = await select_active_adapter()
    reply, model_used = await adapter.generate_medical_reply(
        message=f"Summarize educational research context for topic: {req.query}",
        audience_mode=req.audience_mode,
        context=PatientContext(),
        history=[ChatTurn(role="user", content=req.query)],
        docs=docs,
        safety=safety,
    )
    return ResearchSynthesisResponse(
        summary=reply,
        model_used=model_used,
        disclaimer="Research synthesis for educational/literature review only; not medical advice.",
    )
