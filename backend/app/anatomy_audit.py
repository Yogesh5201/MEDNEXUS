"""Programmatic Phase 5 Audit of the 1,065-structure 3D Anatomy Catalog & GLB mappings."""

from __future__ import annotations

import collections
import json
from pathlib import Path
import struct
from typing import Any

from .anatomy_rag import find_anatomy_structures


def _read_glb_node_names(glb_path: Path) -> set[str]:
    data = glb_path.read_bytes()
    if len(data) < 20:
        return set()
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20 : 20 + json_len].decode("utf-8"))
    return {n.get("name") for n in gltf.get("nodes", []) if n.get("name")}


def run_anatomy_catalog_audit() -> dict[str, Any]:
    """Audits every catalog entry, GLB mesh correspondence, sex mapping, search, and missing coverage."""
    root = Path(__file__).resolve().parents[2]
    anat_dir = root / "public" / "models" / "anatomy"
    cat_path = anat_dir / "catalog.json"
    cat = json.loads(cat_path.read_text(encoding="utf-8"))

    parts: list[dict[str, Any]] = cat.get("parts", [])
    concepts: list[dict[str, Any]] = cat.get("concepts", [])
    systems: list[dict[str, Any]] = cat.get("systems", [])

    id_counts = collections.Counter(p.get("id") for p in parts)
    duplicate_ids = sorted(k for k, v in id_counts.items() if v > 1)
    missing_names = [p.get("id") for p in parts if not (p.get("name") or "").strip()]
    missing_systems = [p.get("id") for p in parts if not (p.get("system") or "").strip()]
    invalid_concepts = [
        p.get("id") for p in parts if not (0 <= int(p.get("conceptIndex", -1)) < len(concepts))
    ]
    missing_groups = [p.get("id") for p in parts if not (p.get("group") or "").strip()]

    # Verify Male / Female / Shared segmentation & parent-concept descriptions
    sex_counts = dict(collections.Counter(p.get("sex") for p in parts))
    system_counts = dict(collections.Counter(p.get("system") for p in parts))
    female_only_groups = sorted({p.get("group", "") for p in parts if p.get("sex") == "female"})
    male_only_groups = sorted({p.get("group", "") for p in parts if p.get("sex") == "male"})

    # 1:1 GLB mesh correspondence check across all 19 GLB files
    by_model: dict[str, list[str]] = collections.defaultdict(list)
    for p in parts:
        by_model[str(p.get("modelFile", ""))].append(str(p.get("id", "")))

    missing_glb_files: list[str] = []
    missing_mesh_nodes: list[str] = []
    orphan_mesh_nodes: list[dict[str, Any]] = []
    for model_file, expected_ids in sorted(by_model.items()):
        glb_path = anat_dir / f"{model_file}.glb"
        if not glb_path.exists():
            missing_glb_files.append(model_file)
            continue
        actual_nodes = _read_glb_node_names(glb_path)
        expected_set = set(expected_ids)
        for pid in expected_ids:
            if pid not in actual_nodes:
                missing_mesh_nodes.append(f"{model_file}:{pid}")
        extra = sorted(actual_nodes - expected_set)
        if extra:
            orphan_mesh_nodes.append({"model_file": model_file, "extra_nodes": extra[:10]})

    # Search accuracy & deep-link (/anatomy?part=<id>) resolution audit
    search_probes = [
        ("pancreas", "FMA7198nsn"),
        ("liver", "FMA7197"),
        ("heart", "FMA7274"),
        ("kidney", "FMA7204"),
        ("uterus", "VH_F_body_of_uterus"),
        ("prostate", "FMA9600"),
    ]
    by_id = {p["id"]: p for p in parts}
    search_checks: list[dict[str, Any]] = []
    search_passed = 0
    for term, expected_id in search_probes:
        _, matches = find_anatomy_structures(term, max_results=5)
        hit = any(m.part_id == expected_id for m in matches)
        deep_link_valid = expected_id in by_id and bool(by_id[expected_id].get("modelFile"))
        ok = hit and deep_link_valid
        if ok:
            search_passed += 1
        search_checks.append({
            "query": term,
            "expected_id": expected_id,
            "matched_in_top_5": hit,
            "deep_link_resolvable": deep_link_valid,
            "top_result": matches[0].name if matches else None,
        })

    # Explicit clinical honesty: catalog completeness & missing structure disclosure
    coverage_gaps = [
        {
            "system": "endocrine",
            "part_count": system_counts.get("endocrine", 0),
            "limitation": "Includes only 4 entries (e.g., thymus/thyroid/pancreas subset); lacks granular adrenal, parathyroid, pituitary, and pancreatic islet subdivisions.",
        },
        {
            "system": "respiratory",
            "part_count": system_counts.get("respiratory", 0),
            "limitation": "Includes 9 macro-airway/lung parts (trachea, main bronchi, lungs); lacks segmental bronchioles and alveolar microanatomy.",
        },
        {
            "system": "integumentary",
            "part_count": system_counts.get("integumentary", 0),
            "limitation": "Contains 2 neutral male/female external mannequin shells; no epidermal, dermal, or subcutaneous microvascular layers.",
        },
        {
            "system": "urinary",
            "part_count": system_counts.get("urinary", 0),
            "limitation": "Macro kidneys, ureters, and bladder only; no nephron/glomerular or sex-differentiated male distal urethral detail.",
        },
        {
            "system": "skeletal_pelvis_male_female",
            "part_count": len([p for p in parts if "pelvis" in str(p.get("modelFile", ""))]),
            "limitation": "Female pelvic bone proportions use dedicated female_pelvis.glb; male mode relies on shared skeletal.glb bony pelvis.",
        },
    ]

    return {
        "catalog_summary": {
            "total_parts": len(parts),
            "total_concepts": len(concepts),
            "total_systems": len(systems),
            "glb_files_checked": len(by_model),
            "sex_distribution": sex_counts,
            "system_distribution": system_counts,
        },
        "integrity_checks": {
            "unique_ids": len(duplicate_ids) == 0,
            "duplicate_ids_count": len(duplicate_ids),
            "missing_names_count": len(missing_names),
            "missing_systems_count": len(missing_systems),
            "invalid_concept_indices_count": len(invalid_concepts),
            "missing_groups_count": len(missing_groups),
            "missing_glb_files": missing_glb_files,
            "missing_mesh_nodes_count": len(missing_mesh_nodes),
            "orphan_mesh_nodes": orphan_mesh_nodes,
            "female_specific_groups": female_only_groups,
            "male_specific_groups": male_only_groups,
        },
        "search_and_deeplink_audit": {
            "total_probes": len(search_probes),
            "passed_probes": search_passed,
            "probes": search_checks,
        },
        "honest_completeness_gaps": coverage_gaps,
    }
