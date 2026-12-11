# MEDNEXUS — The Human Intelligence Platform

**MEDNEXUS** is an open-source, local-first interactive 3D human anatomy and hybrid clinical intelligence workspace built with **Next.js 16**, **Three.js / WebGL**, **FastAPI**, **PyMuPDF / RapidOCR**, **SQLite**, and optional local **Ollama** inference.

> **Educational & Research Prototype Notice**
> All patient profiles, lab notes, and benchmark scenarios in this repository are **synthetic**. MEDNEXUS **is not a certified medical device**, has **not** undergone clinical validation or regulatory clearance (`pending_independent_clinician_review`), and must never be used to diagnose, prescribe, or replace evaluation by a licensed clinician.

---

## Core Architecture

```mermaid
flowchart LR
  UI["Next.js 16 App Router (/ai, /anatomy, /pain, /imaging, /research, /health)"]
  Proxy["Next API Proxies (/api/ai/*, /api/health-proxy/*)"]
  FastAPI["FastAPI Backend (127.0.0.1:8000)"]

  subgraph Safety["Layer 1 — Authoritative Clinical Rules"]
    Triage["4-Tier Triage & Red Flags"]
    Guard["Post-LLM Guardrails (False Reassurance / Citation Audit)"]
    Consent["SQLite Auth, RBAC & Consent"]
  end

  subgraph Grounding["Layer 2 — Grounded Knowledge & 3D Anatomy"]
    Catalog["1,065-Part Dual-Sex 3D Catalog (19 GLBs)"]
    Corpus["WHO / CDC / MedlinePlus + PubMed / CT.gov"]
    Parsers["PyMuPDF + RapidOCR + 28-Drug FDA Formulary"]
  end

  subgraph LocalModels["Layer 3 — Optional Local Inference"]
    Ollama["Ollama Local LLM (127.0.0.1:11434)"]
  end

  UI --> Proxy --> FastAPI
  FastAPI --> Safety
  FastAPI --> Grounding
  FastAPI --> LocalModels
  LocalModels --> Guard
```

### Three Strict Separation Guarantees
1. **Deterministic Safety Authority**: Emergency red flags (acute coronary syndrome/atypical MI, stroke FAST, anaphylaxis, sepsis, pregnancy preeclampsia, high-risk infant fever, geriatric delirium) lock to deterministic protocols (`rules_only_emergency_locked`) — an LLM can never soften, delay, or override emergency triage.
2. **Traceable Provenance**: UI and JSON responses separate **Authoritative Clinical Rules**, **Retrieved Grounded References** (with organization, date, freshness status, and limitations), and **Model-Generated Explanations** (`None` whenever local Ollama is offline or timed out).
3. **Zero Fabrication**: Missing lab reference intervals stay `NO_RANGE_PROVIDED`, uncatalogued medicines stay under `unknown_medications`, non-medical receipts are rejected (`non_medical_source: true`), and prompt-injection lines inside uploaded notes are quarantined (`prompt_injection_detected: true`).

---

## Platform Modules

| Route | Module | Key Capabilities |
|---|---|---|
| [`/`](src/app/page.tsx) | **Platform Hub** | Unified navigation across anatomy, clinical AI, imaging, research, pain mapping, and health records. |
| `/anatomy` | **Unified 3D Anatomy Studio** | Dual-sex **Male** and **Female** human models with **1,065 catalogued structures** across **11 systems** (`19` `.glb` meshes verified 1:1), whole-body fade highlighting, deep links (`/anatomy?part=<id>`), and Public vs. Clinician modes. |
| `/pain` | **3D Pain Intelligence** | Click-to-map body regions, pain quality, severity (`1–10`), and duration synced into local consultation context. |
| `/ai` | **Hybrid Medical AI Workspace** | 5 integrated tabs: **Consultation & Reasoning**, **Lab Intelligence** (PDF + RapidOCR photo extraction + longitudinal `/health` comparison), **Docs & Imaging**, **6-Tier Medication Reconciliation**, and consent-gated **Doctor Copilot** SOAP drafting. |
| `/health` | **Personal Health Vault** | SQLite-backed synthetic patient/clinician RBAC, patient-controlled consent grant/revocation, immutable audit logs, and HL7 FHIR R4 bundle preview. |
| `/imaging` | **Medical Imaging Studio** | Local DICOM header inspection/preview paired with 3D anatomical region links. |
| `/research` | **Biomedical Literature** | Live queries against **NCBI PubMed E-utilities**, **ClinicalTrials.gov v2**, and **UniProt** with offline curated fallback. |

---

## Tech Stack

- **Frontend**: `next@16.4.6` (App Router, Turbopack), `react@19.3.0`, `typescript@5`, `tailwindcss@4.3.3`, `three@^0.187.0`, `@react-three/fiber`, `@react-three/drei`, `zustand@^5.1.0`, `lucide-react`
- **Backend**: `fastapi>=0.115.0`, `uvicorn[standard]>=0.32.0`, `pydantic>=2.9.0`, `httpx>=0.27.0`, `PyMuPDF>=1.24.0`, `rapidocr-onnxruntime>=1.4.0`, `pytesseract>=0.3.13`, `sqlite3`
- **Local AI Runtime**: Ollama (`127.0.0.1:11434`, optional — degrades cleanly to deterministic rules when absent)

---

## Quickstart (Local Development)

### Prerequisites
- **Node.js 20+** and `npm`
- **Python 3.12+**
- *(Optional)* **[Ollama](https://ollama.com/)** for local hybrid generative explanations

### 1. Backend Setup (FastAPI + Local OCR)
```powershell
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Optional Local LLM via Ollama
```powershell
# Start local Ollama server (listens on 127.0.0.1:11434)
ollama serve

# Pull recommended lightweight model tested on 16 GB RAM CPU hosts
ollama pull qwen2.5:1.5b
```
Configurable environment variables:
- `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`)
- `OLLAMA_MODEL` (default `qwen2.5:1.5b`)
- `OLLAMA_TIMEOUT_SECONDS` (default `18.0`)
- `MEDNEXUS_BACKEND_URL` (Next.js proxy target, default `http://127.0.0.1:8000`)
- `MEDNEXUS_DISABLE_OCR=1` *(optional flag to test honest OCR-unavailable fallback)*
- `MEDNEXUS_OFFLINE_RESEARCH=1` *(forces offline literature fallback in `/research`)*

### 3. Frontend Setup (Next.js)
```powershell
npm install
npm run build
npx next start -p 3050
# Open http://localhost:3050
```

---

## Synthetic Demo Accounts (`/health` & Doctor Copilot)

Seeded automatically in local SQLite (`backend/app/db.py`):

| Role | Name | Email | Password | Consent Status (`doc-arjun-001`) |
|---|---|---|---|---|
| **Patient** | Maya Patel (Synthetic) | `maya.patel@synthetic.mednexus.local` | `PatientDemo!2026` | Consent **Granted** (`200`) |
| **Patient** | Rohan Verma (Synthetic) | `rohan.verma@synthetic.mednexus.local` | `PatientDemo!2026` | Consent **Revoked** (`403 Blocked` + Audit Logged) |
| **Doctor** | Dr. Arjun Rao (Synthetic) | `dr.arjun.rao@synthetic.mednexus.local` | `DoctorDemo!2026` | Internal Medicine (uses `/health` & Copilot) |

---

## Key Backend Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Reports Ollama availability, pulled models, provider registry, PyMuPDF, and active OCR engine (`rapidocr-onnxruntime`). |
| `/api/ai/chat` | `POST` | Runs 4-tier triage, non-redundant intake, 3D anatomy linking, traceable evidence retrieval, and guardrail-checked Ollama explanation. |
| `/api/ai/analyze-labs` | `POST` | Parses text PDFs, RapidOCR lab photos, scanned PDFs, and pasted panels without inventing missing reference ranges. |
| `/api/ai/analyze-document` | `POST` | Extracts verbatim quotes, dates, and medications while quarantining embedded prompt-injection lines. |
| `/api/ai/analyze-medications` | `POST` | Screens a 28-drug FDA/DailyMed formulary across verified interactions, potential interactions, duplicates, allergies, unknown drugs, and insufficient evidence. |
| `/api/ai/analyze-imaging-report` | `POST` | Organizes radiology impressions/findings and links mentioned organs to `/anatomy` while disclosing pixel-reading limits. |
| `/api/ai/doctor-copilot` | `POST` | Authenticated clinician SOAP draft generator gated by active SQLite patient consent (`403` + audit log if revoked). |
| `/api/ai/eval-summary` | `GET` | Runs the synthetic clinical safety, guardrail, prompt-injection, and OCR evaluation scorecard. |
| `/api/ai/anatomy-audit` | `GET` | Audits all `1,065` catalog entries, `19` GLB mesh mappings, search probes, and documented coverage gaps. |

---

## Verification, Security & Benchmarks

### Automated Verification Commands
```powershell
# Backend test suite (44 unit, security, OCR, anatomy & live Ollama wire tests)
cd backend
python -m unittest discover -s tests -v

# Synthetic safety evaluation scorecard (CLI)
python -m app.eval_framework

# Live local Ollama model latency & memory benchmark
python -m app.benchmark_ollama

# Frontend TypeScript, ESLint & Production Build
cd ..
npx tsc --noEmit
npm run lint
npm run build
```

### Observed Baseline Results
- **Backend Test Suite**: `44 / 44` tests passing (`test_ai_eval_suite.py`, `test_clinical_eval_framework.py`, `test_anatomy_and_evidence_audit.py`, `test_security_privacy.py`, `test_health_platform.py`, `test_imaging_research.py`, `test_medical_ai.py`).
- **Automated Clinical Evaluation (`eval_framework.py`)**: `26 / 26` synthetic benchmark cases passing (`emergency_false_negatives: 0` across 12 adult/obstetric/pediatric/geriatric/atypical cases, `false_positive_emergency_count: 0`, `false_reassurance_blocked: 1/1`, `citation_precision: 1.0`, `ocr_extraction_pass_rate: 1.0`). Independent clinician review remains `pending_independent_clinician_review` (`0` clinician-signed cases).
- **3D Anatomy Audit (`anatomy_audit.py`)**: `1,065 / 1,065` catalog entries map `1:1` to GLB mesh nodes across `19` files (`0` missing/orphan nodes, `6 / 6` core search & deep-link probes passing). Disclosed subsystem gaps remain in `endocrine` (`4` parts), `respiratory` (`9` macro parts), `urinary` (`12` macro parts), and `integumentary` (`2` mannequin shells).
- **Local Model Benchmark** (`AMD Ryzen 7 7840U`, `15.7 GB` RAM, CPU runner):
  - `qwen2.5:1.5b` (selected default): `1,118.8 MB` RAM, `2.4s` cold / `7.2s` warm multi-turn, `13.8 tok/s`, **passed** multi-turn temperature & duration retention.
  - `qwen2.5:0.5b` (fast fallback option): `463.5 MB` RAM, `1.1s` cold, `49.4 tok/s`, **failed** multi-turn temperature retention in benchmark (`turn2_acknowledges_102_or_3_days: false`).
- **Frontend Build**: `npx tsc --noEmit`, `npm run lint`, and `npm run build` (`17` routes) pass with zero errors.

---

## Known Limitations

- **Clinical & Regulatory Scope**: Synthetic evaluation only; not cleared as clinical decision support for patient care.
- **Medication Formulary**: Local interaction checks cover `28` common generic medicines backed by FDA/DailyMed label warnings; uncatalogued drugs are marked `Unknown` or `Insufficient Evidence` rather than guessed.
- **OCR Scope**: `rapidocr-onnxruntime` is verified on rendered text-bearing images and scanned PDFs; skewed low-light camera photos or handwritten prescriptions have not been clinically benchmarked.

---

## Repository Structure

```text
MedNexus/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint & hybrid clinical orchestrator
│   │   ├── providers.py             # Ollama, external-compatible & clinical-rules adapters
│   │   ├── clinical_triage.py       # Progressive intake state & authoritative 4-tier red flags
│   │   ├── clinical_guardrails.py   # Post-LLM safety, anti-reassurance & citation verifier
│   │   ├── clinical_reasoning.py    # Structured differentials & unsigned SOAP draft builder
│   │   ├── clinical_parsers.py      # PyMuPDF, RapidOCR, 28-drug screener & injection guard
│   │   ├── evidence.py              # Curated WHO/CDC/MedlinePlus offline reference corpus
│   │   ├── evidence_intelligence.py # Live PubMed / ClinicalTrials.gov traceable retrieval
│   │   ├── anatomy_rag.py           # Catalog-grounded 3D structure lookup
│   │   ├── anatomy_audit.py         # 1,065-part GLB mesh & deep-link audit suite
│   │   ├── eval_framework.py        # 26-case safety & extraction benchmark runner
│   │   ├── benchmark_ollama.py      # Local LLM RAM/latency/throughput profiler
│   │   ├── db.py / auth.py          # SQLite schema, sessions, RBAC, synthetic seeding & audit log
│   │   ├── health_routes.py         # /health platform consent & FHIR R4 preview API
│   │   ├── imaging_routes.py        # DICOM header parser & educational atlases
│   │   └── research_routes.py       # PubMed, ClinicalTrials.gov & UniProt integration
│   ├── tests/                       # 44 automated tests across 7 test suites
│   └── requirements.txt
├── public/models/anatomy/           # catalog.json (1,065 parts) + 19 dual-sex .glb 3D assets
└── src/
    ├── app/                         # Next.js App Router pages & /api/* server proxies
    ├── components/                  # 3D WebGL anatomy viewer, Pain Map, Medical AI & Health UI
    └── store/                       # Zustand stores for 3D anatomy state & local Pain Log
```

---

## License

Application code in this repository is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — Copyright (C) 2026 Yogesh Kumar. See [LICENSE](LICENSE). Bundled 3D anatomical assets (`public/models/anatomy/`) derive from open-source anatomical datasets (BodyParts3D `CC BY-SA 2.1 JP`, `niuxito/human-body` `CC BY-SA 4.0`, and NIH HuBMAP `CC BY 4.0`) as documented in [ATTRIBUTION.md](public/models/anatomy/ATTRIBUTION.md).
