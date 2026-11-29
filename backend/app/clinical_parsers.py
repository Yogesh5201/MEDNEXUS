"""Functional clinical parsers for Laboratory Reports, Medical Documents, Medications, and Imaging Reports."""

from __future__ import annotations

from dataclasses import dataclass
import io
import re
import shutil
from typing import Any

import fitz  # PyMuPDF (installed locally)

from .anatomy_rag import find_anatomy_structures


def extract_text_from_upload(filename: str, raw: bytes) -> tuple[str, dict[str, Any]]:
    """
    Extracts text from .pdf, .txt, .csv, or .json using PyMuPDF.
    If a raster image (.png/.jpg) or image-only scanned PDF is uploaded without Tesseract installed,
    returns empty text cleanly with ocr_available=False (never fabricates OCR text).
    """
    lower = filename.lower()
    tesseract_path = shutil.which("tesseract")

    if lower.endswith(".pdf"):
        doc = fitz.open(stream=raw, filetype="pdf")
        pages_text = [page.get_text("text") or "" for page in doc]
        joined = "\n".join(pages_text).strip()
        if len(joined) >= 10:
            return joined, {
                "extraction_method": "pymupdf-pdf-text",
                "page_count": len(doc),
                "ocr_available": bool(tesseract_path),
            }
        # Scanned PDF without text layer
        if not tesseract_path:
            return "", {
                "extraction_method": "scanned-pdf-no-ocr",
                "page_count": len(doc),
                "ocr_available": False,
                "notice": (
                    "This PDF appears to be a scanned image without an embedded text layer, "
                    "and Tesseract OCR is not installed on the local host. Install Tesseract or paste the report text."
                ),
            }

    if lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff")):
        if not tesseract_path:
            return "", {
                "extraction_method": "image-ocr-unavailable",
                "ocr_available": False,
                "notice": (
                    "Image upload received, but Tesseract OCR is not installed locally on this Windows host. "
                    "To extract text from scanned photos, install Tesseract OCR or upload a text-based PDF / paste text."
                ),
            }

    # Text / CSV / JSON fallback
    try:
        text = raw.decode("utf-8", errors="ignore").strip()
        return text, {
            "extraction_method": "utf8-text",
            "ocr_available": bool(tesseract_path),
        }
    except Exception:
        return "", {
            "extraction_method": "unsupported",
            "ocr_available": bool(tesseract_path),
            "notice": "Could not decode uploaded document bytes.",
        }


# ---------------- LAB ANALYTE EDUCATIONAL KNOWLEDGE ----------------

LAB_KNOWLEDGE: dict[str, dict[str, str]] = {
    "hemoglobin": {
        "canonical": "Hemoglobin",
        "measures": "Oxygen-carrying protein inside red blood cells.",
        "low_note": "Low levels may indicate anemia (iron, B12/folate deficiency, chronic inflammation, or blood loss), evaluated with MCV and ferritin.",
        "high_note": "Elevated levels may reflect dehydration, high altitude, smoking, or polycythemia.",
    },
    "wbc": {
        "canonical": "White Blood Cell Count (WBC)",
        "measures": "Immune cells defending against infection and inflammation.",
        "low_note": "Low WBC (leukopenia) can occur with some viral infections, autoimmune conditions, bone marrow issues, or medications.",
        "high_note": "Elevated WBC (leukocytosis) often occurs with acute bacterial/viral infection, inflammation, physical stress, or steroid medications.",
    },
    "platelets": {
        "canonical": "Platelets",
        "measures": "Cell fragments essential for blood clotting.",
        "low_note": "Low platelets (thrombocytopenia) require bleeding-risk review and repeat count to rule out lab clumping or viral/immune causes.",
        "high_note": "Mildly high platelets often reflect reactive inflammation or iron deficiency.",
    },
    "hba1c": {
        "canonical": "HbA1c (Glycated Hemoglobin)",
        "measures": "Estimated average blood glucose control over roughly the past 2–3 months.",
        "low_note": "Unusually low values require verifying red blood cell turnover or hypoglycemia risk if on diabetes therapy.",
        "high_note": "Values above standard ranges indicate higher average blood sugar (prediabetes or diabetes range when confirmed clinically); interpreted alongside fasting glucose.",
    },
    "glucose": {
        "canonical": "Blood Glucose",
        "measures": "Circulating blood sugar concentration at the time of blood draw.",
        "low_note": "Low blood sugar (hypoglycemia) requires urgent symptom check, especially with insulin or sulfonylurea medicines.",
        "high_note": "Depends strongly on whether the sample was fasting or post-meal.",
    },
    "creatinine": {
        "canonical": "Serum Creatinine",
        "measures": "Muscle breakdown byproduct filtered by the kidneys; tracks kidney filtration.",
        "low_note": "Lower values typically reflect lower muscle mass.",
        "high_note": "Elevated creatinine may indicate reduced kidney filtration, dehydration, muscle injury, or medication effect (such as NSAIDs) — compare with eGFR and prior baseline.",
    },
    "egfr": {
        "canonical": "eGFR",
        "measures": "Estimated glomerular filtration rate (kidney filtering capacity).",
        "low_note": "Lower eGFR prompts review of hydration, blood pressure, diabetes, and nephrotoxic drugs (e.g., NSAIDs) alongside urine albumin.",
        "high_note": "Within healthy filtration limits.",
    },
    "alt": {
        "canonical": "ALT (Alanine Aminotransferase)",
        "measures": "Enzyme concentrated primarily in liver cells.",
        "low_note": "Usually clinically unremarkable.",
        "high_note": "Elevated ALT indicates hepatocellular irritation or injury (viral hepatitis, fatty liver, alcohol, or medications like acetaminophen/statins).",
    },
    "ast": {
        "canonical": "AST (Aspartate Aminotransferase)",
        "measures": "Enzyme found in liver, heart, and skeletal muscle.",
        "low_note": "Usually clinically unremarkable.",
        "high_note": "Interpreted alongside ALT, CK, and medication history since strenuous exercise or muscle soreness can also raise AST.",
    },
    "tsh": {
        "canonical": "TSH (Thyroid-Stimulating Hormone)",
        "measures": "Pituitary hormone regulating thyroid hormone production.",
        "low_note": "Low TSH can suggest overactive thyroid (hyperthyroidism) or excess thyroid hormone replacement, confirmed with free T4/T3.",
        "high_note": "High TSH often points toward underactive thyroid (hypothyroidism) or subclinical thyroid shift, verified with free T4.",
    },
    "ldl": {
        "canonical": "LDL Cholesterol",
        "measures": "Low-density lipoprotein cholesterol linked to vascular plaque accumulation.",
        "low_note": "Usually favorable from a cardiovascular perspective.",
        "high_note": "Interpreted in overall cardiovascular risk context (age, blood pressure, diabetes, family history).",
    },
    "hdl": {
        "canonical": "HDL Cholesterol",
        "measures": "High-density lipoprotein cholesterol involved in reverse cholesterol transport.",
        "low_note": "Lower HDL can associate with cardiometabolic risk; diet, exercise, and triglyceride levels provide context.",
        "high_note": "Typically favorable.",
    },
    "potassium": {
        "canonical": "Serum Potassium",
        "measures": "Critical electrolyte governing nerve conduction and cardiac rhythm.",
        "low_note": "Low potassium (hypokalemia) can follow vomiting, diarrhea, or diuretics and warrants checking ECG/medications.",
        "high_note": "High potassium (hyperkalemia) can cause heart rhythm risk — verify whether sample hemolyzed and review kidney function & ACEi/ARB drugs.",
    },
    "sodium": {
        "canonical": "Serum Sodium",
        "measures": "Major extracellular electrolyte reflecting body water balance.",
        "low_note": "Low sodium (hyponatremia) requires evaluating fluid status, medications (thiazides/SSRIs), and symptoms like confusion.",
        "high_note": "High sodium (hypernatremia) typically reflects dehydration / free-water deficit.",
    },
    "crp": {
        "canonical": "C-Reactive Protein (CRP)",
        "measures": "Non-specific liver acute-phase marker of systemic inflammation.",
        "low_note": "Low CRP suggests absence of major acute inflammation.",
        "high_note": "Elevated CRP rises with infection, tissue injury, or autoimmune flares; it cannot identify the exact cause alone.",
    },
    "ferritin": {
        "canonical": "Serum Ferritin",
        "measures": "Primary iron-storage protein (also rises during acute inflammation).",
        "low_note": "Low ferritin strongly indicates depleted iron stores even before anemia appears.",
        "high_note": "May reflect inflammation, infection, liver stress, or iron overload.",
    },
}


def _match_lab_info(test_name: str) -> dict[str, str] | None:
    low = test_name.lower()
    for key, info in LAB_KNOWLEDGE.items():
        if key in low or info["canonical"].lower() in low:
            return info
    if "a1c" in low:
        return LAB_KNOWLEDGE["hba1c"]
    if "white blood" in low:
        return LAB_KNOWLEDGE["wbc"]
    return None


def parse_lab_report(
    raw_text: str,
    historical_records: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Parses structured/unstructured lab lines preserving exact reported values, units,
    and reference intervals (never inventing missing ranges).
    Compares against consented historical records when authorized.
    """
    date_match = re.search(
        r"\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d{2})\b",
        raw_text,
    )
    collection_date = date_match.group(1) if date_match else None

    lab_header = None
    for line in raw_text.splitlines()[:8]:
        if re.search(r"\b(lab|laboratory|diagnostics|pathology|medical center|hospital)\b", line, re.I):
            lab_header = line.strip()[:120]
            break

    # Pattern matches lines like: "HbA1c: 6.4 % (Ref: 4.0 - 5.6)" or "WBC 13.2 x10^3/uL [4.5-11.0] H"
    line_re = re.compile(
        r"^\s*([A-Za-z][A-Za-z0-9\s/().\-]{1,42}?)\s*(?::|\t|\s{2,}|\s)\s*"
        r"(\d+(?:\.\d+)?)\s*([A-Za-z%/^0-9µ*·\-]{1,18})?"
        r"(?:\s*(?:\(|\[)?\s*(?:Ref(?:erence)?[:\s]*)?\s*(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(?:\)|\])?)?"
        r"(?:\s*(H|L|HIGH|LOW|CRIT|CRITICAL|ABNORMAL|NORMAL))?\s*$",
        re.I,
    )

    items: list[dict[str, Any]] = []
    hist_by_title: dict[str, list[dict[str, Any]]] = {}
    for rec in historical_records or []:
        if rec.get("category") == "lab" and rec.get("numeric_value") is not None:
            key = str(rec.get("title", "")).lower()
            hist_by_title.setdefault(key, []).append(rec)

    for line in raw_text.splitlines():
        clean = line.strip()
        if not clean or re.match(r"^(date|patient|lab|test\s+name|name|age|sex|report)\b", clean, re.I):
            continue
        m = line_re.match(clean)
        if not m:
            continue
        raw_name = m.group(1).strip(" :-")
        if len(raw_name) < 2 or raw_name.lower() in {"page", "date", "time", "id", "mrn"}:
            continue

        val = float(m.group(2))
        unit = (m.group(3) or "").strip() or "Not specified"
        ref_low = float(m.group(4)) if m.group(4) else None
        ref_high = float(m.group(5)) if m.group(5) else None
        explicit_flag = (m.group(6) or "").upper()

        if ref_low is not None and ref_high is not None:
            ref_raw = f"{ref_low:g} - {ref_high:g}"
            if val > ref_high:
                flag = "HIGH"
            elif val < ref_low:
                flag = "LOW"
            else:
                flag = "NORMAL"
        else:
            ref_raw = "Not supplied in report"
            flag = "HIGH" if explicit_flag in ("H", "HIGH") else "LOW" if explicit_flag in ("L", "LOW") else "NO_RANGE_PROVIDED"

        info = _match_lab_info(raw_name)
        measures = info["measures"] if info else "Clinical laboratory measurement."
        if flag == "HIGH":
            meaning = info["high_note"] if info else "Value is above the provided reference interval; clinical correlation required."
        elif flag == "LOW":
            meaning = info["low_note"] if info else "Value is below the provided reference interval; clinical correlation required."
        elif flag == "NORMAL":
            meaning = "Within the supplied laboratory reference interval (interpreted alongside symptoms and clinical history)."
        else:
            meaning = "Reference interval was not supplied in this text, so normal vs abnormal status cannot be reliably determined."

        # Check consented longitudinal history
        prior_cmp = None
        for h_key, h_rows in hist_by_title.items():
            if h_key in raw_name.lower() or raw_name.lower() in h_key or (info and info["canonical"].lower() in h_key):
                latest = h_rows[0]
                prev_val = float(latest["numeric_value"])
                delta = round(val - prev_val, 3)
                prior_cmp = {
                    "previous_date": latest.get("recorded_date"),
                    "previous_value": prev_val,
                    "previous_unit": latest.get("unit") or unit,
                    "delta": delta,
                    "trend": "Increased" if delta > 0 else "Decreased" if delta < 0 else "Unchanged",
                }
                break

        items.append(
            {
                "test_name": raw_name,
                "canonical_name": info["canonical"] if info else raw_name,
                "value": val,
                "unit": unit,
                "reference_range": ref_raw,
                "flag": flag,
                "what_it_measures": measures,
                "interpretation": meaning,
                "context_needed": "Symptom timing, medications, hydration, and prior trend.",
                "prior_comparison": prior_cmp,
                "source_quote": clean,
            }
        )

    abnormal_count = sum(1 for it in items if it["flag"] in ("HIGH", "LOW"))
    return {
        "collection_date": collection_date,
        "laboratory": lab_header,
        "parsed_count": len(items),
        "abnormal_count": abnormal_count,
        "items": items,
        "disclaimer": (
            "Extracted values preserve the uploaded/pasted report text without inventing missing reference intervals. "
            "An isolated lab flag is not a diagnosis—review results with a qualified clinician."
        ),
    }


# ---------------- MEDICAL DOCUMENT INTELLIGENCE ----------------

def parse_medical_document(raw_text: str, audience_mode: str = "public") -> dict[str, Any]:
    """
    Strictly distinguishes source-verbatim extracted clinical facts (paired with exact quotes)
    from educational AI/system interpretation and missing/unclear items.
    """
    lines = [ln.strip() for ln in re.split(r"\n+|(?<=[.!?])\s+", raw_text) if len(ln.strip()) > 6]
    extracted_facts: list[dict[str, str]] = []
    dates_found = sorted(set(re.findall(r"\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d{2})\b", raw_text)))

    meds_mentioned: list[str] = []
    known_med_names = [m["generic"].lower() for m in MEDICATION_DB] + [b.lower() for m in MEDICATION_DB for b in m["brands"]]
    for ln in lines:
        low = ln.lower()
        cat = None
        if re.search(r"\b(diagnosis|impression|assessment|diagnosed\s+with)\b", low):
            cat = "Documented Diagnosis / Impression"
        elif re.search(r"\b(mg|mcg|ml|tablet|capsule|daily|twice\s+daily|bid|tid|prn|prescri)\b", low) or any(m in low for m in known_med_names):
            cat = "Medication Mentioned"
            for m in MEDICATION_DB:
                if m["generic"].lower() in low and m["generic"] not in meds_mentioned:
                    meds_mentioned.append(m["generic"])
        elif re.search(r"\b(follow[- ]up|return|recheck|appointment|refer|seek\s+care)\b", low):
            cat = "Follow-Up Instruction"
        elif re.search(r"\b(finding|normal|mild|effusion|fracture|negative|positive|elevated|bp|temp)\b", low):
            cat = "Important Clinical Finding"

        if cat:
            extracted_facts.append({"category": cat, "fact": ln, "source_quote": ln})

    if not extracted_facts and lines:
        for ln in lines[:5]:
            extracted_facts.append({"category": "Clinical Statement", "fact": ln, "source_quote": ln})

    missing: list[str] = []
    if not dates_found:
        missing.append("No explicit clinical date extracted from the document.")
    if not any(f["category"] == "Follow-Up Instruction" for f in extracted_facts):
        missing.append("No clear follow-up timeline or red-flag return instruction was identified.")
    if "allerg" not in raw_text.lower():
        missing.append("Allergy status was not explicitly documented in the excerpt.")

    interp = (
        "Plain-language educational overview generated from extracted statements—verify every clinical detail against your original report and discuss unclear items with your doctor."
        if audience_mode == "public"
        else "Structured clinician extraction separating verbatim source clauses from interpretive gaps; verify directly against signed primary record."
    )

    return {
        "interpretation_summary": interp,
        "extracted_facts": extracted_facts[:16],
        "medications_mentioned": meds_mentioned,
        "dates_found": dates_found,
        "missing_or_unclear": missing,
        "questions_for_doctor": [
            "Which findings in this document require immediate action versus routine monitoring?",
            "Should any listed medications be adjusted or stopped, and on what exact schedule?",
        ],
        "disclaimer": "Verbatim quotes come directly from your document; interpretations are educational only.",
    }


# ---------------- VERIFIED MEDICATION KNOWLEDGE BASE ----------------

MEDICATION_DB: list[dict[str, Any]] = [
    {"generic": "Acetaminophen", "brands": ["Tylenol", "Crocin", "Dolo", "Panadol"], "class": "Analgesic / Antipyretic", "purpose": "Reduces fever and mild-to-moderate pain", "caution": "Avoid exceeding safe daily limits or combining hidden cold remedies; hepatic caution."},
    {"generic": "Ibuprofen", "brands": ["Advil", "Motrin", "Brufen"], "class": "NSAID", "purpose": "Reduces pain, fever, and inflammation", "caution": "Stomach ulcer, kidney function, blood pressure, and bleeding interaction risks."},
    {"generic": "Naproxen", "brands": ["Aleve", "Naprosyn"], "class": "NSAID", "purpose": "Longer-acting anti-inflammatory pain reliever", "caution": "Duplicate class with other NSAIDs; GI, renal, and cardiovascular risk."},
    {"generic": "Aspirin", "brands": ["Ecotrin", "Disprin"], "class": "NSAID / Antiplatelet", "purpose": "Pain relief or low-dose antiplatelet cardiovascular prevention", "caution": "Bleeding risk; avoid combining with full-dose NSAIDs or anticoagulants without clinician supervision."},
    {"generic": "Amoxicillin", "brands": ["Amoxil", "Mox"], "class": "Penicillin Antibiotic", "purpose": "Treats susceptible bacterial infections", "caution": "Beta-lactam class: contraindicated in true penicillin allergy."},
    {"generic": "Penicillin VK", "brands": ["Veetids"], "class": "Penicillin Antibiotic", "purpose": "Treats bacterial throat and soft-tissue infections", "caution": "Contraindicated in penicillin allergy."},
    {"generic": "Azithromycin", "brands": ["Zithromax", "Z-Pak", "Azee"], "class": "Macrolide Antibiotic", "purpose": "Treats specific bacterial infections", "caution": "QT prolongation / liver & drug interaction screening needed."},
    {"generic": "Lisinopril", "brands": ["Prinivil", "Zestril"], "class": "ACE Inhibitor", "purpose": "Lowers blood pressure and protects kidneys/heart", "caution": "Monitor potassium & creatinine; NSAIDs can blunt BP effect and stress kidneys."},
    {"generic": "Losartan", "brands": ["Cozaar"], "class": "ARB", "purpose": "Angiotensin receptor blocker for hypertension & renal protection", "caution": "Avoid combining with ACE inhibitors; monitor potassium & kidneys."},
    {"generic": "Metformin", "brands": ["Glucophage"], "class": "Biguanide Antidiabetic", "purpose": "First-line blood sugar control in type 2 diabetes", "caution": "Renal clearance check required; hold guidance during severe dehydration/iodinated contrast per doctor."},
    {"generic": "Atorvastatin", "brands": ["Lipitor"], "class": "Statin", "purpose": "Lowers LDL cholesterol and cardiovascular risk", "caution": "Report unexplained muscle aches or liver test elevation."},
    {"generic": "Omeprazole", "brands": ["Prilosec"], "class": "Proton Pump Inhibitor (PPI)", "purpose": "Reduces stomach acid for GERD/ulcer protection", "caution": "May reduce activation of clopidogrel via CYP2C19."},
    {"generic": "Clopidogrel", "brands": ["Plavix"], "class": "P2Y12 Antiplatelet", "purpose": "Prevents arterial platelet clots", "caution": "Major bleeding risk with NSAIDs/anticoagulants; omeprazole CYP2C19 interaction."},
    {"generic": "Warfarin", "brands": ["Coumadin"], "class": "Vitamin K Antagonist Anticoagulant", "purpose": "Prevents dangerous blood clots (DVT/PE/AFib)", "caution": "High bleeding interaction sensitivity with NSAIDs, aspirin, antibiotics, and diet changes; INR monitoring."},
    {"generic": "Albuterol", "brands": ["Ventolin", "ProAir", "Asthalin"], "class": "Short-Acting Beta-2 Agonist", "purpose": "Quick-relief bronchodilator for asthma/wheezing", "caution": "Increasing rescue inhaler use warrants urgent asthma review."},
    {"generic": "Levothyroxine", "brands": ["Synthroid", "Eltroxin"], "class": "Thyroid Hormone", "purpose": "Replaces thyroid hormone in hypothyroidism", "caution": "Best absorbed empty stomach; separate from iron/calcium."},
    {"generic": "Cetirizine", "brands": ["Zyrtec"], "class": "Second-Gen Antihistamine", "purpose": "Relieves allergy symptoms / hives", "caution": "Mild drowsiness possible in sensitive individuals."},
]


def analyze_medications(
    medication_inputs: list[str],
    allergies: list[str],
    conditions: list[str],
) -> dict[str, Any]:
    """
    Identifies active ingredients, extracts any documented dosage text verbatim,
    detects duplicate therapeutic classes, allergy cross-reactivity, and verified interactions.
    """
    joined_all = " ".join(medication_inputs)
    resolved: list[dict[str, Any]] = []
    unrecognized: list[str] = []

    for raw_item in medication_inputs:
        clean = raw_item.strip()
        if not clean:
            continue
        low = clean.lower()
        dose_m = re.search(r"\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?)(?:\s+(?:once|twice|daily|bid|tid|prn|at\s+night))?)", low)
        matched = None
        for entry in MEDICATION_DB:
            if entry["generic"].lower() in low or any(b.lower() in low for b in entry["brands"]):
                matched = entry
                break
        if matched:
            resolved.append(
                {
                    "input_text": clean,
                    "generic_name": matched["generic"],
                    "brand_examples": matched["brands"],
                    "drug_class": matched["class"],
                    "purpose": matched["purpose"],
                    "documented_schedule": dose_m.group(1) if dose_m else "Not documented in input",
                    "safety_caution": matched["caution"],
                }
            )
        else:
            unrecognized.append(clean)

    allergy_warnings: list[str] = []
    interactions: list[str] = []
    duplicates: list[str] = []

    al_low = [a.lower() for a in allergies]
    cond_low = " ".join(conditions).lower()
    classes_present = [r["drug_class"] for r in resolved]
    generics_present = {r["generic_name"] for r in resolved}

    # Duplicate therapeutic classes
    if classes_present.count("NSAID") >= 2 or ("Ibuprofen" in generics_present and "Naproxen" in generics_present):
        duplicates.append("Duplicate NSAID class detected (e.g., multiple NSAIDs increase stomach ulcer and kidney injury risk).")
    if "Lisinopril" in generics_present and "Losartan" in generics_present:
        duplicates.append("Duplicate RAAS blockade detected (ACE inhibitor + ARB combination increases kidney/potassium risk).")

    # Allergy cross-reactivity
    for r in resolved:
        g = r["generic_name"]
        if any("penicillin" in a for a in al_low) and r["drug_class"] == "Penicillin Antibiotic":
            allergy_warnings.append(f"Penicillin allergy alert: '{g}' belongs to the penicillin beta-lactam family.")
        if any("nsaid" in a or "aspirin" in a or "ibuprofen" in a for a in al_low) and "NSAID" in r["drug_class"]:
            allergy_warnings.append(f"NSAID sensitivity alert: '{g}' is an NSAID.")

    # Verified drug-drug & drug-condition interactions
    has_nsaid = any("NSAID" in c for c in classes_present)
    if "Warfarin" in generics_present and has_nsaid:
        interactions.append("Warfarin + NSAID/Aspirin: Major increase in gastrointestinal and systemic bleeding risk.")
    if "Lisinopril" in generics_present and has_nsaid:
        interactions.append("Lisinopril (ACE inhibitor) + NSAID: Can reduce blood-pressure control and increase acute kidney strain.")
    if "Clopidogrel" in generics_present and "Omeprazole" in generics_present:
        interactions.append("Clopidogrel + Omeprazole: CYP2C19 inhibition can lessen clopidogrel antiplatelet activation.")
    if has_nsaid and any(k in cond_low for k in ("hypertension", "kidney", "ckd", "ulcer")):
        interactions.append("Condition precaution: NSAID use requires extra physician caution with hypertension, kidney disease, or stomach ulcers.")

    return {
        "identified_medications": resolved,
        "unrecognized_inputs": unrecognized,
        "duplicate_class_warnings": duplicates,
        "allergy_warnings": allergy_warnings,
        "interaction_alerts": interactions,
        "reconciliation_summary": (
            f"Screened {len(resolved)} recognized medicine(s)"
            + (f" and {len(unrecognized)} uncatalogued name(s)" if unrecognized else "")
            + ". Confirm every dose and change with a licensed physician or pharmacist."
        ),
        "raw_query_scanned": bool(joined_all.strip()),
    }


# ---------------- IMAGING REPORT EXPLAINER ----------------

def explain_imaging_report(report_text: str, audience_mode: str = "public") -> dict[str, Any]:
    """Explains structured/unstructured radiology report text and links findings to 3D anatomy."""
    low = report_text.lower()
    modality = "Unspecified Modality"
    for mod_kw, mod_label in (
        ("mri", "MRI (Magnetic Resonance Imaging)"),
        ("ct", "CT (Computed Tomography)"),
        ("x-ray", "X-Ray / Radiograph"),
        ("radiograph", "X-Ray / Radiograph"),
        ("ultrasound", "Ultrasound / Sonography"),
    ):
        if mod_kw in low:
            modality = mod_label
            break

    sentences = [s.strip() for s in re.split(r"\n+|(?<=[.!?])\s+", report_text) if len(s.strip()) > 6]
    impression_lines = [s for s in sentences if re.search(r"\b(impression|conclusion|summary)\b", s, re.I)]
    finding_lines = [s for s in sentences if s not in impression_lines]

    _, linked_anatomy = find_anatomy_structures(report_text, max_results=5)

    return {
        "modality": modality,
        "impression_extracts": impression_lines[:4],
        "key_findings": finding_lines[:6],
        "linked_anatomy": [
            {
                "part_id": a.part_id,
                "name": a.name,
                "system": a.system,
                "group": a.group,
            }
            for a in linked_anatomy
        ],
        "limitation_notice": (
            "General language systems cannot visually read raw X-ray, CT, or MRI pixels without a validated modality-specific vision model. "
            "This breakdown organizes documented report text and maps structures to 3D anatomy—not an automated radiological diagnosis."
        ),
        "explanation_style": audience_mode,
    }
