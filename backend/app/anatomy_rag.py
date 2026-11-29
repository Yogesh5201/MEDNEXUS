"""Real anatomy-aware lookup backed strictly by public/models/anatomy/catalog.json (no fabricated anatomy)."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import json
from pathlib import Path
import re


@dataclass(frozen=True)
class AnatomyMatch:
    part_id: str
    name: str
    system: str
    group: str
    sex: str
    description: str
    facts: list[tuple[str, str]]


# Verified regional clinical-anatomy mappings using actual BodyParts3D / HuBMAP IDs
REGION_PART_MAP: dict[str, tuple[str, list[str]]] = {
    "upper right abdomen": (
        "Right Upper Quadrant (RUQ) / Subcostal Region",
        ["FMA7197", "FMA7202", "FMA7204", "FMA7206"],  # Liver, Gallbladder, Kidney, Duodenum
    ),
    "ruq": (
        "Right Upper Quadrant (RUQ)",
        ["FMA7197", "FMA7202", "FMA7204", "FMA7206"],
    ),
    "upper left abdomen": (
        "Left Upper Quadrant (LUQ)",
        ["FMA7148", "FMA7196", "FMA7198nsn", "FMA7205"],  # Stomach, Spleen, Pancreas, Kidney
    ),
    "epigastric": (
        "Epigastric / Upper Central Abdomen",
        ["FMA7148", "FMA7198nsn", "FMA7131", "FMA7197"],
    ),
    "lower right abdomen": (
        "Right Lower Quadrant (RLQ) / Iliac Fossa",
        ["FMA14542", "FMA15572", "VH_F_right_ovary"],
    ),
    "lower abdomen": (
        "Suprapubic / Lesser Pelvis",
        ["FMA15900", "VH_F_body_of_uterus", "VH_F_fundus_of_urinary_bladder_dome"],
    ),
    "pelvic": (
        "Pelvic Cavity",
        ["VH_F_body_of_uterus", "VH_F_left_ovary", "FMA15900", "FMA9600"],
    ),
    "chest": (
        "Thoracic Cage & Mediastinum",
        ["FMA7274", "FMA7333", "FMA7487", "FMA7131"],  # Heart (wall), Lung lobe, Sternum body, Esophagus
    ),
    "back": (
        "Vertebral Column & Paraspinal / Renal Region",
        ["FMA13076", "FMA7204", "FMA7205", "VH_M_C1_segment_of_cervical_spinal_cord"],
    ),
    "flank": (
        "Retroperitoneal Flank & Renal Fossae",
        ["FMA7204", "FMA7205", "FMA15571", "FMA15572"],
    ),
    "throat": (
        "Pharynx, Laryngeal Cartilage & Cervical Region",
        ["FMA55099", "FMA7394", "NIH_M_Lymph_Node_Cervical_L"],
    ),
    "knee": (
        "Knee Joint & Extensor Compartment",
        ["FMA24474", "FMA24477", "FMA24486"],
    ),
    "head": (
        "Cranial Vault & Cerebrum",
        ["FMA61822", "FMA67944", "FMA258714"],
    ),
}


@lru_cache(maxsize=1)
def _load_catalog() -> dict:
    catalog_path = (
        Path(__file__).resolve().parents[2]
        / "public"
        / "models"
        / "anatomy"
        / "catalog.json"
    )
    if not catalog_path.exists():
        return {"systems": [], "concepts": [], "parts": []}
    return json.loads(catalog_path.read_text(encoding="utf-8"))


def find_anatomy_structures(query: str, max_results: int = 5) -> tuple[str | None, list[AnatomyMatch]]:
    """
    Matches clinical regions or organ names against the real MEDNEXUS catalog.json.
    Returns (matched_region_label, list[AnatomyMatch]).
    """
    cat = _load_catalog()
    parts = cat.get("parts", [])
    concepts = cat.get("concepts", [])
    by_id = {p["id"]: p for p in parts}

    q_low = query.lower()
    region_label: str | None = None
    out: list[AnatomyMatch] = []
    seen_concepts: set[int] = set()
    seen_ids: set[str] = set()

    def _to_match(part: dict) -> AnatomyMatch:
        c_idx = part.get("conceptIndex", -1)
        concept = concepts[c_idx] if 0 <= c_idx < len(concepts) else {}
        facts_raw = concept.get("facts") or []
        facts = [
            (str(f[0]), str(f[1]))
            for f in facts_raw
            if isinstance(f, (list, tuple)) and len(f) >= 2
        ]
        return AnatomyMatch(
            part_id=part["id"],
            name=part.get("name") or concept.get("name") or part["id"],
            system=part.get("system", "skeletal"),
            group=concept.get("group") or part.get("group") or "",
            sex=part.get("sex", "shared"),
            description=concept.get("description") or "",
            facts=facts,
        )

    # 1. Exact regional lookup first (e.g. "upper right abdomen")
    for reg_key, (label, ids) in REGION_PART_MAP.items():
        if reg_key in q_low:
            region_label = label
            for pid in ids:
                if pid in by_id and pid not in seen_ids:
                    p = by_id[pid]
                    seen_ids.add(pid)
                    seen_concepts.add(p.get("conceptIndex", -1))
                    out.append(_to_match(p))
            break

    if region_label and len(out) >= 3:
        return region_label, out[:max_results]

    # 2. Direct organ / structure name token matching from catalog.json
    stop = {
        "what", "does", "explain", "function", "pain", "have", "hurt", "hurts",
        "ache", "about", "where", "upper", "lower", "right", "left", "side",
        "feel", "feeling", "my", "the", "and", "with", "for", "from", "since",
        "abdomen", "abdominal",
    }
    tokens = [t for t in re.findall(r"[a-z0-9]+", q_low) if len(t) >= 4 and t not in stop]
    if tokens and len(out) < max_results:
        scored: list[tuple[int, dict]] = []
        for p in parts:
            name_low = p.get("name", "").lower()
            raw_low = p.get("englishRaw", "").lower()
            score = 0
            for tok in tokens:
                if tok == name_low:
                    score += 10
                elif tok in name_low:
                    score += 4
                elif tok in raw_low:
                    score += 2
            if score > 0:
                scored.append((score, p))

        scored.sort(key=lambda pair: (-pair[0], len(pair[1].get("name", ""))))
        for _, p in scored:
            c_idx = p.get("conceptIndex", -1)
            if p["id"] in seen_ids or (c_idx >= 0 and c_idx in seen_concepts):
                continue
            seen_ids.add(p["id"])
            if c_idx >= 0:
                seen_concepts.add(c_idx)
            out.append(_to_match(p))
            if len(out) >= max_results:
                break

    return region_label, out[:max_results]
