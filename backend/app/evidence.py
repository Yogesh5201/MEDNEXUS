"""Local zero-cost biomedical and anatomical evidence retrieval."""

from dataclasses import dataclass
import re
from .schemas import EvidenceCitation


@dataclass(frozen=True)
class KnowledgeDocument:
    id: str
    title: str
    source: str
    keywords: tuple[str, ...]
    summary: str
    public_guidance: str
    professional_notes: str
    differential_considerations: tuple[str, ...]
    questions_for_doctor: tuple[str, ...]


LOCAL_CORPUS: tuple[KnowledgeDocument, ...] = (
    KnowledgeDocument(
        id="cardio-chest-eval",
        title="Chest Pain & Cardiopulmonary Warning Signs",
        source="MEDNEXUS Curated Education (Cardiovascular Anatomy & Triage Principles)",
        keywords=("chest", "heart", "tightness", "pressure", "palpitations", "breath", "arm", "jaw", "angina", "cardiac"),
        summary=(
            "Chest discomfort can arise from cardiac, pulmonary, esophageal/gastric, or musculoskeletal structures "
            "within the thoracic cage. Because life-threatening causes require rapid exclusion, red-flag features "
            "(shortness of breath, sweating, dizziness, or radiation to arm/jaw/back) warrant emergency care."
        ),
        public_guidance=(
            "Chest sensations can involve the heart, lungs, food pipe (esophagus), or chest wall muscles and ribs. "
            "If discomfort feels like pressure or tightness, or comes with trouble breathing, sweating, nausea, or pain spreading to your arm, neck, or jaw, seek emergency help right away."
        ),
        professional_notes=(
            "Initial clinical evaluation prioritizes ruling out acute coronary syndrome, aortic dissection, pulmonary embolism, "
            "pneumothorax, and pericarditis before considering musculoskeletal or gastroesophageal etiologies."
        ),
        differential_considerations=(
            "Acute coronary syndrome / myocardial ischemia (priority rule-out)",
            "Pulmonary embolism or pneumothorax",
            "Gastroesophageal reflux / esophageal spasm",
            "Costochondritis or chest wall musculoskeletal strain",
        ),
        questions_for_doctor=(
            "Do my symptoms require an ECG or urgent cardiac evaluation?",
            "Could my chest discomfort be related to breathing, digestion, or chest wall strain?",
        ),
    ),
    KnowledgeDocument(
        id="respiratory-dyspnea",
        title="Airway & Breathing Physiology (Respiratory System)",
        source="OpenStax Anatomy & Physiology (CC BY 4.0 legacy reference) / MEDNEXUS Anatomy",
        keywords=("lung", "lungs", "breath", "breathing", "cough", "wheeze", "shortness", "asthma", "trachea", "oxygen"),
        summary=(
            "The trachea, bronchi, lungs, and diaphragm coordinate ventilation and alveolar gas exchange. "
            "Shortness of breath or persistent cough may stem from airway inflammation, infection, fluid shifts, or cardiovascular causes."
        ),
        public_guidance=(
            "Your lungs bring oxygen into the blood and remove carbon dioxide using your diaphragm and airways. "
            "If breathing feels unusually hard at rest, worsens quickly, or comes with fever or chest pain, have a clinician check your oxygen levels and lungs."
        ),
        professional_notes=(
            "Assess pulse oximetry, respiratory rate, work of breathing, auscultation, and cardiopulmonary overlap. "
            "Sudden dyspnea with pleuritic pain requires consideration of PE or pneumothorax."
        ),
        differential_considerations=(
            "Obstructive airway flare (asthma / COPD)",
            "Lower respiratory infection (bronchitis / pneumonia)",
            "Pulmonary embolism or pleural effusion",
            "Cardiogenic dyspnea / decompensated heart failure",
        ),
        questions_for_doctor=(
            "Should my oxygen saturation or lung sounds be checked in person?",
            "What warning signs would mean I need urgent breathing care?",
        ),
    ),
    KnowledgeDocument(
        id="neuro-headache-nerve",
        title="Headache, Brain & Peripheral Nerve Signals",
        source="MEDNEXUS Neurological Anatomy Reference (FMA-aligned)",
        keywords=("head", "headache", "migraine", "brain", "nerve", "tingling", "numbness", "sciatic", "dizzy", "vision", "weakness"),
        summary=(
            "Pain in the head or along nerve pathways involves cranial structures, meninges, blood vessels, or peripheral nerves "
            "like the sciatic nerve. Sudden severe onset or focal neurological deficits are emergency warning signs."
        ),
        public_guidance=(
            "Most headaches relate to tension, dehydration, sinus pressure, or migraines, while tingling down a leg can happen when a nerve like the sciatic nerve is irritated. "
            "Seek emergency care right away if a headache starts suddenly like a thunderclap or comes with weakness, confusion, or trouble speaking."
        ),
        professional_notes=(
            "Screen for SNOOP4 headache red flags (systemic symptoms, neurologic deficits, sudden onset, older age, positional change, papilledema). "
            "Radicular leg pain follows dermatomal distributions such as L4–S3 sciatic roots."
        ),
        differential_considerations=(
            "Primary headache disorders (tension-type, migraine, cluster)",
            "Secondary intracranial emergency (hemorrhage, mass, meningitis — if red flags present)",
            "Cervical or lumbar radiculopathy / peripheral nerve entrapment",
        ),
        questions_for_doctor=(
            "Are any warning signs present that require brain or spine imaging?",
            "Could posture, sleep, or nerve irritation explain these symptoms?",
        ),
    ),
    KnowledgeDocument(
        id="msk-joint-muscle",
        title="Musculoskeletal Pain & Recovery",
        source="MEDNEXUS Musculoskeletal & Skeletal Atlas",
        keywords=("knee", "back", "shoulder", "muscle", "joint", "bone", "ache", "running", "sprain", "strain", "quadriceps", "femur", "leg"),
        summary=(
            "Mechanical pain in muscles, tendons, or joints often relates to load, overuse, strain, or inflammation. "
            "Inability to bear weight, visible deformity, fever, or progressive numbness requires timely medical assessment."
        ),
        public_guidance=(
            "Soreness after activity like running often involves muscles, tendons, or joint tissues adjusting to strain. "
            "If a joint locks, swells markedly, cannot hold weight, or does not improve after a few days of rest, have a healthcare provider examine it."
        ),
        professional_notes=(
            "Differentiate intra-articular pathology, tendinopathy, myofascial strain, and referred radicular pain. "
            "Apply Ottawa rules or red-flag screening for fracture, septic arthritis, or cauda equina if back/radicular features exist."
        ),
        differential_considerations=(
            "Overuse tendinopathy or patellofemoral / myofascial strain",
            "Ligamentous sprain or meniscal irritation",
            "Inflammatory or crystal arthropathy (if hot/swollen joint)",
            "Referred radicular pain from spine",
        ),
        questions_for_doctor=(
            "Is it safe to continue gentle movement or should I rest this joint?",
            "Would physical therapy or an in-person exam help clarify the cause?",
        ),
    ),
    KnowledgeDocument(
        id="digestive-abdominal",
        title="Abdominal & Digestive Organ Context",
        source="MEDNEXUS Digestive System Reference",
        keywords=("stomach", "abdomen", "belly", "nausea", "reflux", "heartburn", "liver", "intestine", "cramp", "eating", "throat"),
        summary=(
            "Abdominal symptoms can originate from the esophagus, stomach, liver, gallbladder, pancreas, or intestines, "
            "or occasionally refer from thoracic or urinary structures."
        ),
        public_guidance=(
            "Discomfort after eating or in your belly can come from stomach acid, digestion speed, or food sensitivity. "
            "If pain becomes severe, stays focused in one spot (especially the lower right belly), or comes with persistent vomiting, yellowing skin, or fever, seek medical care promptly."
        ),
        professional_notes=(
            "Correlate quadrant localization (RUQ hepatobiliary, epigastric peptic/pancreatic, RLQ appendiceal, LLQ diverticular) "
            "with systemic signs, peritoneal findings, and medication history such as NSAID use."
        ),
        differential_considerations=(
            "Gastritis / gastroesophageal reflux disease / peptic ulcer",
            "Biliary colic or cholecystitis",
            "Gastroenteritis or irritable bowel pattern",
            "Appendicitis or diverticulitis (if localized with fever/tenderness)",
        ),
        questions_for_doctor=(
            "Could any of my current medications be irritating my stomach?",
            "Do my symptoms suggest any dietary triggers or tests to check?",
        ),
    ),
    KnowledgeDocument(
        id="med-allergy-safety",
        title="Medication, Allergy & Drug Interaction Safety",
        source="MEDNEXUS Clinical Safety Principles",
        keywords=("medication", "medicine", "allergy", "allergic", "penicillin", "ibuprofen", "nsaid", "aspirin", "dose", "antibiotic", "throat", "fever"),
        summary=(
            "Medication safety depends on verified allergy history, kidney and liver function, and drug-drug interactions. "
            "Antibiotics target bacterial infections only and require clinician evaluation; penicillin allergies require careful alternative selection."
        ),
        public_guidance=(
            "Always share your full medication and allergy list before starting any new medicine—even over-the-counter pain relievers. "
            "For example, if you are allergic to penicillin, a clinician or pharmacist can choose a safe alternative if an antibiotic is actually needed."
        ),
        professional_notes=(
            "Clarify allergy reaction phenotype (IgE-mediated urticaria/anaphylaxis vs benign rash) and check renal/hepatic clearance "
            "before recommending analgesics (e.g., NSAID avoidance in CKD or GI ulcer history) or antimicrobials."
        ),
        differential_considerations=(
            "Viral vs bacterial pharyngitis (Centor/FeverPAIN clinical scoring)",
            "Drug hypersensitivity / cross-reactivity risk assessment",
        ),
        questions_for_doctor=(
            "Given my allergies and current medicines, which over-the-counter or prescription options are safest for me?",
            "Should my kidney or liver health affect which pain reliever I use?",
        ),
    ),
)


def retrieve_evidence(query: str, context_terms: list[str] | None = None, top_k: int = 3) -> tuple[list[EvidenceCitation], list[KnowledgeDocument]]:
    """Retrieve the most relevant local knowledge documents using token overlap."""
    full_text = query
    if context_terms:
        full_text = f"{query} " + " ".join(context_terms)

    tokens = set(re.findall(r"[a-z0-9]+", full_text.lower()))
    scored: list[tuple[float, KnowledgeDocument]] = []

    for doc in LOCAL_CORPUS:
        hits = sum(1 for kw in doc.keywords if kw in tokens or kw in full_text.lower())
        if hits > 0:
            score = min(0.98, round(0.35 + (hits / max(len(doc.keywords), 1)) * 0.65, 2))
            scored.append((score, doc))

    scored.sort(key=lambda item: item[0], reverse=True)
    selected = scored[:top_k]

    citations = [
        EvidenceCitation(
            id=doc.id,
            title=doc.title,
            source=doc.source,
            summary=doc.summary,
            relevance_score=score,
        )
        for score, doc in selected
    ]
    docs = [doc for _, doc in selected]
    return citations, docs
