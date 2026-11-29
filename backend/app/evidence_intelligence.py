"""Structured, traceable biomedical evidence retrieval across curated clinical guidelines & open public APIs."""

from __future__ import annotations

from datetime import datetime
import os
import re
from typing import Any
import httpx

from .evidence import LOCAL_CORPUS, retrieve_evidence
from .schemas import EvidenceCitation


def _compute_freshness(pub_str: str) -> str:
    """Flags citations older than 5 years as needing guideline-freshness verification."""
    m = re.search(r"\b(19\d{2}|20\d{2})\b", pub_str or "")
    if not m:
        return "incomplete"
    year = int(m.group(1))
    current_year = datetime.now().year
    if current_year - year >= 5:
        return "outdated"
    return "current"


async def fetch_live_biomedical_evidence(
    query: str,
    limit: int = 2,
) -> tuple[list[EvidenceCitation], list[str]]:
    """
    Retrieves verifiable live references from NCBI PubMed E-utilities and ClinicalTrials.gov v2.
    Never fabricates IDs/dates/URLs; degrades cleanly offline.
    """
    if os.getenv("MEDNEXUS_OFFLINE_RESEARCH", "0") == "1":
        return [], ["offline-mode"]

    live_citations: list[EvidenceCitation] = []
    sources_used: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(2.5, connect=0.8)) as client:
            # 1. PubMed peer-reviewed literature
            try:
                es = await client.get(
                    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi",
                    params={"db": "pubmed", "term": query, "retmode": "json", "retmax": str(limit)},
                )
                es.raise_for_status()
                pmids = es.json().get("esearchresult", {}).get("idlist", [])
                if pmids:
                    sm = await client.get(
                        "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",
                        params={"db": "pubmed", "id": ",".join(pmids), "retmode": "json"},
                    )
                    sm.raise_for_status()
                    rmap = sm.json().get("result", {})
                    for pmid in pmids[:limit]:
                        rec = rmap.get(pmid)
                        if not isinstance(rec, dict):
                            continue
                        pubdate = str(rec.get("pubdate") or "").strip()
                        title = str(rec.get("title") or f"PubMed Article {pmid}").strip()
                        journal = str(rec.get("fulljournalname") or rec.get("source") or "NCBI PubMed").strip()
                        freshness = _compute_freshness(pubdate)
                        live_citations.append(
                            EvidenceCitation(
                                id=f"PMID:{pmid}",
                                title=title,
                                source=f"PubMed • {journal}",
                                source_organization=journal,
                                published_or_updated=pubdate or "Date unlisted in summary",
                                supporting_passage=f"Indexed article in {journal} ({pubdate}); verify full abstract/methodology before clinical application.",
                                summary=f"Peer-reviewed biomedical publication ({pubdate}) from {journal}.",
                                relevance_score=0.72,
                                evidence_type="Peer-Reviewed Publication (PubMed)",
                                url=f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/",
                                limitations=(
                                    "Older than 5 years — verify whether newer guidelines supersede this study."
                                    if freshness == "outdated"
                                    else "Summary index only; review study design, population, and sample size in full text."
                                ),
                                freshness_status=freshness,
                            )
                        )
                    if live_citations:
                        sources_used.append("pubmed")
            except Exception:
                pass

            # 2. ClinicalTrials.gov active / registered studies
            try:
                ct = await client.get(
                    "https://clinicaltrials.gov/api/v2/studies",
                    params={"query.term": query, "pageSize": "1"},
                )
                ct.raise_for_status()
                studies = ct.json().get("studies", [])
                if studies:
                    proto = studies[0].get("protocolSection", {})
                    ident = proto.get("identificationModule", {})
                    status_mod = proto.get("statusModule", {})
                    desc = proto.get("descriptionModule", {})
                    nct = str(ident.get("nctId") or "").strip()
                    if nct:
                        last_upd = str((status_mod.get("lastUpdatePostDateStruct") or {}).get("date") or "")
                        overall = str(status_mod.get("overallStatus") or "Registered")
                        live_citations.append(
                            EvidenceCitation(
                                id=nct,
                                title=str(ident.get("briefTitle") or nct),
                                source=f"ClinicalTrials.gov ({overall})",
                                source_organization="U.S. National Library of Medicine (ClinicalTrials.gov)",
                                published_or_updated=last_upd or "Unlisted",
                                supporting_passage=(str(desc.get("briefSummary") or "")[:240] or "Registered research study protocol.").strip(),
                                summary=f"Clinical trial registry entry ({overall}) — investigational protocol, not a completed clinical guideline.",
                                relevance_score=0.60,
                                evidence_type="Registered Clinical Study (ClinicalTrials.gov)",
                                url=f"https://clinicaltrials.gov/study/{nct}",
                                limitations="Trial registry protocol — study results may be preliminary, recruiting, or not yet peer-reviewed.",
                                freshness_status="incomplete" if overall in ("RECRUITING", "ACTIVE_NOT_RECRUITING") else _compute_freshness(last_upd),
                            )
                        )
                        sources_used.append("clinicaltrials")
            except Exception:
                pass
    except Exception:
        pass

    return live_citations, sources_used


async def retrieve_traceable_evidence(
    query: str,
    *,
    context_terms: list[str] | None = None,
    history_text: str = "",
    top_k: int = 3,
    include_live_pubmed: bool = False,
) -> tuple[list[EvidenceCitation], list[Any], dict[str, Any]]:
    """
    Combines deterministic curated public-agency corpus with optional live PubMed/CT.gov citations.
    Tracks source freshness, incomplete/conflicting notices, and exact attribution metadata.
    """
    local_citations, docs = retrieve_evidence(
        query,
        context_terms=context_terms,
        history_text=history_text,
        top_k=top_k,
    )

    live_sources: list[str] = []
    combined = list(local_citations)
    if include_live_pubmed and len(query.strip()) >= 4:
        live_cites, live_sources = await fetch_live_biomedical_evidence(query, limit=2)
        combined.extend(live_cites)

    # Check if conflicting evidence flags exist (e.g., trial vs guideline or aging citation)
    outdated_count = sum(1 for c in combined if c.freshness_status == "outdated")
    incomplete_count = sum(1 for c in combined if c.freshness_status == "incomplete")

    provenance = {
        "curated_corpus_docs": len(LOCAL_CORPUS),
        "live_sources_used": live_sources,
        "outdated_citations": outdated_count,
        "incomplete_citations": incomplete_count,
        "notes": (
            "Includes curated WHO/CDC/MedlinePlus clinical guidance plus verifiable live external citations."
            if live_sources
            else "Using local curated public-agency clinical corpus (no unverified external citations)."
        ),
    }
    return combined[: top_k + 2], docs, provenance
