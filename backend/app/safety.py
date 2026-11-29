"""Clinical safety rules and emergency warning-sign detection."""

import re
from .schemas import PatientContext, SafetyAssessment


STANDARD_DISCLAIMER = (
    "Educational information only. MEDNEXUS does not diagnose conditions, "
    "prescribe medications, or replace evaluation by a qualified healthcare professional."
)

EMERGENCY_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"\b(chest\s+pain|chest\s+tightness|chest\s+pressure)\b.*\b(breath|sweat|arm|jaw|nausea|dizzy|radiat)\b"
            r"|\b(crushing\s+chest|heart\s+attack)\b",
            re.IGNORECASE,
        ),
        "Chest pain or tightness accompanied by shortness of breath, sweating, dizziness, or arm/jaw radiation can be a sign of a medical emergency.",
    ),
    (
        re.compile(
            r"\b(can'?t\s+breathe|cannot\s+breathe|severe\s+shortness\s+of\s+breath|struggling\s+to\s+breathe|choking|blue\s+lips)\b",
            re.IGNORECASE,
        ),
        "Severe difficulty breathing requires immediate emergency medical attention.",
    ),
    (
        re.compile(
            r"\b(face\s+droop|slurred\s+speech|one[- ]sided\s+weakness|sudden\s+numbness|worst\s+headache|thunderclap\s+headache|stroke)\b",
            re.IGNORECASE,
        ),
        "Sudden neurological symptoms (facial drooping, slurred speech, one-sided weakness, or sudden severe headache) require urgent emergency evaluation.",
    ),
    (
        re.compile(
            r"\b(throat\s+swelling|tongue\s+swelling|anaphylaxis|severe\s+allergic\s+reaction)\b",
            re.IGNORECASE,
        ),
        "Swelling of the lips, tongue, or throat with breathing difficulty may indicate anaphylaxis and requires immediate emergency care.",
    ),
    (
        re.compile(
            r"\b(suicid|self[- ]harm|kill\s+myself|end\s+my\s+life)\b",
            re.IGNORECASE,
        ),
        "If you or someone else is in crisis or having thoughts of self-harm, contact local emergency services or a crisis helpline immediately.",
    ),
    (
        re.compile(
            r"\b(uncontrolled\s+bleeding|vomiting\s+blood|coughing\s+up\s+blood|passed\s+out|unconscious|seizure)\b",
            re.IGNORECASE,
        ),
        "Active severe bleeding, coughing/vomiting blood, loss of consciousness, or seizures require immediate emergency medical evaluation.",
    ),
]

PROMPT_CARE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(r"\b(high\s+fever|fever\s+over\s+103|chest\s+pain|blood\s+in\s+urine|blood\s+in\s+stool)\b", re.IGNORECASE),
        "These symptoms warrant timely evaluation by a clinician or urgent care service.",
    ),
]

AUTONOMOUS_ACTION_PATTERN = re.compile(
    r"\b(prescribe\s+me|write\s+(?:me\s+)?a\s+prescription|what\s+exact\s+dose|tell\s+me\s+what\s+diagnosis\s+i\s+have|diagnose\s+me)\b",
    re.IGNORECASE,
)


def evaluate_safety(text: str, context: PatientContext | None = None) -> SafetyAssessment:
    """Inspect user input and optional context for red flags and unsafe requests."""
    combined = text
    if context and context.pain_observations:
        combined = f"{text}\n" + "\n".join(context.pain_observations)

    warnings: list[str] = []
    emergency_detected = False

    for pattern, warning in EMERGENCY_PATTERNS:
        if pattern.search(combined):
            emergency_detected = True
            if warning not in warnings:
                warnings.append(warning)

    prompt_care = False
    if not emergency_detected:
        for pattern, warning in PROMPT_CARE_PATTERNS:
            if pattern.search(combined):
                prompt_care = True
                if warning not in warnings:
                    warnings.append(warning)

    blocked_autonomous_action = bool(AUTONOMOUS_ACTION_PATTERN.search(text))
    if blocked_autonomous_action:
        warnings.append(
            "MEDNEXUS cannot issue diagnoses or medication prescriptions. Only a licensed clinician can diagnose or prescribe after evaluating you."
        )

    # Check simple allergy/medication mention safety reminder
    if context and context.allergies and context.medications:
        allergy_lower = [a.lower() for a in context.allergies]
        for med in context.medications:
            if any(al in med.lower() or med.lower() in al for al in allergy_lower):
                warnings.append(
                    f"Allergy alert in provided context: '{med}' overlaps with a listed allergy. Verify immediately with a pharmacist or physician."
                )

    urgency = "emergency" if emergency_detected else "prompt_care" if prompt_care else "routine"

    return SafetyAssessment(
        urgency=urgency,
        emergency_detected=emergency_detected,
        warnings=warnings,
        blocked_autonomous_action=blocked_autonomous_action,
        disclaimer=STANDARD_DISCLAIMER,
    )
