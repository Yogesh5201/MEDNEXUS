"""Phase 2 (Traceable Evidence) & Phase 5 (1,065-Part 3D Anatomy Catalog) Audit Tests."""

import asyncio
import unittest
from fastapi.testclient import TestClient

from app.anatomy_audit import run_anatomy_catalog_audit
from app.evidence_intelligence import retrieve_traceable_evidence
from app.main import app


class TestAnatomyAndEvidenceAudit(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_01_all_1065_anatomy_parts_unique_and_1to1_glb_meshes(self) -> None:
        audit = run_anatomy_catalog_audit()
        summary = audit["catalog_summary"]
        integrity = audit["integrity_checks"]
        search = audit["search_and_deeplink_audit"]

        self.assertEqual(summary["total_parts"], 1065)
        self.assertEqual(summary["total_systems"], 11)
        self.assertEqual(summary["glb_files_checked"], 19)
        self.assertTrue(integrity["unique_ids"])
        self.assertEqual(integrity["missing_names_count"], 0)
        self.assertEqual(integrity["missing_systems_count"], 0)
        self.assertEqual(integrity["invalid_concept_indices_count"], 0)
        self.assertEqual(integrity["missing_glb_files"], [])
        self.assertEqual(integrity["missing_mesh_nodes_count"], 0)
        self.assertEqual(integrity["orphan_mesh_nodes"], [])
        self.assertEqual(search["passed_probes"], search["total_probes"])
        # Honest completeness disclosures present for limited subsystems
        self.assertGreaterEqual(len(audit["honest_completeness_gaps"]), 4)

    def test_02_anatomy_audit_endpoint(self) -> None:
        resp = self.client.get("/api/ai/anatomy-audit")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["catalog_summary"]["total_parts"], 1065)
        self.assertEqual(data["integrity_checks"]["missing_mesh_nodes_count"], 0)

    def test_03_traceable_evidence_metadata_fields_present(self) -> None:
        cites, docs, prov = asyncio.run(
            retrieve_traceable_evidence("fever and cough", include_live_pubmed=False)
        )
        self.assertGreaterEqual(len(cites), 1)
        first = cites[0]
        self.assertTrue(bool(first.title))
        self.assertTrue(bool(first.source_organization))
        self.assertTrue(bool(first.published_or_updated))
        self.assertTrue(bool(first.supporting_passage))
        self.assertTrue(bool(first.evidence_type))
        self.assertTrue(bool(first.limitations))
        self.assertIn(first.freshness_status, ("current", "outdated", "incomplete", "conflicting"))


if __name__ == "__main__":
    unittest.main()
