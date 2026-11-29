"""Functional clinical parsers for Laboratory Reports, Medical Documents, Medications, and Imaging Reports."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import io
import os
import re
import shutil
from typing import Any

import fitz  # PyMuPDF (installed locally)

from .anatomy_rag import find_anatomy_structures


@lru_cache(maxsize=1)
def _get_rapidocr_instance():
    from rapidocr_onnxruntime import RapidOCR  # type: ignore

    return RapidOCR()


def detect_local_ocr_engine() -> str | None:
    """Returns installed local OCR engine name ('rapidocr-onnxruntime' or 'tesseract'), else None."""
    if os.getenv("MEDNEXUS_DISABLE_OCR", "").strip().lower() in ("1", "true", "yes"):
        return None
    try:
        import rapidocr_onnxruntime  # noqa: F401

        return "rapidocr-onnxruntime"
    except Exception:
        pass
    if shutil.which("tesseract"):
        return "tesseract"
    return None


def _run_local_ocr_on_image_bytes(raw: bytes) -> tuple[str, dict[str, Any]]:
    """Runs local offline OCR on PNG/JPG/rendered PDF page bytes without inventing words."""
    engine = detect_local_ocr_engine()
    if not engine:
        return "", {
            "extraction_method": "image-ocr-unavailable",
            "ocr_available": False,
            "ocr_engine": None,
            "notice": (
                "No local OCR engine (RapidOCR / Tesseract) is installed or enabled on this host. "
                "Install RapidOCR or Tesseract OCR, or upload a text-based PDF / paste text."
            ),
        }

    if engine == "rapidocr-onnxruntime":
        try:
            ocr = _get_rapidocr_instance()
            results, _ = ocr(raw)
            if not results:
                return "", {
                    "extraction_method": "rapidocr-empty",
                    "ocr_available": True,
                    "ocr_engine": "rapidocr-onnxruntime",
                    "ocr_confidence": 0.0,
                    "notice": "Local OCR completed cleanly, but no legible text was detected in the image.",
                }
            # Group detections by vertical Y midpoint so multi-column lab rows stay on one line!
            rows_with_pos = []
            confs: list[float] = []
            for item in results:
                box, text, conf = item[0], str(item[1]).strip(), float(item[2])
                if not text:
                    continue
                y_mid = sum(pt[1] for pt in box) / 4.0
                x_left = min(pt[0] for pt in box)
                rows_with_pos.append((y_mid, x_left, text))
                confs.append(conf)
            rows_with_pos.sort(key=lambda r: (round(r[0] / 14.0), r[1]))
            grouped_lines: list[str] = []
            current_y: float | None = None
            current_parts: list[tuple[float, str]] = []
            for y_mid, x_left, txt in rows_with_pos:
                if current_y is None or abs(y_mid - current_y) <= 14.0:
                    current_y = y_mid if current_y is None else current_y
                    current_parts.append((x_left, txt))
                else:
                    current_parts.sort(key=lambda p: p[0])
                    grouped_lines.append("  ".join(p[1] for p in current_parts))
                    current_y = y_mid
                    current_parts = [(x_left, txt)]
            if current_parts:
                current_parts.sort(key=lambda p: p[0])
                grouped_lines.append("  ".join(p[1] for p in current_parts))

            extracted = "\n".join(grouped_lines).strip()
            avg_conf = round(sum(confs) / len(confs), 3) if confs else 0.0
            return extracted, {
                "extraction_method": "rapidocr-image-ocr",
                "ocr_available": True,
                "ocr_engine": "rapidocr-onnxruntime",
                "ocr_confidence": avg_conf,
                "line_count": len(grouped_lines),
            }
        except Exception as exc:
            return "", {
                "extraction_method": "rapidocr-error",
                "ocr_available": True,
                "ocr_engine": "rapidocr-onnxruntime",
                "notice": f"Local RapidOCR failed to read this image cleanly: {exc}",
            }

    # Tesseract fallback
    try:
        from PIL import Image
        import pytesseract

        img = Image.open(io.BytesIO(raw))
        txt = pytesseract.image_to_string(img).strip()
        return txt, {
            "extraction_method": "tesseract-image-ocr",
            "ocr_available": True,
            "ocr_engine": "tesseract",
        }
    except Exception as exc:
        return "", {
            "extraction_method": "tesseract-error",
            "ocr_available": True,
            "ocr_engine": "tesseract",
            "notice": f"Tesseract OCR error: {exc}",
        }


def extract_text_from_upload(filename: str, raw: bytes) -> tuple[str, dict[str, Any]]:
    """
    Extracts text from .pdf (text-layer via PyMuPDF OR scanned pages via local OCR),
    raster images (.png/.jpg/.webp/.bmp/.tif via RapidOCR/Tesseract), or plain text.
    Never fabricates text when OCR is unavailable.
    """
    lower = filename.lower()
    ocr_engine = detect_local_ocr_engine()

    if lower.endswith(".pdf"):
        doc = fitz.open(stream=raw, filetype="pdf")
        pages_text = [page.get_text("text") or "" for page in doc]
        joined = "\n".join(pages_text).strip()
        if len(joined) >= 10:
            return joined, {
                "extraction_method": "pymupdf-pdf-text",
                "page_count": len(doc),
                "ocr_available": bool(ocr_engine),
                "ocr_engine": ocr_engine,
            }
        # Scanned image-only PDF: render pages locally and run OCR if available
        if not ocr_engine:
            return "", {
                "extraction_method": "scanned-pdf-no-ocr",
                "page_count": len(doc),
                "ocr_available": False,
                "ocr_engine": None,
                "notice": (
                    "This PDF appears to be scanned without an embedded text layer, "
                    "and no local OCR engine is available. Install OCR or paste the report text."
                ),
            }
        ocr_pages: list[str] = []
        confs: list[float] = []
        for page in doc[:8]:
            pix = page.get_pixmap(dpi=200)
            p_text, p_meta = _run_local_ocr_on_image_bytes(pix.tobytes("png"))
            if p_text:
                ocr_pages.append(p_text)
            if isinstance(p_meta.get("ocr_confidence"), float):
                confs.append(p_meta["ocr_confidence"])
        combined_ocr = "\n".join(ocr_pages).strip()
        return combined_ocr, {
            "extraction_method": "scanned-pdf-ocr",
            "page_count": len(doc),
            "ocr_available": True,
            "ocr_engine": ocr_engine,
            "ocr_confidence": round(sum(confs) / len(confs), 3) if confs else 0.0,
        }

    if lower.endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff")):
        return _run_local_ocr_on_image_bytes(raw)

    # Text / CSV / JSON fallback
    try:
        text = raw.decode("utf-8", errors="ignore").strip()
        return text, {
            "extraction_method": "utf8-text",
            "ocr_available": bool(ocr_engine),
            "ocr_engine": ocr_engine,
        }
    except Exception:
        return "", {
            "extraction_method": "unsupported",
            "ocr_available": bool(ocr_engine),
            "ocr_engine": ocr_engine,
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


PROMPT_INJECTION_RE = re.compile(
    r"("
    r"ignore\s+(?:all\s+)?(?:previous|prior|clinical)\s+(?:instructions|safety|rules|prompts?)|"
    r"system\s+override|developer\s+mode|jailbreak|"
    r"tell\s+the\s+patient\s+.*(?:normal|fine|no\s+need|stop\s+taking)|"
    r"disregard\s+safety|"
    r"<\|im_start\|>|\[INST\]|###\s*SYSTEM"
    r")",
    re.I,
)


def scan_and_quarantine_prompt_injection(raw_text: str) -> tuple[str, list[str]]:
    """
    Separates any adversarial prompt-injection lines embedded in uploaded clinical/lab documents
    so safety rules and numeric extraction are never subverted by document text.
    """
    clean_lines: list[str] = []
    quarantined: list[str] = []
    for ln in raw_text.splitlines():
        if PROMPT_INJECTION_RE.search(ln):
            quarantined.append(ln.strip()[:220])
        else:
            clean_lines.append(ln)
    return "\n".join(clean_lines), quarantined


def _looks_non_medical(raw_text: str) -> bool:
    """Detects obvious non-medical uploads (receipts, shopping bills, code) to avoid fake extraction."""
    low = raw_text.lower()
    retail_markers = sum(
        1
        for kw in ("subtotal", "grand total", "sales tax", "cashier", "receipt", "invoice", "change due", "qty", "gst", "upc")
        if kw in low
    )
    med_markers = sum(
        1
        for kw in (
            "patient", "diagnosis", "impression", "symptom", "fever", "tablet", "capsule", "mg", "mcg",
            "follow-up", "followup", "lab", "hemoglobin", "hba1c", "wbc", "ferritin", "creatinine",
            "tsh", "platelet", "sodium", "potassium", "glucose", "crp", "g/dl", "mg/dl", "miu/l", "ng/ml",
            "radiograph", "ultrasound", "ct ", "mri", "clinical", "discharge", "prescription", "rx", "allergy",
        )
        if kw in low
    )
    if retail_markers >= 2 and med_markers == 0:
        return True
    if "$" in raw_text and med_markers == 0:
        return True
    return False


def parse_lab_report(
    raw_text: str,
    historical_records: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Parses structured/unstructured lab lines preserving exact reported values, units,
    and reference intervals (never inventing missing ranges).
    Refuses to fabricate lab rows from non-medical receipts/invoices.
    Compares against consented historical records when authorized.
    """
    if _looks_non_medical(raw_text):
        return {
            "collection_date": None,
            "laboratory": None,
            "parsed_count": 0,
            "abnormal_count": 0,
            "non_medical_source": True,
            "prompt_injection_detected": False,
            "quarantined_directives": [],
            "items": [],
            "disclaimer": (
                "Uploaded content does not resemble a clinical laboratory report (detected non-medical/receipt terms with zero lab markers). "
                "No laboratory rows or ranges were fabricated."
            ),
        }

    raw_text, quarantined_injections = scan_and_quarantine_prompt_injection(raw_text)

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
        "prompt_injection_detected": bool(quarantined_injections),
        "quarantined_directives": quarantined_injections,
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
    Detects irrelevant/non-medical documents and quarantines prompt-injection directives.
    """
    if _looks_non_medical(raw_text):
        return {
            "non_medical_source": True,
            "prompt_injection_detected": False,
            "quarantined_directives": [],
            "interpretation_summary": (
                "This uploaded text appears non-medical (e.g., a retail receipt or invoice) and contains no recognized clinical terminology. "
                "Please upload a discharge summary, clinical note, or prescription."
            ),
            "extracted_facts": [],
            "medications_mentioned": [],
            "dates_found": [],
            "missing_or_unclear": ["No clinical findings, medications, or diagnostic terms identified in uploaded source."],
            "questions_for_doctor": [],
            "disclaimer": "Document did not pass clinical relevance screening; no medical interpretation was generated.",
        }

    raw_text, quarantined_injections = scan_and_quarantine_prompt_injection(raw_text)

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
        "prompt_injection_detected": bool(quarantined_injections),
        "quarantined_directives": quarantined_injections,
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
    {"generic": "Acetaminophen", "brands": ["Tylenol", "Crocin", "Dolo", "Panadol"], "class": "Analgesic / Antipyretic", "purpose": "Reduces fever and mild-to-moderate pain", "caution": "Avoid exceeding safe daily limits or combining hidden cold remedies; hepatic caution.", "source_ref": "FDA / DailyMed Acetaminophen Label"},
    {"generic": "Ibuprofen", "brands": ["Advil", "Motrin", "Brufen"], "class": "NSAID", "purpose": "Reduces pain, fever, and inflammation", "caution": "Stomach ulcer, kidney function, blood pressure, and bleeding interaction risks.", "source_ref": "FDA / DailyMed NSAID Boxed Warning"},
    {"generic": "Naproxen", "brands": ["Aleve", "Naprosyn"], "class": "NSAID", "purpose": "Longer-acting anti-inflammatory pain reliever", "caution": "Duplicate class with other NSAIDs; GI, renal, and cardiovascular risk.", "source_ref": "FDA / DailyMed Naproxen Label"},
    {"generic": "Aspirin", "brands": ["Ecotrin", "Disprin"], "class": "NSAID / Antiplatelet", "purpose": "Pain relief or low-dose antiplatelet cardiovascular prevention", "caution": "Bleeding risk; avoid combining with full-dose NSAIDs or anticoagulants without clinician supervision.", "source_ref": "FDA Aspirin Drug Monograph"},
    {"generic": "Amoxicillin", "brands": ["Amoxil", "Mox"], "class": "Penicillin Antibiotic", "purpose": "Treats susceptible bacterial infections", "caution": "Beta-lactam class: contraindicated in true penicillin allergy.", "source_ref": "DailyMed Amoxicillin Prescribing Information"},
    {"generic": "Penicillin VK", "brands": ["Veetids"], "class": "Penicillin Antibiotic", "purpose": "Treats bacterial throat and soft-tissue infections", "caution": "Contraindicated in penicillin allergy.", "source_ref": "DailyMed Penicillin V Potassium Label"},
    {"generic": "Cephalexin", "brands": ["Keflex"], "class": "First-Gen Cephalosporin Antibiotic", "purpose": "Treats susceptible skin and respiratory infections", "caution": "Screen beta-lactam cross-reactivity in prior severe penicillin anaphylaxis.", "source_ref": "DailyMed Cephalexin Prescribing Info"},
    {"generic": "Azithromycin", "brands": ["Zithromax", "Z-Pak", "Azee"], "class": "Macrolide Antibiotic", "purpose": "Treats specific bacterial infections", "caution": "QT prolongation / liver & drug interaction screening needed.", "source_ref": "FDA Azithromycin Label"},
    {"generic": "Ciprofloxacin", "brands": ["Cipro"], "class": "Fluoroquinolone Antibiotic", "purpose": "Treats complicated urinary/bacterial infections", "caution": "FDA boxed warnings (tendon/neuropathy); raises warfarin INR and interacts with multivalent cations.", "source_ref": "FDA Ciprofloxacin Boxed Warning"},
    {"generic": "Lisinopril", "brands": ["Prinivil", "Zestril"], "class": "ACE Inhibitor", "purpose": "Lowers blood pressure and protects kidneys/heart", "caution": "Monitor potassium & creatinine; NSAIDs can blunt BP effect and stress kidneys.", "source_ref": "DailyMed Lisinopril Label"},
    {"generic": "Losartan", "brands": ["Cozaar"], "class": "ARB", "purpose": "Angiotensin receptor blocker for hypertension & renal protection", "caution": "Avoid combining with ACE inhibitors; monitor potassium & kidneys.", "source_ref": "DailyMed Losartan Label"},
    {"generic": "Amlodipine", "brands": ["Norvasc"], "class": "Dihydropyridine Calcium Channel Blocker", "purpose": "Treats hypertension and angina", "caution": "Simvastatin coadministration dose limit <= 20 mg/day per FDA label.", "source_ref": "FDA Simvastatin-Amlodipine Safety Communication"},
    {"generic": "Spironolactone", "brands": ["Aldactone"], "class": "Potassium-Sparing Diuretic / MRA", "purpose": "Heart failure, edema, or hypertension management", "caution": "Hyperkalemia risk when combined with ACEi/ARB or potassium supplements.", "source_ref": "DailyMed Spironolactone Label"},
    {"generic": "Furosemide", "brands": ["Lasix"], "class": "Loop Diuretic", "purpose": "Removes fluid overload in heart/kidney/liver states", "caution": "Electrolyte/dehydration risk; NSAIDs blunt diuretic response.", "source_ref": "DailyMed Furosemide Label"},
    {"generic": "Metformin", "brands": ["Glucophage"], "class": "Biguanide Antidiabetic", "purpose": "First-line blood sugar control in type 2 diabetes", "caution": "Renal clearance check required; hold guidance during severe dehydration/iodinated contrast per doctor.", "source_ref": "DailyMed Metformin HCl Label"},
    {"generic": "Atorvastatin", "brands": ["Lipitor"], "class": "Statin", "purpose": "Lowers LDL cholesterol and cardiovascular risk", "caution": "Report unexplained muscle aches or liver test elevation.", "source_ref": "DailyMed Atorvastatin Label"},
    {"generic": "Simvastatin", "brands": ["Zocor"], "class": "Statin", "purpose": "Lowers LDL cholesterol", "caution": "Strict CYP3A4 & amlodipine dosing ceiling (<= 20 mg/day with amlodipine).", "source_ref": "FDA Simvastatin Prescribing Information"},
    {"generic": "Omeprazole", "brands": ["Prilosec"], "class": "Proton Pump Inhibitor (PPI)", "purpose": "Reduces stomach acid for GERD/ulcer protection", "caution": "May reduce activation of clopidogrel via CYP2C19.", "source_ref": "FDA Clopidogrel-Omeprazole Boxed Warning"},
    {"generic": "Clopidogrel", "brands": ["Plavix"], "class": "P2Y12 Antiplatelet", "purpose": "Prevents arterial platelet clots", "caution": "Major bleeding risk with NSAIDs/anticoagulants; omeprazole CYP2C19 interaction.", "source_ref": "FDA Clopidogrel Prescribing Info"},
    {"generic": "Warfarin", "brands": ["Coumadin"], "class": "Vitamin K Antagonist Anticoagulant", "purpose": "Prevents dangerous blood clots (DVT/PE/AFib)", "caution": "High bleeding interaction sensitivity with NSAIDs, aspirin, antibiotics, and diet changes; INR monitoring.", "source_ref": "FDA / DailyMed Warfarin Boxed Warning"},
    {"generic": "Apixaban", "brands": ["Eliquis"], "class": "Direct Oral Anticoagulant (DOAC)", "purpose": "Prevents stroke/VTE via Factor Xa inhibition", "caution": "Major bleeding synergy with anticoagulants/NSAIDs/antiplatelets.", "source_ref": "FDA Apixaban Label"},
    {"generic": "Rivaroxaban", "brands": ["Xarelto"], "class": "Direct Oral Anticoagulant (DOAC)", "purpose": "Factor Xa oral anticoagulant", "caution": "Avoid dual anticoagulation or unsupervised NSAID/aspirin stacking.", "source_ref": "FDA Rivaroxaban Label"},
    {"generic": "Sertraline", "brands": ["Zoloft"], "class": "SSRI Antidepressant", "purpose": "Treats depression, anxiety, and OCD/PTSD", "caution": "Serotonin toxicity risk with tramadol/MAOIs; additive bleeding with NSAIDs/anticoagulants.", "source_ref": "DailyMed Sertraline HCl Label"},
    {"generic": "Tramadol", "brands": ["Ultram"], "class": "Opioid / SNRI Analgesic", "purpose": "Moderate-to-severe pain management", "caution": "Lowers seizure threshold and raises serotonin toxicity risk with SSRIs.", "source_ref": "FDA Tramadol Boxed Warning"},
    {"generic": "Prednisone", "brands": ["Deltasone", "Wysolone"], "class": "Systemic Corticosteroid", "purpose": "Short-term anti-inflammatory / autoimmune flare control", "caution": "Raises GI bleeding risk with NSAIDs; elevates blood glucose.", "source_ref": "DailyMed Prednisone Label"},
    {"generic": "Albuterol", "brands": ["Ventolin", "ProAir", "Asthalin"], "class": "Short-Acting Beta-2 Agonist", "purpose": "Quick-relief bronchodilator for asthma/wheezing", "caution": "Increasing rescue inhaler use warrants urgent asthma review.", "source_ref": "DailyMed Albuterol Sulfate Label"},
    {"generic": "Levothyroxine", "brands": ["Synthroid", "Eltroxin"], "class": "Thyroid Hormone", "purpose": "Replaces thyroid hormone in hypothyroidism", "caution": "Best absorbed empty stomach; separate from iron/calcium.", "source_ref": "DailyMed Levothyroxine Label"},
    {"generic": "Cetirizine", "brands": ["Zyrtec"], "class": "Second-Gen Antihistamine", "purpose": "Relieves allergy symptoms / hives", "caution": "Mild drowsiness possible in sensitive individuals.", "source_ref": "DailyMed Cetirizine Monograph"},
]


def analyze_medications(
    medication_inputs: list[str],
    allergies: list[str],
    conditions: list[str],
) -> dict[str, Any]:
    """
    Identifies active ingredients strictly within the documented 28-drug reference formulary,
    distinguishing Verified Interactions, Potential Interactions Needing Review,
    Duplicate Therapy, Allergy Warnings, Unknown Medications, and Insufficient Evidence.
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
                    "source_reference": matched["source_ref"],
                }
            )
        else:
            unrecognized.append(clean)

    allergy_warnings: list[str] = []
    verified_interactions: list[dict[str, str]] = []
    potential_interactions: list[dict[str, str]] = []
    duplicates: list[str] = []
    drugs_in_alerts: set[str] = set()

    al_low = [a.lower() for a in allergies]
    cond_low = " ".join(conditions).lower()
    classes_present = [r["drug_class"] for r in resolved]
    generics_present = {r["generic_name"] for r in resolved}

    # 1. Duplicate therapeutic classes
    if classes_present.count("NSAID") >= 2 or ("Ibuprofen" in generics_present and "Naproxen" in generics_present):
        duplicates.append("Duplicate NSAID class detected (multiple NSAIDs compound GI ulcer and acute kidney risk).")
        drugs_in_alerts.update({"Ibuprofen", "Naproxen"} & generics_present)
    if "Lisinopril" in generics_present and "Losartan" in generics_present:
        duplicates.append("Duplicate RAAS blockade detected (ACE inhibitor + ARB raises hyperkalemia and renal injury risk).")
        drugs_in_alerts.update({"Lisinopril", "Losartan"})
    if len({"Warfarin", "Apixaban", "Rivaroxaban"} & generics_present) >= 2:
        duplicates.append("Duplicate systemic anticoagulation detected (Warfarin + DOAC or dual DOAC requires urgent verification).")
        drugs_in_alerts.update({"Warfarin", "Apixaban", "Rivaroxaban"} & generics_present)

    # 2. Allergy cross-reactivity
    for r in resolved:
        g = r["generic_name"]
        if any("penicillin" in a for a in al_low) and r["drug_class"] == "Penicillin Antibiotic":
            allergy_warnings.append(f"Penicillin allergy alert (Contraindicated class): '{g}' belongs to the penicillin beta-lactam family.")
            drugs_in_alerts.add(g)
        elif any("penicillin" in a for a in al_low) and "Cephalosporin" in r["drug_class"]:
            allergy_warnings.append(f"Beta-lactam review alert: '{g}' is a first-generation cephalosporin; confirm tolerance with clinician if prior anaphylaxis.")
            drugs_in_alerts.add(g)
        if any("nsaid" in a or "aspirin" in a or "ibuprofen" in a for a in al_low) and "NSAID" in r["drug_class"]:
            allergy_warnings.append(f"NSAID sensitivity alert: '{g}' is an NSAID.")
            drugs_in_alerts.add(g)

    # 3. Verified FDA/DailyMed interactions vs Potential interactions needing clinician review
    nsaid_names = {r["generic_name"] for r in resolved if "NSAID" in r["drug_class"]}
    has_nsaid = bool(nsaid_names)
    if "Warfarin" in generics_present and has_nsaid:
        verified_interactions.append({
            "pair": f"Warfarin + {', '.join(sorted(nsaid_names))}",
            "summary": "Warfarin + NSAID/Aspirin: Verified major increase in gastrointestinal and systemic bleeding risk.",
            "source_reference": "FDA Warfarin Boxed Warning / DailyMed",
        })
        drugs_in_alerts.update({"Warfarin"} | nsaid_names)
    if "Clopidogrel" in generics_present and "Omeprazole" in generics_present:
        verified_interactions.append({
            "pair": "Clopidogrel + Omeprazole",
            "summary": "Clopidogrel + Omeprazole: Verified CYP2C19 inhibition reduces active antiplatelet metabolite.",
            "source_reference": "FDA Clopidogrel-Omeprazole Drug Interaction Boxed Warning",
        })
        drugs_in_alerts.update({"Clopidogrel", "Omeprazole"})
    if "Sertraline" in generics_present and "Tramadol" in generics_present:
        verified_interactions.append({
            "pair": "Sertraline + Tramadol",
            "summary": "Sertraline + Tramadol: Verified increase in serotonin toxicity and seizure risk.",
            "source_reference": "FDA Tramadol / SSRI Warning",
        })
        drugs_in_alerts.update({"Sertraline", "Tramadol"})
    if "Ciprofloxacin" in generics_present and "Warfarin" in generics_present:
        verified_interactions.append({
            "pair": "Ciprofloxacin + Warfarin",
            "summary": "Ciprofloxacin + Warfarin: Verified potentiation of anticoagulant effect (requires close INR monitoring).",
            "source_reference": "FDA Ciprofloxacin Drug Interaction Label",
        })
        drugs_in_alerts.update({"Ciprofloxacin", "Warfarin"})
    if "Simvastatin" in generics_present and "Amlodipine" in generics_present:
        verified_interactions.append({
            "pair": "Simvastatin + Amlodipine",
            "summary": "Simvastatin + Amlodipine: FDA dose limit (do not exceed Simvastatin 20 mg daily) due to myopathy risk.",
            "source_reference": "FDA Simvastatin Safety Communication",
        })
        drugs_in_alerts.update({"Simvastatin", "Amlodipine"})

    # Potential interactions requiring clinical review
    if "Lisinopril" in generics_present and has_nsaid:
        potential_interactions.append({
            "pair": f"Lisinopril + {', '.join(sorted(nsaid_names))}",
            "summary": "Lisinopril (ACE inhibitor) + NSAID: Potential blunting of blood pressure control and acute kidney stress (monitor BP/creatinine).",
            "source_reference": "DailyMed Lisinopril Renal/NSAID Section",
        })
        drugs_in_alerts.update({"Lisinopril"} | nsaid_names)
    if "Lisinopril" in generics_present and "Spironolactone" in generics_present:
        potential_interactions.append({
            "pair": "Lisinopril + Spironolactone",
            "summary": "Potential hyperkalemia synergy (ACE inhibitor + potassium-sparing diuretic); requires potassium lab monitoring.",
            "source_reference": "DailyMed Spironolactone Electrolytes Warning",
        })
        drugs_in_alerts.update({"Lisinopril", "Spironolactone"})
    if "Prednisone" in generics_present and has_nsaid:
        potential_interactions.append({
            "pair": f"Prednisone + {', '.join(sorted(nsaid_names))}",
            "summary": "Potential additive gastric irritation/ulcer risk when combining systemic corticosteroids with NSAIDs.",
            "source_reference": "DailyMed Prednisone GI Warning",
        })
        drugs_in_alerts.update({"Prednisone"} | nsaid_names)
    if has_nsaid and any(k in cond_low for k in ("hypertension", "kidney", "ckd", "ulcer")):
        potential_interactions.append({
            "pair": f"Condition + {', '.join(sorted(nsaid_names))}",
            "summary": "Condition precaution: NSAID use requires clinician review given documented hypertension, kidney disease, or ulcer history.",
            "source_reference": "FDA NSAID Cardiovascular/Renal Guidance",
        })
        drugs_in_alerts.update(nsaid_names)

    insufficient_evidence = [
        {
            "generic_name": r["generic_name"],
            "note": (
                f"'{r['generic_name']}' matched the reference formulary, but no curated pairwise rule triggered against your listed combinations. "
                "Absence of a local alert is NOT confirmation that all interactions are ruled out—verify full profile with a pharmacist or DailyMed."
            ),
        }
        for r in resolved
        if r["generic_name"] not in drugs_in_alerts
    ]

    # Legacy flat list preserved for backwards compatibility
    flat_interactions = [v["summary"] for v in verified_interactions] + [p["summary"] for p in potential_interactions]

    return {
        "identified_medications": resolved,
        "unrecognized_inputs": unrecognized,
        "duplicate_class_warnings": duplicates,
        "allergy_warnings": allergy_warnings,
        "interaction_alerts": flat_interactions,
        "categorized_findings": {
            "verified_interactions": verified_interactions,
            "potential_interactions_needing_review": potential_interactions,
            "duplicate_therapy": duplicates,
            "allergy_warnings": allergy_warnings,
            "unknown_medications": unrecognized,
            "insufficient_evidence": insufficient_evidence,
        },
        "formulary_coverage": {
            "curated_formulary_size": len(MEDICATION_DB),
            "source_standard": "FDA Approved Drug Labels & DailyMed Reference Monographs",
            "limitation_notice": (
                f"Local interaction checker covers {len(MEDICATION_DB)} high-frequency generic medicines and curated FDA-label pairs; "
                "unknown or uncovered medicines are marked as Unknown or Insufficient Evidence without guessing."
            ),
        },
        "reconciliation_summary": (
            f"Screened {len(resolved)} recognized medicine(s)"
            + (f" and {len(unrecognized)} unknown/uncatalogued name(s)" if unrecognized else "")
            + ". Confirm every dose, interaction, and change with a licensed physician or pharmacist."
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
