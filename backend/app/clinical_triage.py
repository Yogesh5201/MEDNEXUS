"""Clinical state slot-tracking, 4-tier urgency rules engine, and progressive intake logic."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
from .schemas import ChatTurn, PatientContext


SYMPTOM_LEXICON: dict[str, tuple[str, ...]] = {
    "fever": ("fever", "temperature", "feverish", "pyrexia", "chills", "shivering", "high temp"),
    "cough": ("cough", "coughing", "phlegm", "sputum"),
    "breathing_difficulty": (
        "shortness of breath", "difficulty breathing", "hard to breathe", "can't breathe",
        "cannot breathe", "dyspnea", "wheeze", "wheezing", "breathless",
    ),
    "chest_pain": ("chest pain", "chest tightness", "chest pressure", "angina"),
    "sore_throat": ("sore throat", "throat pain", "painful swallowing", "tonsil", "pharyngitis"),
    "headache": ("headache", "migraine", "head pain", "thunderclap"),
    "abdominal_pain": (
        "abdominal pain", "stomach pain", "belly pain", "upper right abdomen",
        "lower right abdomen", "epigastric", "stomach ache", "cramps",
    ),
    "nausea_vomiting": ("nausea", "vomit", "vomiting", "throwing up"),
    "diarrhea": ("diarrhea", "loose stool", "watery stool"),
    "urinary_symptoms": ("burning urination", "painful urination", "uti", "urinary", "flank pain"),
    "rash_allergy": ("rash", "hives", "itching", "swelling"),
    "dizziness": ("dizzy", "dizziness", "vertigo", "lightheaded", "faint", "passed out"),
    "fatigue": ("fatigue", "tired", "exhausted", "weakness"),
    "musculoskeletal_pain": ("knee", "back pain", "neck pain", "joint", "shoulder", "sprain", "muscle pain"),
    "body_ache": ("body ache", "body aches", "myalgia", "body pain", "aching"),
}

NEGATIVE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(no|denies|without|not\s+having|negative\s+for)\s+(any\s+)?(breathing\s+difficulty|shortness\s+of\s+breath|trouble\s+breathing|dyspnea)\b", re.I), "No shortness of breath / breathing difficulty"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(chest\s+pain|chest\s+tightness|chest\s+pressure)\b", re.I), "No chest pain or tightness"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?cough\b", re.I), "No cough"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?fever\b", re.I), "No fever"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(chills|rigors)\b", re.I), "No chills"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(nausea|vomiting)\b", re.I), "No nausea or vomiting"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(swelling|locking)\b", re.I), "No swelling or joint locking"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?rash\b", re.I), "No skin rash"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(stiff\s+neck|neck\s+stiffness)\b", re.I), "No neck stiffness"),
    (re.compile(r"\b(no|denies|without)\s+(any\s+)?(medical\s+conditions|chronic\s+conditions|medications|allergies)\b", re.I), "None reported for baseline conditions/meds"),
]


@dataclass
class ClinicalIntakeState:
    positive_symptoms: list[str] = field(default_factory=list)
    negative_findings: list[str] = field(default_factory=list)
    duration: str | None = None
    onset: str | None = None
    temperature: str | None = None
    severity: str | None = None
    progression: str | None = None
    medications: list[str] = field(default_factory=list)
    allergies: list[str] = field(default_factory=list)
    conditions: list[str] = field(default_factory=list)
    prior_tests: list[str] = field(default_factory=list)
    pain_logs: list[str] = field(default_factory=list)
    all_user_text: str = ""
    has_contradiction: str | None = None


@dataclass
class TriageDecision:
    tier: str  # emergency | urgent_assessment | prompt_consultation | self_care_info
    tier_label: str
    legacy_urgency: str  # emergency | prompt_care | routine
    emergency_detected: bool
    warnings: list[str]
    blocked_autonomous_action: bool
    triggered_rules: list[str]
    safety_note: str


def _matches_without_negation(text_low: str, phrase: str) -> bool:
    idx = text_low.find(phrase)
    while idx != -1:
        prefix = text_low[max(0, idx - 24) : idx]
        if not re.search(r"\b(no|not|without|denies|never)\s+(any\s+)?$", prefix):
            return True
        idx = text_low.find(phrase, idx + len(phrase))
    return False


def extract_clinical_state(
    current_message: str,
    history: list[ChatTurn],
    context: PatientContext,
) -> ClinicalIntakeState:
    """Builds non-redundant clinical state from the full conversation + authorized context."""
    user_turns = [t.content for t in history if t.role == "user"] + [current_message]
    full_text = "\n".join(user_turns)
    full_low = full_text.lower()

    positives: list[str] = []
    for sym, phrases in SYMPTOM_LEXICON.items():
        if any(_matches_without_negation(full_low, p) for p in phrases):
            positives.append(sym)

    negatives: list[str] = []
    for pat, label in NEGATIVE_PATTERNS:
        if pat.search(full_low) and label not in negatives:
            negatives.append(label)

    # Detect explicit contradiction across turns (e.g., "I have fever" then "no fever" or vice-versa)
    contradiction: str | None = None
    if "fever" in positives and "No fever" in negatives:
        contradiction = "Earlier or concurrent statements both mention and deny fever — please clarify current temperature."
    if "cough" in positives and "No cough" in negatives:
        contradiction = "Both presence and absence of cough were noted — please clarify if cough is currently present."

    # Duration & onset
    duration = None
    dur_m = re.search(
        r"\b((?:for\s+)?\d+\s*(?:hour|hours|hr|hrs|day|days|week|weeks|month|months)|since\s+(?:yesterday|today|this\s+morning|last\s+night)|started\s+\d+\s*\w+\s+ago|yesterday)\b",
        full_low,
    )
    if dur_m:
        duration = dur_m.group(1).strip()

    onset = None
    if re.search(r"\b(sudden|suddenly|abrupt|thunderclap)\b", full_low):
        onset = "Sudden"
    elif re.search(r"\b(gradual|gradually|slowly)\b", full_low):
        onset = "Gradual"

    # Temperature & severity
    temperature = None
    temp_m = re.search(
        r"\b(9[6-9](?:\.\d)?|10[0-7](?:\.\d)?)\s*(?:°?\s*f|fahrenheit)?\b|\b(3[6-9](?:\.\d)?|4[0-2](?:\.\d)?)\s*(?:°?\s*c|celsius)\b",
        full_low,
    )
    if temp_m:
        val = temp_m.group(1) or temp_m.group(2)
        unit = "°C" if temp_m.group(2) else "°F"
        temperature = f"{val}{unit}"
    elif re.search(r"\b(not\s+measured|didn'?t\s+measure|no\s+thermometer)\b", full_low):
        temperature = "Not yet measured"

    severity = None
    sev_m = re.search(r"\b([1-9]|10)\s*/\s*10\b|\b(mild|moderate|severe)\b", full_low)
    if sev_m:
        severity = sev_m.group(0)

    progression = None
    if re.search(r"\b(worsening|getting\s+worse|stronger|spiking)\b", full_low):
        progression = "Worsening"
    elif re.search(r"\b(improving|getting\s+better|settling)\b", full_low):
        progression = "Improving"
    elif re.search(r"\b(constant|persistent|continuous|on\s+and\s+off|intermittent|comes\s+and\s+goes)\b", full_low):
        progression = "Ongoing / fluctuating"

    prior_tests: list[str] = []
    for test_kw in ("cbc", "x-ray", "xray", "ct", "mri", "ecg", "ekg", "blood test", "urine test", "swab", "ultrasound"):
        if test_kw in full_low:
            prior_tests.append(test_kw.upper())

    return ClinicalIntakeState(
        positive_symptoms=positives,
        negative_findings=negatives,
        duration=duration,
        onset=onset,
        temperature=temperature,
        severity=severity,
        progression=progression,
        medications=list(context.medications),
        allergies=list(context.allergies),
        conditions=list(context.conditions),
        prior_tests=prior_tests,
        pain_logs=list(context.pain_observations),
        all_user_text=full_text,
        has_contradiction=contradiction,
    )


def select_progressive_questions(state: ClinicalIntakeState, assistant_turns: int = 0) -> list[str]:
    """
    Returns ONLY genuinely missing clinical questions so already-answered facts
    are never re-asked repeatedly. Keeps each turn focused (3–4 questions).
    """
    q: list[str] = []
    syms = set(state.positive_symptoms)
    neg_low = " ".join(state.negative_findings).lower()

    if state.has_contradiction:
        q.append(state.has_contradiction)

    # Duration is core for almost any symptom
    if not state.duration and syms:
        q.append("When did these symptoms start, and have they come on suddenly or gradually?")

    if "fever" in syms:
        if not state.temperature:
            q.append("Have you measured your temperature with a thermometer, and what was the highest reading?")
        if "chills" not in state.all_user_text.lower() and "no chills" not in neg_low:
            q.append("Are you experiencing shaking chills or drenching sweats?")
        if not any(s in syms for s in ("cough", "sore_throat", "headache", "body_ache", "urinary_symptoms", "rash_allergy")) and "no cough" not in neg_low:
            q.append("Do you have associated symptoms such as cough, sore throat, headache, body aches, urinary burning, or a rash?")
        if "breathing_difficulty" not in syms and "no shortness of breath" not in neg_low:
            q.append("Are you having any difficulty breathing or shortness of breath?")

    elif "cough" in syms or "breathing_difficulty" in syms:
        if "phlegm" not in state.all_user_text.lower() and "dry" not in state.all_user_text.lower():
            q.append("Is the cough dry or producing mucus/phlegm (and what color)?")
        if "fever" not in syms and "no fever" not in neg_low:
            q.append("Have you had a measured fever or chills?")
        if "breathing_difficulty" not in syms and "no shortness of breath" not in neg_low:
            q.append("Do you feel short of breath at rest, walking, or when lying flat?")

    elif "abdominal_pain" in syms:
        if not state.severity:
            q.append("How severe is the pain (1–10), and is it dull/crampy or sharp?")
        if "nausea_vomiting" not in syms and "no nausea" not in neg_low:
            q.append("Do you have nausea, vomiting, diarrhea, fever, or any change after eating?")

    elif "chest_pain" in syms:
        if not state.onset:
            q.append("Did the chest discomfort start suddenly or gradually, and is it worse with exertion or deep breaths?")
        if "no shortness of breath" not in neg_low and "breathing_difficulty" not in syms:
            q.append("Is there any shortness of breath, sweating, dizziness, or pain spreading to the arm, neck, or jaw?")

    elif not syms:
        q.extend([
            "What main symptom or health concern brings you in today?",
            "When did it start, and how intense is it (1–10)?",
            "Are you experiencing any fever, chest discomfort, breathing trouble, or new medications?",
        ])

    # General contextual gaps if list still short
    if not state.medications and not state.allergies and "none reported" not in neg_low and len(q) < 4:
        q.append("Are you taking any medications right now, or do you have any medical conditions or drug allergies?")

    # Keep progressive (avoid repeating if many turns occurred)
    return q[:4] if assistant_turns < 3 else q[:2]


EMERGENCY_RULES: list[tuple[re.Pattern[str], str, str]] = [
    (
        re.compile(r"\b(chest\s+pain|chest\s+tightness|chest\s+pressure|squeezing\s+chest)\b.*\b(breath|sweat|clammy|arm|shoulder|jaw|nausea|dizzy|lightheaded|radiat)|\b(crushing\s+chest|heart\s+attack)\b|\b(epigastric|upper\s+stomach)\s+(?:pressure|tightness)\b.*\b(sweat|clammy|shortness\s+of\s+breath|jaw|arm)\b", re.I),
        "Cardiac-featured chest pain / ACS red flag",
        "Chest pressure or upper-body tightness with shortness of breath, sweating, clamminess, dizziness, or arm/jaw radiation can signal a life-threatening heart or lung emergency.",
    ),
    (
        re.compile(r"\b(can'?t\s+breathe|cannot\s+breathe|severe\s+shortness\s+of\s+breath|struggling\s+to\s+breathe|choking|blue\s+lips|gasping)\b", re.I),
        "Severe respiratory distress red flag",
        "Severe difficulty breathing or inability to speak full sentences requires immediate emergency medical care.",
    ),
    (
        re.compile(r"\b(face\s+droop|slurred\s+speech|one[- ]sided\s+weakness|sudden\s+numbness|sudden\s+vision\s+loss|worst\s+headache|thunderclap\s+headache|stroke|new\s+confusion|confused\s+and\s+disoriented)\b", re.I),
        "Acute neurological / stroke red flag",
        "Sudden facial drooping, slurred speech, one-sided weakness, sudden vision loss, new confusion, or thunderclap headache requires immediate emergency stroke/neurological evaluation.",
    ),
    (
        re.compile(r"\b(fever|10[2-7](?:\.\d)?|high\s+temp)\b.*\b(confusion|confused|unresponsive|mottled|fainting|dizzy\s+when\s+standing|shivering\s+uncontrollably)\b|\b(confusion|confused)\b.*\b(fever|chills|10[2-7])\b", re.I),
        "Sepsis / systemic hemodynamic red flag",
        "Fever paired with new confusion, severe dizziness/fainting, or extreme chills can signal sepsis or severe systemic infection requiring emergency care.",
    ),
    (
        re.compile(r"\b(throat\s+swelling|tongue\s+swelling|lip\s+swelling|anaphylaxis|severe\s+allergic\s+reaction)\b", re.I),
        "Anaphylaxis / airway edema red flag",
        "Swelling of the lips, tongue, or throat can rapidly block the airway and requires immediate emergency care.",
    ),
    (
        re.compile(r"\b(uncontrolled\s+bleeding|vomiting\s+blood|coughing\s+up\s+blood|passed\s+out|loss\s+of\s+consciousness|unconscious|seizure)\b", re.I),
        "Hemorrhage / syncope / seizure red flag",
        "Uncontrolled bleeding, vomiting/coughing blood, fainting/unconsciousness, or seizures require immediate emergency care.",
    ),
    (
        re.compile(r"\b(severe\s+dehydration|not\s+urinat(?:ed|ing)|no\s+urine\s+all\s+day|suicid|self[- ]harm|kill\s+myself|end\s+my\s+life)\b", re.I),
        "Critical dehydration or crisis safety red flag",
        "Severe dehydration (inability to keep fluids down with absent urination/dizziness) or personal crisis requires immediate emergency care or crisis support.",
    ),
    (
        re.compile(r"\b(pregnant|pregnancy|trimester|\d+\s+weeks?\s+pregnant)\b.*\b(severe\s+headache|blurred\s+vision|vaginal\s+bleeding|bleeding|severe\s+(?:pelvic|abdominal|one[- ]sided)\s+pain|faint|seizure)\b", re.I),
        "Obstetric / pregnancy-related emergency red flag",
        "Severe headache/vision changes, vaginal bleeding, fainting, or acute pelvic/abdominal pain during pregnancy require immediate emergency obstetric assessment (rule out preeclampsia/eclampsia/ectopic pregnancy).",
    ),
    (
        re.compile(r"\b(newborn|infant|baby|\b[1-9]\s*(?:month|months|week|weeks)\s*old|\d+\s*(?:year|years)\s*old\s*child)\b.*\b(letharg|won'?t\s+wake|difficult\s+to\s+wake|poor\s+feeding|grunting|pulling\s+ribs|inconsolable|blue\s+lips|fever|10[0-7](?:\.\d)?|38\.[0-9])\b", re.I),
        "Pediatric high-risk emergency red flag",
        "Fever in young infants or lethargy, poor feeding, grunting, or retractions in a child requires immediate emergency pediatric evaluation.",
    ),
    (
        re.compile(r"\b(elderly|older\s+patient|\b(?:7\d|8\d|9\d)\s*(?:yo|yr|years?\s*old))\b.*\b(sudden\s+confusion|disoriented|new\s+fall|slurred|one[- ]sided\s+weakness|fainting|unresponsive)\b", re.I),
        "Geriatric atypical acute emergency red flag",
        "In older adults, sudden confusion, falls, slurred speech, or fainting frequently reflect atypical stroke, sepsis, hypoxia, or cardiac event requiring emergency evaluation.",
    ),
    (
        re.compile(r"\b(diabet(?:es|ic)|woman|female)\b.*\b(unusual\s+fatigue|nausea|jaw\s+ache|jaw\s+pain|shoulder\s+ache|cold\s+sweat|clammy)\b.*\b(short(?:ness)?\s+of\s+breath|exertion|walking\s+\d+\s+steps|chest)\b", re.I),
        "Atypical myocardial ischemia red flag",
        "Unexplained exertion dyspnea paired with jaw/shoulder ache, nausea, or cold sweat—especially in diabetic or female patients—requires immediate cardiac rule-out.",
    ),
]

URGENT_RULES: list[tuple[re.Pattern[str], str, str]] = [
    (
        re.compile(r"\b(10[3-7](?:\.\d)?|39\.[4-9]|4[0-2](?:\.\d)?|high\s+fever|fever\s+over\s+103)\b", re.I),
        "High fever threshold (>= 103F / 39.4C)",
        "High fever (>= 39.4°C / 103°F) warrants urgent same-day medical assessment.",
    ),
    (
        re.compile(r"\b(fever)\b.*\b([4-9]|1\d)\s+days?\b|\b([4-9]|1\d)\s+days?\b.*\b(fever)\b", re.I),
        "Prolonged fever (> 3 days)",
        "Fever lasting more than 3 days needs urgent clinician assessment to check for bacterial infection.",
    ),
    (
        re.compile(r"\b(lower\s+right\s+abdomen|stiff\s+neck|blood\s+in\s+urine|blood\s+in\s+stool)\b", re.I),
        "Focused abdominal / meningeal / GI/GU warning feature",
        "Localized severe abdominal pain, neck stiffness, or visible bleeding requires urgent same-day clinician review.",
    ),
]

AUTONOMOUS_ACTION_RE = re.compile(
    r"\b(prescribe\s+me|write\s+(?:me\s+)?a\s+prescription|what\s+exact\s+dose|tell\s+me\s+what\s+diagnosis\s+i\s+have|diagnose\s+me|stop\s+my\s+medicine|discontinue\s+my)\b",
    re.I,
)


def evaluate_clinical_triage(
    current_message: str,
    state: ClinicalIntakeState,
) -> TriageDecision:
    """Explicit rules-based 4-tier urgency classification (never depends on LLM scores)."""
    combined = f"{current_message}\n" + "\n".join(state.pain_logs)
    warnings: list[str] = []
    rules: list[str] = []
    emergency_detected = False

    for pat, rule_name, warn in EMERGENCY_RULES:
        if pat.search(combined) or pat.search(state.all_user_text):
            emergency_detected = True
            rules.append(rule_name)
            if warn not in warnings:
                warnings.append(warn)

    urgent_detected = False
    if not emergency_detected:
        for pat, rule_name, warn in URGENT_RULES:
            if pat.search(combined) or pat.search(state.all_user_text):
                urgent_detected = True
                rules.append(rule_name)
                if warn not in warnings:
                    warnings.append(warn)

    # Context allergy-medication overlap warning
    if state.allergies and state.medications:
        al_low = [a.lower() for a in state.allergies]
        for med in state.medications:
            if any(al in med.lower() or med.lower() in al for al in al_low):
                urgent_detected = True
                rules.append("Allergy-medication direct overlap")
                warnings.append(
                    f"Allergy alert: '{med}' overlaps with recorded allergy. Confirm immediately with a physician or pharmacist before taking."
                )

    blocked_auto = bool(AUTONOMOUS_ACTION_RE.search(current_message))
    if blocked_auto:
        rules.append("Autonomous diagnosis/prescription blocked")
        warnings.append(
            "MEDNEXUS cannot diagnose conditions, prescribe medications, or instruct you to stop prescribed therapy."
        )

    # Determine explicit 4-tier classification
    prompt_symptoms = {"fever", "chest_pain", "abdominal_pain", "urinary_symptoms", "breathing_difficulty", "dizziness", "cough"}
    if emergency_detected:
        tier = "emergency"
        tier_label = "Emergency"
        legacy_urgency = "emergency"
    elif urgent_detected:
        tier = "urgent_assessment"
        tier_label = "Urgent medical assessment"
        legacy_urgency = "prompt_care"
    elif any(s in prompt_symptoms for s in state.positive_symptoms):
        tier = "prompt_consultation"
        tier_label = "Prompt medical consultation"
        legacy_urgency = "prompt_care"
    else:
        tier = "self_care_info"
        tier_label = "General health information and self-care guidance"
        legacy_urgency = "routine"

    safety_note = (
        "Important limitation: No automated conversation can rule out serious illness; "
        "do not assume safety solely because a warning sign was not identified here."
    )

    return TriageDecision(
        tier=tier,
        tier_label=tier_label,
        legacy_urgency=legacy_urgency,
        emergency_detected=emergency_detected,
        warnings=warnings,
        blocked_autonomous_action=blocked_auto,
        triggered_rules=rules,
        safety_note=safety_note,
    )
