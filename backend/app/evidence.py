"""Local zero-cost biomedical and clinical consultation knowledge retrieval."""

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
    intake_questions: tuple[str, ...] = ()
    home_care_tips: tuple[str, ...] = ()
    red_flags: tuple[str, ...] = ()
    url: str | None = None
    source_organization: str = "MEDNEXUS Curated Biomedical Reference"
    published_or_updated: str = "Reviewed 2025-11"
    limitations: str = "Educational guideline synthesis; confirm individual diagnosis and testing with a clinician."
    evidence_type: str = "Established Medical Knowledge"


LOCAL_CORPUS: tuple[KnowledgeDocument, ...] = (
    KnowledgeDocument(
        id="fever-infection",
        title="Fever & Systemic Infection Consultation Guide",
        source="MEDNEXUS Clinical Intake & Triage Reference",
        keywords=(
            "fever", "temperature", "chills", "shivering", "sweat", "sweating",
            "sweats", "feverish", "pyrexia", "viral", "flu", "influenza", "infection",
            "100", "101", "102", "103", "104", "38", "39", "40",
        ),
        summary=(
            "Fever (typically ≥ 38.0°C / 100.4°F) is a regulated immune response to viral, bacterial, "
            "or inflammatory triggers. Pattern, height, duration, and localizing symptoms help distinguish "
            "self-limited viral illness from bacterial infections needing targeted treatment."
        ),
        public_guidance=(
            "A fever is your body's natural defense response—most commonly triggered by a viral infection "
            "such as a cold, flu, or stomach bug, or sometimes a localized bacterial infection (such as strep throat, "
            "a urinary tract infection, or pneumonia)."
        ),
        professional_notes=(
            "Evaluate fever magnitude, duration (> 72h warrants workup), antipyretic response, and localizing signs "
            "(respiratory, urinary, meningeal, dermatologic, or hemodynamic compromise/SIRS criteria)."
        ),
        differential_considerations=(
            "Self-limited viral syndrome (upper respiratory, influenza, viral gastroenteritis)",
            "Bacterial focal infection (streptococcal pharyngitis, UTI/pyelonephritis, bacterial pneumonia)",
            "Drug fever, heat exhaustion, or inflammatory etiology",
        ),
        questions_for_doctor=(
            "Based on how long my fever has lasted and my accompanying symptoms, could I need a rapid viral/strep swab or urine test?",
            "Which fever-reducing medicine (such as acetaminophen or ibuprofen) is safest given my allergies and health history?",
        ),
        intake_questions=(
            "What is your highest measured temperature, and how many hours or days has it lasted?",
            "Do you notice any localizing symptoms—such as sore throat, cough, body aches, burning urine, belly pain, headache, or skin rash?",
            "Are you experiencing severe chills/rigors or trouble keeping water and fluids down?",
            "Do you have any drug allergies, chronic conditions (liver/kidney/immune), or recent travel/sick contacts?",
        ),
        home_care_tips=(
            "Prioritize steady fluids (water, oral rehydration solution, broth) since fever increases fluid loss.",
            "Rest in a cool, comfortable room with light layers rather than bundling heavily during chills.",
            "Track your temperature and time of readings twice daily to share an accurate timeline with a clinician.",
            "Ask a doctor or pharmacist before using over-the-counter fever reducers (like acetaminophen or ibuprofen) if you have allergies, liver/kidney conditions, or take blood pressure/stomach medicines.",
        ),
        red_flags=(
            "Temperature reaching ≥ 39.4°C (103°F) or lasting longer than 3 days without improvement",
            "Stiff neck, severe headache, confusion, extreme drowsiness, or sensitivity to bright light",
            "Difficulty breathing, chest pain, persistent vomiting, or inability to keep liquids down",
            "A spreading rash that does not fade when pressed, or reduced urination/dizziness when standing",
        ),
    ),
    KnowledgeDocument(
        id="upper-respiratory-ent",
        title="Sore Throat, Cold, Sinus & Ear Assessment",
        source="MEDNEXUS Primary Care & ENT Education",
        keywords=(
            "throat", "sore", "tonsil", "tonsils", "swallow", "swallowing", "cold",
            "runny", "nose", "sneezing", "congestion", "sinus", "ear", "earache", "hoarse",
        ),
        summary=(
            "Upper respiratory and throat symptoms are predominantly viral, though group A streptococcal "
            "pharyngitis or bacterial sinus/middle-ear infections require clinician testing when criteria are met."
        ),
        public_guidance=(
            "Most sore throats, nasal congestion, and mild colds come from common respiratory viruses and ease within 5–7 days. "
            "A clinician checks your tonsils, neck lymph nodes, and fever pattern—and may do a quick throat swab—to check whether bacteria like strep need antibiotics."
        ),
        professional_notes=(
            "Apply modified Centor/FeverPAIN scoring (tonsillar exudates, tender anterior cervical adenopathy, "
            "fever history, absence of cough) to guide rapid antigen testing before considering antibiotics."
        ),
        differential_considerations=(
            "Viral rhinosinusitis / viral pharyngitis (rhinovirus, adenovirus, influenza)",
            "Group A streptococcal pharyngitis (evaluate via Centor score + RAT)",
            "Acute otitis media or secondary bacterial sinusitis",
        ),
        questions_for_doctor=(
            "Should I get a rapid strep or respiratory swab before considering antibiotics?",
            "What safe soothing rinses or lozenges fit my allergy and medication profile?",
        ),
        intake_questions=(
            "Is it painful to swallow liquids or solids, or do you see white patches on your tonsils?",
            "Do you also have nasal congestion, cough, ear fullness, or a fever?",
            "How many days ago did symptoms start, and do you have any antibiotic allergies (like penicillin)?",
        ),
        home_care_tips=(
            "Warm salt-water gargles and warm soothing liquids (herbal tea, honey in warm water for adults) ease throat irritation.",
            "Stay well hydrated and use cool-mist humidity or saline nasal spray for congestion.",
        ),
        red_flags=(
            "Difficulty breathing, muffled 'hot potato' voice, drooling, or inability to swallow saliva",
            "Severe one-sided throat swelling or inability to open your mouth fully",
        ),
    ),
    KnowledgeDocument(
        id="cardio-chest-eval",
        title="Chest Pain & Cardiopulmonary Triage",
        source="MEDNEXUS Curated Education (Cardiovascular Anatomy & Triage Principles)",
        keywords=("chest", "heart", "tightness", "pressure", "palpitations", "angina", "cardiac", "arm", "jaw"),
        summary=(
            "Chest discomfort can arise from cardiac, pulmonary, esophageal/gastric, or musculoskeletal structures "
            "within the thoracic cage. Because life-threatening causes require rapid exclusion, red-flag features "
            "(shortness of breath, sweating, dizziness, or radiation to arm/jaw/back) warrant emergency care."
        ),
        public_guidance=(
            "Chest sensations can involve the heart, lungs, esophagus, or chest wall muscles and ribs. "
            "Because heart and lung causes must be ruled out promptly, chest pressure—especially with trouble breathing, sweating, dizziness, or pain spreading to the arm, neck, or jaw—needs emergency care immediately."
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
            "Do my symptoms require an ECG, troponin lab check, or urgent cardiac evaluation?",
            "Could my chest discomfort be related to breathing, digestion, or chest wall strain?",
        ),
        intake_questions=(
            "Does the discomfort feel like squeezing pressure, or is it sharp/localized when you press the spot?",
            "Did it begin at rest or during exertion, and does it travel to your arm, neck, jaw, or back?",
            "Are you experiencing shortness of breath, cold sweats, nausea, or dizziness right now?",
        ),
        home_care_tips=(
            "Stop strenuous exertion immediately and rest seated upright while monitoring symptoms.",
        ),
        red_flags=(
            "Crushing pressure, tightness, or squeezing in the center/left chest lasting > 5 minutes",
            "Shortness of breath, cold sweat, fainting, nausea, or pain radiating to arm/jaw/back",
        ),
    ),
    KnowledgeDocument(
        id="respiratory-dyspnea",
        title="Cough, Airway & Breathing Evaluation",
        source="OpenStax Anatomy & Physiology (CC BY 4.0) / MEDNEXUS Respiratory",
        keywords=("lung", "lungs", "breath", "breathing", "cough", "coughing", "phlegm", "mucus", "wheeze", "shortness", "asthma", "trachea", "oxygen", "pneumonia"),
        summary=(
            "The trachea, bronchi, lungs, and diaphragm coordinate ventilation and alveolar gas exchange. "
            "Shortness of breath or persistent cough may stem from airway inflammation, infection, fluid shifts, or cardiovascular causes."
        ),
        public_guidance=(
            "Your lungs and airways clear irritants through coughing. While an acute cough often follows a viral cold or airway sensitivity, "
            "cough paired with high fever, wheezing, chest pain, or shortness of breath should be evaluated by a doctor to check oxygen levels and listen to your lungs."
        ),
        professional_notes=(
            "Assess pulse oximetry, respiratory rate, work of breathing, auscultation, and cardiopulmonary overlap. "
            "Sudden dyspnea with pleuritic pain requires consideration of PE or pneumothorax."
        ),
        differential_considerations=(
            "Acute bronchitis / viral upper airway cough syndrome",
            "Asthma or reactive airway exacerbation",
            "Community-acquired pneumonia (assess crackles, fever, SpO2)",
            "Pulmonary embolism or cardiogenic dyspnea",
        ),
        questions_for_doctor=(
            "Should my oxygen saturation or lung sounds be checked in person?",
            "What warning signs would mean I need urgent breathing care?",
        ),
        intake_questions=(
            "Is your cough dry or bringing up phlegm (clear, yellow/green, or blood-tinged)?",
            "Do you hear wheezing or feel short of breath walking on flat ground or lying flat?",
            "Have you had a fever, night sweats, or history of asthma/allergies?",
        ),
        home_care_tips=(
            "Sip warm fluids regularly and use steam/humidified air to help loosen airway mucus.",
            "Avoid cigarette smoke, dust, or strong fragrances while airways are irritated.",
        ),
        red_flags=(
            "Struggling to breathe at rest, speaking only in short phrases, or bluish lips/fingernails",
            "Coughing up blood, chest pain when taking a breath, or oxygen saturation < 92%",
        ),
    ),
    KnowledgeDocument(
        id="neuro-headache-nerve",
        title="Headache, Dizziness & Nerve Symptoms",
        source="MEDNEXUS Neurological Anatomy Reference (FMA-aligned)",
        keywords=("head", "headache", "migraine", "brain", "nerve", "tingling", "numbness", "sciatic", "dizzy", "dizziness", "vertigo", "lightheaded", "vision", "weakness"),
        summary=(
            "Headaches, dizziness, or tingling along nerve pathways involve cranial vessels, meninges, inner ear balance, or spinal nerve roots. "
            "Sudden thunderclap onset or focal neurological deficits require emergency assessment."
        ),
        public_guidance=(
            "Headaches frequently stem from muscle tension, dehydration, sinus congestion, or migraines, while brief dizziness can reflect hydration or inner-ear balance shifts. "
            "Tingling down an arm or leg often points to nerve root irritation. Always seek immediate emergency help for sudden 'worst-ever' headache, weakness on one side, or vision/speech changes."
        ),
        professional_notes=(
            "Screen for SNOOP4 headache red flags (systemic fever/neck stiffness, neurologic deficits, sudden onset, older age, positional change, papilledema). "
            "Differentiate peripheral vertigo vs central ataxia and dermatomal radiculopathy."
        ),
        differential_considerations=(
            "Primary headache disorder (tension-type, migraine, cluster)",
            "Dehydration, febrile headache, or vestibular dizziness",
            "Cervical or lumbar radiculopathy / peripheral nerve entrapment",
            "Secondary intracranial emergency (meningitis, hemorrhage — rule out red flags)",
        ),
        questions_for_doctor=(
            "Are any warning features present that call for a neurological exam or brain/spine imaging?",
            "Could hydration, sleep quality, stress, or neck posture be contributing triggers?",
        ),
        intake_questions=(
            "Did this come on gradually over hours or suddenly like a thunderclap within seconds?",
            "Where is it centered (forehead, temples, one side, back of neck), and do light or sound bother you?",
            "Do you have fever, neck stiffness, blurred vision, numbness, or spinning sensation when rolling over?",
        ),
        home_care_tips=(
            "Rest in a quiet, dimly lit room, drink water steadily, and apply a cool or warm compress to forehead/neck muscles.",
        ),
        red_flags=(
            "Sudden explosive headache peaking within a minute ('worst headache of life')",
            "Fever with stiff neck, confusion, face/arm weakness, slurred speech, or sudden vision loss",
        ),
    ),
    KnowledgeDocument(
        id="digestive-abdominal",
        title="Abdominal Pain, Nausea, Vomiting & GI Evaluation",
        source="MEDNEXUS Digestive System Reference",
        keywords=("stomach", "abdomen", "belly", "nausea", "vomit", "vomiting", "diarrhea", "loose", "stool", "constipation", "bloating", "reflux", "heartburn", "liver", "cramp", "eating"),
        summary=(
            "Abdominal symptoms originate from the stomach, intestines, gallbladder, liver, or pancreas—and occasionally refer from urinary or pelvic organs."
        ),
        public_guidance=(
            "Belly cramps, nausea, acid reflux, or loose stools are commonly linked to viral stomach bugs, food irritation, or excess stomach acid. "
            "Keeping hydrated with small frequent sips is crucial; sharp localized pain (especially lower right belly) or persistent vomiting requires prompt doctor review."
        ),
        professional_notes=(
            "Correlate quadrant localization (RUQ hepatobiliary, epigastric peptic/pancreatic, RLQ appendiceal, LLQ diverticular) "
            "with peritoneal signs, hydration status, and NSAID exposure."
        ),
        differential_considerations=(
            "Acute viral or foodborne gastroenteritis",
            "Gastritis / gastroesophageal reflux / peptic ulcer",
            "Biliary colic, cholecystitis, or pancreatitis",
            "Appendicitis or diverticulitis (if focal rebound tenderness/fever)",
        ),
        questions_for_doctor=(
            "Could any of my current medications or meals be triggering stomach irritation?",
            "Do my pain location and timing require blood work, stool testing, or ultrasound?",
        ),
        intake_questions=(
            "Where in your abdomen is it most intense (upper center, right/left upper, or lower right/left)?",
            "Did it start after eating, and do you also have nausea, vomiting, diarrhea, fever, or constipation?",
            "Are you able to keep clear sips of fluids down over the last 6–12 hours?",
        ),
        home_care_tips=(
            "Take small, frequent sips of water or oral rehydration solution rather than large gulps at once.",
            "Choose bland foods (toast, rice, bananas, broth) once nausea settles, avoiding caffeine, alcohol, and greasy/spicy foods.",
        ),
        red_flags=(
            "Severe or worsening pain in one spot (especially lower right abdomen), rigid board-like belly, or high fever",
            "Vomiting blood/dark material, black tarry stools, yellowing of skin/eyes, or inability to keep fluids down > 24h",
        ),
    ),
    KnowledgeDocument(
        id="urinary-pelvic",
        title="Urinary, Flank & Pelvic Symptom Assessment",
        source="MEDNEXUS Urinary & Pelvic Anatomy Reference",
        keywords=("urine", "urinary", "urination", "pee", "burning", "uti", "bladder", "kidney", "flank", "pelvic", "cramps", "period", "menstrual"),
        summary=(
            "Urinary burning, urgency, flank discomfort, or pelvic cramping may involve the bladder (cystitis), kidneys (pyelonephritis/stones), or reproductive tract."
        ),
        public_guidance=(
            "Burning or frequent urination often points toward a urinary tract irritation or bladder infection, whereas one-sided back/flank pain or fever can involve the kidneys and needs prompt doctor evaluation and a urine test."
        ),
        professional_notes=(
            "Distinguish uncomplicated lower UTI (dysuria/frequency without fever) from upper pyelonephritis (fever, chills, CVA tenderness) or nephrolithiasis; in female pelvic pain assess pregnancy/gynecologic causes."
        ),
        differential_considerations=(
            "Uncomplicated acute cystitis (UTI)",
            "Pyelonephritis (upper tract — especially if fever/flank pain present)",
            "Nephrolithiasis / renal colic or pelvic gynecologic etiology",
        ),
        questions_for_doctor=(
            "Should I provide a clean-catch urine test (urinalysis/culture) before taking any treatment?",
            "Do any fever or flank symptoms suggest kidney involvement?",
        ),
        intake_questions=(
            "Do you feel burning during urination, increased urgency/frequency, or lower belly pressure?",
            "Have you noticed fever, chills, pain in your side/lower back, or visible blood in urine?",
        ),
        home_care_tips=(
            "Drink plenty of plain water unless your doctor has restricted fluids, and do not delay urination.",
        ),
        red_flags=(
            "Urinary symptoms paired with fever, shaking chills, nausea/vomiting, or sharp one-sided flank/back pain",
            "Complete inability to pass urine or severe sudden pelvic pain",
        ),
    ),
    KnowledgeDocument(
        id="msk-joint-muscle",
        title="Musculoskeletal Pain, Back & Joint Assessment",
        source="MEDNEXUS Musculoskeletal & Skeletal Atlas",
        keywords=("knee", "back", "neck", "shoulder", "ankle", "wrist", "hip", "muscle", "joint", "bone", "ache", "running", "sprain", "strain", "swelling", "stiff", "leg", "pain"),
        summary=(
            "Mechanical pain in muscles, tendons, spine, or joints typically reflects strain, overuse, or local inflammation. Red flags include inability to bear weight, hot swollen joint with fever, or spinal numbness."
        ),
        public_guidance=(
            "Soreness after physical activity or strain usually involves muscles, tendons, or joint tissues recovering from load. Rest, ice or gentle heat, and avoiding painful movements often help—while hot swelling, fever, joint locking, or numbness need a medical exam."
        ),
        professional_notes=(
            "Differentiate myofascial strain, tendinopathy, ligamentous/meniscal injury, inflammatory/septic arthritis, and radiculopathy. Screen lumbar pain for cauda equina syndrome."
        ),
        differential_considerations=(
            "Overuse tendinopathy or acute myofascial/ligament strain",
            "Internal joint derangement (meniscal/labral irritation)",
            "Radicular compression or septic/crystal arthritis (if warm swollen joint + fever)",
        ),
        questions_for_doctor=(
            "Is gentle movement or physical therapy appropriate now, or does this joint need imaging?",
            "Which topical or oral pain options fit my medical history safely?",
        ),
        intake_questions=(
            "Did the pain start after a specific twist, lift, fall, or workout, or come on gradually?",
            "Is the joint visibly swollen, red, warm to touch, locking, or unable to bear weight?",
            "Do you feel shooting pain, tingling, or weakness down into your arm or leg?",
        ),
        home_care_tips=(
            "Protect and rest the sore area for 24–48 hours; apply a wrapped cold pack for 15–20 minutes after fresh strain or swelling.",
        ),
        red_flags=(
            "Inability to bear weight, visible bone/joint deformity, or a single hot red joint with fever",
            "Back pain with new leg weakness, numbness in the groin/saddle area, or bladder/bowel changes",
        ),
    ),
    KnowledgeDocument(
        id="dermatology-rash",
        title="Skin Rash, Hives & Itching Assessment",
        source="MEDNEXUS Integumentary & Immune Safety",
        keywords=("rash", "itch", "itching", "hives", "skin", "spots", "bumps", "redness", "blister", "allergic"),
        summary=(
            "Skin eruptions range from benign contact dermatitis or viral exanthems to urticaria/drug hypersensitivity."
        ),
        public_guidance=(
            "Skin rashes and itchy bumps commonly stem from a new soap/fabric, viral illness, heat, or mild allergy. Gently cleanse with fragrance-free cleanser and avoid scratching—while hives with lip/throat swelling or fever with purple spots require urgent care."
        ),
        professional_notes=(
            "Characterize morphology (maculopapular, urticarial, vesicular, petechial/purpuric), distribution, mucosal involvement, and new drug/food exposure."
        ),
        differential_considerations=(
            "Contact dermatitis or urticaria",
            "Viral exanthem or drug hypersensitivity eruption",
            "Severe cutaneous reaction / anaphylaxis / meningococcemia (if petechial with fever)",
        ),
        questions_for_doctor=(
            "Could a recent medicine, soap, or food have triggered this rash?",
            "Are soothing barrier creams or antihistamines safe with my current medications?",
        ),
        intake_questions=(
            "Where on the body did the rash start, and is it raised/itchy hives, blisters, or flat spots?",
            "Did you start any new medicines, detergents, foods, or experience fever right before it appeared?",
        ),
        home_care_tips=(
            "Use cool compresses and plain fragrance-free moisturizer; avoid hot showers or harsh soaps.",
        ),
        red_flags=(
            "Rash with swelling of lips, tongue, face, or trouble breathing/swallowing (anaphylaxis sign)",
            "Fever with painful blistering skin or purple spots that do not fade when pressed with a glass",
        ),
    ),
    KnowledgeDocument(
        id="fatigue-sleep-metabolic",
        title="Fatigue, Weakness & Hydration Recovery",
        source="MEDNEXUS General Medicine & Physiology",
        keywords=("tired", "fatigue", "exhausted", "weak", "weakness", "sleep", "insomnia", "dehydrated", "thirst", "appetite"),
        summary=(
            "Persistent fatigue can stem from acute viral recovery, poor sleep, dehydration, iron/vitamin deficiencies, thyroid shifts, or mood/stress load."
        ),
        public_guidance=(
            "Feeling drained or unusually tired often accompanies dehydration, interrupted sleep, stress, or recovery from a mild illness. If tiredness lasts more than 2 weeks or comes with weight changes or shortness of breath, a doctor can check routine blood counts, iron, and thyroid levels."
        ),
        professional_notes=(
            "Evaluate onset, sleep architecture, cardiopulmonary red flags, CBC, CMP, TSH, ferritin, B12, and medication side effects."
        ),
        differential_considerations=(
            "Post-viral fatigue, sleep deprivation, or dehydration",
            "Anemia, hypothyroidism, or vitamin D/B12 deficiency",
            "Sleep apnea, mood disorder, or medication effect",
        ),
        questions_for_doctor=(
            "Could basic labs (blood count, iron/ferritin, thyroid TSH, glucose) help explain my fatigue?",
        ),
        intake_questions=(
            "How long have you felt this tiredness, and did it start suddenly after an infection?",
            "Have you noticed changes in sleep quality, appetite, weight, fever, or shortness of breath?",
        ),
        home_care_tips=(
            "Focus on steady daytime hydration, balanced protein/iron-rich meals, and a regular sleep/wake window.",
        ),
        red_flags=(
            "Sudden weakness on one side of the face/body, chest pain, fainting, or shortness of breath at rest",
        ),
    ),
    KnowledgeDocument(
        id="med-allergy-safety",
        title="Medication, Allergy & Drug Interaction Safety",
        source="MEDNEXUS Clinical Safety Principles",
        keywords=("medication", "medicine", "tablet", "pill", "allergy", "allergic", "penicillin", "ibuprofen", "paracetamol", "acetaminophen", "tylenol", "nsaid", "aspirin", "dose", "antibiotic"),
        summary=(
            "Medication safety depends on verified allergy history, kidney and liver function, and drug-drug interactions. "
            "Antibiotics target bacterial infections only and require clinician evaluation; penicillin allergies require careful alternative selection."
        ),
        public_guidance=(
            "Always check your allergy list and existing medicines before starting any over-the-counter or prescription drug. "
            "For example, with a penicillin allergy a clinician picks safe non-penicillin alternatives if a bacterial infection is confirmed, and conditions like hypertension or kidney/ulcer history change whether NSAIDs like ibuprofen or acetaminophen are preferred."
        ),
        professional_notes=(
            "Clarify allergy reaction phenotype (IgE-mediated urticaria/anaphylaxis vs benign rash) and check renal/hepatic clearance "
            "and antihypertensive/NSAID interactions before selecting analgesics or antimicrobials."
        ),
        differential_considerations=(
            "Drug hypersensitivity / cross-reactivity assessment",
            "NSAID/acetaminophen risk stratification (renal/GI/hepatic & BP interactions)",
        ),
        questions_for_doctor=(
            "Given my allergies and current medicines, which over-the-counter or prescription options are safest for me?",
            "Should my kidney, liver, or blood pressure affect which pain or fever reliever I use?",
        ),
        intake_questions=(
            "Which exact medicines or doses are you already taking today (including OTC pain relievers or vitamins)?",
            "What happened during any prior medication allergy reaction (rash, hives, swelling, stomach upset)?",
        ),
        home_care_tips=(
            "Never double-dose overlapping products (for example, cold syrups often already contain acetaminophen or ibuprofen).",
        ),
        red_flags=(
            "Any swelling of lips/tongue, hives, wheezing, or throat tightness after taking a medicine",
        ),
        url="https://medlineplus.gov/drugreactions.html",
    ),
    KnowledgeDocument(
        id="sepsis-redflags-reference",
        title="Sepsis & High-Risk Infection Red Flags",
        source="CDC / WHO Sepsis Educational Reference",
        keywords=("sepsis", "confusion", "confused", "clammy", "shivering", "mottled", "fast breathing", "disoriented", "fainting", "high fever", "rigors"),
        summary=(
            "Sepsis occurs when the body's response to an infection injures its own tissues and organs. "
            "New confusion, rapid breathing, clammy/sweaty skin, severe shivering, or extreme dizziness with fever require immediate emergency care."
        ),
        public_guidance=(
            "When fever or infection occurs alongside confusion, extreme drowsiness, clammy skin, fast breathing, or dizziness when standing, "
            "these are emergency warning signs of a serious systemic reaction (sepsis) that needs immediate hospital evaluation."
        ),
        professional_notes=(
            "Evaluate qSOFA/SIRS parameters, altered mentation, lactate, blood cultures, capillary refill, and prompt empiric antimicrobial/fluid resuscitation protocols."
        ),
        differential_considerations=(
            "Sepsis / bacteremia secondary to respiratory, urinary, abdominal, or cutaneous source",
            "Severe systemic viral illness or toxic/drug-mediated hyperthermia",
        ),
        questions_for_doctor=(
            "Are vital signs, blood counts, lactate, or cultures needed urgently to rule out severe systemic infection?",
        ),
        red_flags=(
            "Confusion or difficulty waking up",
            "Cold, clammy, pale, or mottled skin with fever or shaking chills",
            "Fast breathing or fainting/lightheadedness when standing",
        ),
        url="https://www.cdc.gov/sepsis/about/index.html",
    ),
    KnowledgeDocument(
        id="lab-reference-principles",
        title="Laboratory Reference Intervals & Test Interpretation Principles",
        source="MedlinePlus Laboratory Test Education",
        keywords=("lab", "labs", "hba1c", "hemoglobin", "wbc", "ferritin", "creatinine", "tsh", "blood test", "reference range", "glucose", "cholesterol"),
        summary=(
            "Laboratory reference intervals vary by assay method, age, sex, and pregnancy/clinical baseline. "
            "If a report omits a reference interval, a clinical system must never guess or invent normal cutoffs."
        ),
        public_guidance=(
            "A single high or low lab mark does not confirm a disease by itself—hydrating, fasting status, stress, or lab-specific testing equipment affect ranges, "
            "so doctors interpret trends over time alongside symptoms."
        ),
        professional_notes=(
            "Compare serial values across consistent assays/units; avoid uncalibrated cross-lab cutoff assumptions when reference intervals are omitted."
        ),
        differential_considerations=(
            "Pre-analytical variation vs true physiological shift requiring longitudinal confirmation",
        ),
        questions_for_doctor=(
            "How does this result compare to my prior baseline using the same laboratory range?",
        ),
        url="https://medlineplus.gov/lab-tests/",
    ),
    KnowledgeDocument(
        id="imaging-report-principles",
        title="Diagnostic Radiology Modalities & Clinical Correlation",
        source="MedlinePlus / RadiologyInfo Educational Guide",
        keywords=("xray", "x-ray", "ct", "mri", "ultrasound", "radiology", "scan", "imaging", "steatosis", "consolidation", "effusion"),
        summary=(
            "Radiology reports summarize shadow/density, cross-sectional tissue, or acoustic findings that must be correlated with physical examination and clinical history."
        ),
        public_guidance=(
            "Imaging terms like 'steatosis', 'thickening', or 'incidental cyst' often describe visual patterns on a scan—your ordering clinician connects those words with your actual symptoms."
        ),
        professional_notes=(
            "Text summaries of radiology impressions cannot substitute for direct DICOM series inspection and formal radiologist sign-off."
        ),
        differential_considerations=(
            "Incidental anatomical variant vs clinically active structural finding",
        ),
        questions_for_doctor=(
            "Which findings in the radiologist impression require follow-up or repeat imaging?",
        ),
        url="https://medlineplus.gov/diagnosticimaging.html",
    ),
)


def retrieve_evidence(
    query: str,
    context_terms: list[str] | None = None,
    history_text: str = "",
    top_k: int = 3,
) -> tuple[list[EvidenceCitation], list[KnowledgeDocument]]:
    """Retrieve the most relevant grounded clinical knowledge documents without inventing external IDs."""
    q_low = query.lower()
    q_tokens = set(re.findall(r"[a-z0-9]+", q_low))
    ctx_low = " ".join(context_terms or []).lower()
    ctx_tokens = set(re.findall(r"[a-z0-9]+", ctx_low))
    hist_low = history_text.lower()
    hist_tokens = set(re.findall(r"[a-z0-9]+", hist_low))

    scored: list[tuple[float, KnowledgeDocument]] = []

    for doc in LOCAL_CORPUS:
        q_hits = sum(1 for kw in doc.keywords if kw in q_tokens or (len(kw) > 4 and kw in q_low))
        h_hits = sum(1 for kw in doc.keywords if kw in hist_tokens or (len(kw) > 4 and kw in hist_low))
        c_hits = sum(1 for kw in doc.keywords if kw in ctx_tokens)
        weighted = q_hits * 3.0 + h_hits * 1.2 + c_hits * 0.45
        if weighted > 0:
            score = min(0.98, round(0.40 + min(weighted / 6.0, 0.58), 2))
            scored.append((score, doc))

    scored.sort(key=lambda item: item[0], reverse=True)
    selected = scored[:top_k]

    citations = [
        EvidenceCitation(
            id=doc.id,
            title=doc.title,
            source=doc.source,
            source_organization=doc.source_organization if "CDC" not in doc.source and "MedlinePlus" not in doc.source else doc.source,
            published_or_updated=doc.published_or_updated,
            supporting_passage=doc.summary,
            summary=doc.summary,
            relevance_score=score,
            evidence_type="Government Health Agency" if any(k in doc.source for k in ("CDC", "WHO", "MedlinePlus", "NHLBI")) else doc.evidence_type,
            url=doc.url,
            limitations=doc.limitations,
            freshness_status="current",
        )
        for score, doc in selected
    ]
    docs = [doc for _, doc in selected]
    return citations, docs
