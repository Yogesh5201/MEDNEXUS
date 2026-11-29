"""Clinical Reasoning Assistant & Consented Doctor Copilot SOAP Draft Generator."""

from __future__ import annotations

from typing import Any

from .anatomy_rag import AnatomyMatch
from .clinical_triage import ClinicalIntakeState, TriageDecision
from .evidence import KnowledgeDocument


SYMPTOM_HUMAN_LABELS = {
    "fever": "Fever",
    "cough": "Cough",
    "breathing_difficulty": "Shortness of breath / breathing difficulty",
    "chest_pain": "Chest pain / tightness",
    "sore_throat": "Sore throat",
    "headache": "Headache",
    "abdominal_pain": "Abdominal pain",
    "nausea_vomiting": "Nausea / vomiting",
    "diarrhea": "Diarrhea",
    "urinary_symptoms": "Urinary discomfort / burning",
    "rash_allergy": "Skin rash / allergic reaction",
    "dizziness": "Dizziness / lightheadedness",
    "fatigue": "Fatigue / weakness",
    "musculoskeletal_pain": "Joint / back / muscle pain",
    "body_ache": "Body aches",
}


def build_clinical_reasoning(
    state: ClinicalIntakeState,
    triage: TriageDecision,
    docs: list[KnowledgeDocument],
    missing_questions: list[str],
    anatomy_matches: list[AnatomyMatch],
    region_label: str | None,
) -> dict[str, Any]:
    """
    Produces a structured Clinical Reasoning Assistant payload covering:
    summary, positive findings, negative findings, missing history,
    differential diagnosis considerations (with supporting, opposing/missing, must_not_miss),
    suggested workup, and explicit uncertainty/limitations.
    """
    positives: list[str] = [
        SYMPTOM_HUMAN_LABELS.get(s, s.replace("_", " ").title())
        for s in state.positive_symptoms
    ]
    if state.temperature:
        positives.append(f"Temperature: {state.temperature}")
    if state.duration:
        positives.append(f"Duration: {state.duration}")
    if state.onset:
        positives.append(f"Onset: {state.onset}")
    if state.severity:
        positives.append(f"Severity: {state.severity}")
    if state.progression:
        positives.append(f"Course: {state.progression}")
    if region_label:
        positives.append(f"Anatomical region: {region_label}")

    missing_items = list(missing_questions)
    if not state.prior_tests:
        missing_items.append("Physical examination vitals and prior lab/imaging results not provided.")

    differentials: list[dict[str, Any]] = []
    syms = set(state.positive_symptoms)
    neg_text = " ".join(state.negative_findings).lower()

    for doc in docs[:2]:
        for idx, cond in enumerate(doc.differential_considerations[:4]):
            is_must_not_miss = idx == 0 and (
                "emergency" in cond.lower()
                or "coronary" in cond.lower()
                or "embolism" in cond.lower()
                or "appendicitis" in cond.lower()
                or "meningitis" in cond.lower()
                or "pneumonia" in cond.lower()
                or "pyelonephritis" in cond.lower()
                or "anaphylaxis" in cond.lower()
            )
            support = [p for p in positives[:3]] or ["Matches symptom topic in query"]
            oppose = []
            if "no cough" in neg_text and "bronchitis" in cond.lower():
                oppose.append("Patient explicitly denies cough")
            if "no fever" in neg_text and ("infection" in cond.lower() or "pneumonia" in cond.lower()):
                oppose.append("Patient reports absence of fever")
            if not oppose:
                oppose.append("Requires physical exam & objective vitals/testing to verify")

            differentials.append(
                {
                    "condition": cond,
                    "supporting_evidence": support,
                    "opposing_or_missing": oppose,
                    "must_not_miss": is_must_not_miss,
                }
            )

    workup: list[str] = []
    if "fever" in syms:
        workup.extend(["Vital signs (temp, HR, BP, RR, SpO2)", "Focused ENT/lung/abdomen physical exam", "Consider CBC, urinalysis, or rapid viral/strep antigen test if focal signs"])
    if "chest_pain" in syms:
        workup.extend(["Immediate 12-lead ECG & vital signs", "Serial cardiac troponin / chest X-ray if clinically indicated"])
    if "abdominal_pain" in syms:
        workup.extend(["Quadrant abdominal exam", "Consider CMP/lipase, urinalysis, or right-upper-quadrant ultrasound"])
    if "cough" in syms or "breathing_difficulty" in syms:
        workup.extend(["Pulse oximetry (SpO2) and lung auscultation", "Consider chest radiograph if fever, hypoxia, or persistent crackles"])
    if not workup and anatomy_matches:
        workup.append("Targeted physical examination correlating surface landmarks with internal organ systems.")

    summary_parts = []
    if positives:
        summary_parts.append(f"Presentation features {', '.join(positives[:5])}.")
    else:
        summary_parts.append("General clinical or anatomical inquiry submitted.")
    if state.negative_findings:
        summary_parts.append(f"Pertinent negatives: {'; '.join(state.negative_findings[:3])}.")
    summary_parts.append(f"Rule-based urgency classification: {triage.tier_label}.")

    return {
        "clinical_summary": " ".join(summary_parts),
        "positive_findings": positives,
        "negative_findings": state.negative_findings,
        "missing_information": missing_items[:5],
        "differentials": differentials[:6],
        "suggested_workup": workup[:5],
        "uncertainty_limitations": (
            "Differential support is strictly educational and based solely on user-entered text without "
            "physical exam, bedside vitals, or confirmed diagnostic tests. Qualified clinician review is mandatory."
        ),
    }


def build_doctor_copilot_draft(
    *,
    patient_name: str,
    patient_id: str,
    chief_complaint: str,
    records: list[dict[str, Any]],
    pain_observations: list[str],
    reasoning: dict[str, Any],
    triage: TriageDecision,
) -> dict[str, Any]:
    """Builds an editable, explicitly non-signed SOAP clinical note draft from consented records."""
    conditions = [r["title"] for r in records if r.get("category") == "condition"]
    meds = [f"{r['title']} ({r['summary'][:60]})" for r in records if r.get("category") == "medication"]
    allergies = [r["title"] for r in records if r.get("category") == "allergy"]
    labs = [
        f"{r['title']}: {r.get('numeric_value')} {r.get('unit') or ''} ({r['recorded_date']})"
        for r in records
        if r.get("category") == "lab" and r.get("numeric_value") is not None
    ]

    subjective_lines = [
        f"Patient: {patient_name} ({patient_id})",
        f"Chief Concern / Inquiry: {chief_complaint}",
    ]
    if pain_observations:
        subjective_lines.append("Pain Map Entries: " + "; ".join(pain_observations[:3]))
    if reasoning.get("negative_findings"):
        subjective_lines.append("Pertinent Negatives: " + "; ".join(reasoning["negative_findings"]))

    objective_lines = [
        f"Active Conditions on File: {', '.join(conditions) or 'None documented'}",
        f"Medication List: {'; '.join(meds[:5]) or 'None documented'}",
        f"Allergies: {', '.join(allergies) or 'No allergies documented in EHR timeline'}",
        f"Recent Labs: {'; '.join(labs[:5]) or 'No recent numeric labs'}",
        "Physical Exam: [To be completed and verified by evaluating clinician]",
    ]

    diff_names = [
        f"{d['condition']}{' [MUST NOT MISS]' if d.get('must_not_miss') else ''}"
        for d in reasoning.get("differentials", [])[:5]
    ]
    assessment = (
        f"Rule-Based Triage Tier: {triage.tier_label}.\n"
        f"Summary: {reasoning.get('clinical_summary', '')}\n"
        f"Considerations for Clinician Review: {'; '.join(diff_names) or 'Pending exam and history completion.'}"
    )

    plan_lines = list(reasoning.get("suggested_workup", []))
    if reasoning.get("missing_information"):
        plan_lines.append("Clarify missing history: " + "; ".join(reasoning["missing_information"][:2]))
    plan_lines.append("Discuss warning signs & return precautions directly with patient.")

    return {
        "draft_status": "AI-ASSISTED DRAFT — NOT A SIGNED CLINICAL NOTE OR DIAGNOSIS",
        "triage_tier": triage.tier_label,
        "subjective": "\n".join(subjective_lines),
        "objective": "\n".join(objective_lines),
        "assessment": assessment,
        "plan": "\n".join(f"- {p}" for p in plan_lines),
        "requires_clinician_signature": True,
    }
