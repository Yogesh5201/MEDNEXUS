"""Tests for Medical Imaging (DICOM Part 10) and Biomedical Research endpoints."""

import os
import struct
import unittest
from fastapi.testclient import TestClient

from app.main import app


def _make_minimal_dicom(rows: int = 8, cols: int = 8, modality: str = "CT") -> bytes:
    """Constructs a valid Explicit-VR Little-Endian DICOM Part 10 buffer in memory."""
    buf = bytearray(128) + bytearray(b"DICM")

    def add_str(group: int, elem: int, vr: bytes, value: str) -> None:
        data = value.encode("ascii")
        if len(data) % 2 == 1:
            data += b" "
        buf.extend(struct.pack("<HH2sH", group, elem, vr, len(data)))
        buf.extend(data)

    def add_u16(group: int, elem: int, val: int) -> None:
        buf.extend(struct.pack("<HH2sH", group, elem, b"US", 2))
        buf.extend(struct.pack("<H", val))

    add_str(0x0002, 0x0010, b"UI", "1.2.840.10008.1.2.1\x00")
    add_str(0x0008, 0x0060, b"CS", modality)
    add_str(0x0008, 0x1030, b"LO", "Thorax Synthetic Phantom")
    add_str(0x0018, 0x0015, b"CS", "CHEST")
    add_u16(0x0028, 0x0002, 1)
    add_u16(0x0028, 0x0010, rows)
    add_u16(0x0028, 0x0011, cols)
    add_u16(0x0028, 0x0100, 8)
    add_u16(0x0028, 0x0103, 0)
    add_str(0x0028, 0x0030, b"DS", "0.75\\0.75")

    pixels = bytes((i * 4) % 255 for i in range(rows * cols))
    buf.extend(struct.pack("<HH2sHI", 0x7FE0, 0x0010, b"OB", 0, len(pixels)))
    buf.extend(pixels)
    return bytes(buf)


class TestImagingAndResearch(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_dicom_inspect_parses_headers_and_renders_preview(self) -> None:
        raw_dcm = _make_minimal_dicom(16, 16, "CT")
        resp = self.client.post(
            "/api/imaging/inspect-dicom",
            content=raw_dcm,
            headers={"content-type": "application/dicom"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["valid_dicom"])
        self.assertEqual(data["modality"], "CT")
        self.assertEqual(data["rows"], 16)
        self.assertEqual(data["cols"], 16)
        self.assertEqual(data["pixel_spacing"], "0.75\\0.75")
        self.assertTrue(data["pixel_preview_data_url"].startswith("data:image/bmp;base64,"))

    def test_dicom_inspect_rejects_non_dicom(self) -> None:
        resp = self.client.post(
            "/api/imaging/inspect-dicom",
            content=b"hello world",
            headers={"content-type": "application/octet-stream"},
        )
        self.assertEqual(resp.status_code, 400)

    def test_educational_atlases_include_anatomy_links(self) -> None:
        resp = self.client.get("/api/imaging/educational-atlases")
        self.assertEqual(resp.status_code, 200)
        presets = resp.json()
        self.assertGreaterEqual(len(presets), 4)
        self.assertTrue(any(p["id"] == "female-pelvis-sagittal" for p in presets))

    def test_research_search_and_synthesis_offline_safe(self) -> None:
        prev = os.environ.get("MEDNEXUS_OFFLINE_RESEARCH")
        os.environ["MEDNEXUS_OFFLINE_RESEARCH"] = "1"
        try:
            resp = self.client.get("/api/research/search", params={"q": "uterus", "source": "all"})
            self.assertEqual(resp.status_code, 200)
            payload = resp.json()
            self.assertTrue(payload["fallback_used"])
            self.assertGreaterEqual(len(payload["results"]), 1)
            self.assertEqual(payload["results"][0]["anatomy_part_id"], "VH_F_body_of_uterus")

            syn = self.client.post(
                "/api/research/summarize-evidence",
                json={"query": "uterus", "audience_mode": "public", "items": payload["results"][:2]},
            )
            self.assertEqual(syn.status_code, 200)
            self.assertIn("not medical advice", syn.json()["disclaimer"].lower())
        finally:
            if prev is None:
                os.environ.pop("MEDNEXUS_OFFLINE_RESEARCH", None)
            else:
                os.environ["MEDNEXUS_OFFLINE_RESEARCH"] = prev


if __name__ == "__main__":
    unittest.main()
