"""Local Medical Imaging Intelligence routes (pure-Python DICOM Part 10 header/pixel parser + slice atlases)."""

from __future__ import annotations

import base64
import struct
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

router = APIRouter(prefix="/api/imaging", tags=["imaging"])


class DicomInspectResponse(BaseModel):
    valid_dicom: bool
    modality: str
    study_description: str
    body_part: str
    rows: int | None = None
    cols: int | None = None
    bits_allocated: int | None = None
    pixel_spacing: str | None = None
    window_center: float | None = None
    window_width: float | None = None
    samples_per_pixel: int = 1
    transfer_syntax_uid: str | None = None
    pixel_preview_data_url: str | None = None
    min_pixel: int | None = None
    max_pixel: int | None = None
    educational_notice: str = (
        "Local DICOM inspection only — anonymized header summary; not for primary clinical diagnosis."
    )


class SliceLandmark(BaseModel):
    part_id: str
    label: str
    system: str
    region_note: str


class AnatomicalSlicePreset(BaseModel):
    id: str
    title: str
    plane: str
    modality_example: str
    level_description: str
    clinical_focus: str
    normalized_y: float
    landmarks: list[SliceLandmark]


EDUCATIONAL_SLICE_PRESETS: list[AnatomicalSlicePreset] = [
    AnatomicalSlicePreset(
        id="cranial-axial",
        title="Cranial Vault & Basal Ganglia (Axial)",
        plane="Axial (Transverse)",
        modality_example="Brain MRI T1/T2 & Non-Contrast Head CT",
        level_description="Mid-cranial level passing through frontal lobes, lateral ventricles, thalamus, and occipital lobe.",
        clinical_focus="Evaluates ventricular symmetry, midline shift, cortical sulci, and thalamic/basal ganglia integrity.",
        normalized_y=0.92,
        landmarks=[
            SliceLandmark(part_id="FMA61822", label="Cerebral hemispheres", system="nervous", region_note="Bilateral cortex & subcortical white matter"),
            SliceLandmark(part_id="FMA258714", label="Thalamus", system="nervous", region_note="Paired deep gray matter relay nuclei"),
            SliceLandmark(part_id="FMA78449", label="Lateral ventricle", system="nervous", region_note="CSF-filled symmetric cavities"),
        ],
    ),
    AnatomicalSlicePreset(
        id="thorax-cardiac-axial",
        title="Mid-Thorax & Heart-Lung Mediastinum (Axial)",
        plane="Axial (Transverse)",
        modality_example="Chest CT (Lung & Mediastinal Windows)",
        level_description="T5–T7 thoracic level intersecting sternum anteriorly, bilateral lung fields, heart chambers, and thoracic aorta.",
        clinical_focus="Assesses cardiothoracic ratio, pericardial contour, bronchial tree, and pulmonary parenchymal aeration.",
        normalized_y=0.73,
        landmarks=[
            SliceLandmark(part_id="FMA7088", label="Heart", system="cardiovascular", region_note="Middle mediastinum anterior to descending aorta"),
            SliceLandmark(part_id="FMA7195", label="Lung", system="respiratory", region_note="Paired pleural cavities flanking mediastinum"),
            SliceLandmark(part_id="FMA7485", label="Sternum", system="skeletal", region_note="Anterior thoracic wall landmark"),
        ],
    ),
    AnatomicalSlicePreset(
        id="upper-abdomen-axial",
        title="Upper Abdomen: Liver, Stomach & Kidneys (Axial)",
        plane="Axial (Transverse)",
        modality_example="Contrast-Enhanced Abdominal CT",
        level_description="T12–L1 level traversing right/left hepatic lobes, stomach/pancreas, spleen, and bilateral renal hila.",
        clinical_focus="Visualizes hepatobiliary contour, spleen size, pancreatic bed, adrenal glands, and renal cortex.",
        normalized_y=0.61,
        landmarks=[
            SliceLandmark(part_id="FMA7197", label="Liver", system="digestive", region_note="Right upper quadrant subdiaphragmatic parenchyma"),
            SliceLandmark(part_id="FMA7198nsn", label="Pancreas", system="digestive", region_note="Retroperitoneal organ anterior to L1/aorta"),
            SliceLandmark(part_id="FMA7196", label="Spleen", system="lymphatic", region_note="Left upper quadrant intraperitoneal organ"),
            SliceLandmark(part_id="FMA7204", label="Kidney", system="urinary", region_note="Bilateral retroperitoneal T12–L3 fossae"),
        ],
    ),
    AnatomicalSlicePreset(
        id="female-pelvis-sagittal",
        title="Female Lesser Pelvis & Uterovesical Plane (Sagittal / Axial)",
        plane="Mid-Sagittal & Axial",
        modality_example="Pelvic T2-Weighted MRI",
        level_description="Shows anterior pubic symphysis, urinary bladder, anteverted uterus/cervix, vaginal canal, and posterior sacrum.",
        clinical_focus="Demonstrates uterine zonal anatomy, bladder-uterine spatial relation, and pelvic floor alignment.",
        normalized_y=0.49,
        landmarks=[
            SliceLandmark(part_id="VH_F_body_of_uterus", label="Body of uterus", system="reproductive", region_note="Superior-posterior to urinary bladder dome"),
            SliceLandmark(part_id="VH_F_fundus_of_urinary_bladder_dome", label="Urinary bladder — dome (Female)", system="urinary", region_note="Anterior retropubic pelvic compartment"),
            SliceLandmark(part_id="VH_F_sacrum", label="Sacrum (Female)", system="skeletal", region_note="Posterior pelvic wall"),
        ],
    ),
]


def _render_pgm_data_url(width: int, height: int, gray_bytes: bytes) -> str:
    """Encodes an 8-bit grayscale image as a lightweight inline PGM data/canvas-free SVG/BMP data URL."""
    # Build minimal uncompressed 24-bit BMP (universally decodable by <img> in every browser without PIL/Pillow!)
    row_stride = (width * 3 + 3) & ~3
    pixel_array_size = row_stride * height
    file_size = 54 + pixel_array_size
    hdr = struct.pack(
        "<2sIHHI IiiHHIIIIII",
        b"BM",
        file_size,
        0,
        0,
        54,
        40,
        width,
        -height,  # top-down rows
        1,
        24,
        0,
        pixel_array_size,
        2835,
        2835,
        0,
        0,
    )
    out = bytearray(hdr)
    pad = b"\x00" * (row_stride - width * 3)
    for y in range(height):
        row_start = y * width
        for x in range(width):
            g = gray_bytes[row_start + x]
            out.extend((g, g, g))
        if pad:
            out.extend(pad)
    b64 = base64.b64encode(bytes(out)).decode("ascii")
    return f"data:image/bmp;base64,{b64}"


def parse_dicom_part10(raw: bytes) -> DicomInspectResponse:
    """Safely extracts core imaging metadata and uncompressed pixel preview from DICOM Part 10 bytes."""
    if len(raw) < 132 or raw[128:132] != b"DICM":
        raise ValueError("Missing DICOM Part 10 'DICM' header magic bytes at offset 128.")

    pos = 132
    n = len(raw)
    explicit_vr = True
    tags: dict[tuple[int, int], bytes] = {}
    long_vrs = {b"OB", b"OD", b"OF", b"OL", b"OW", b"SQ", b"UC", b"UN", b"UR", b"UT"}

    while pos + 8 <= n:
        group, elem = struct.unpack_from("<HH", raw, pos)
        pos += 4

        # Switch away from Explicit VR Little Endian if meta group finishes with implicit transfer syntax
        ts_uid = tags.get((0x0002, 0x0010), b"").decode("ascii", errors="ignore").strip("\x00 ")
        if group > 0x0002 and ts_uid == "1.2.840.10008.1.2":
            explicit_vr = False

        if group == 0xFFFE:
            # Item delimiter
            if pos + 4 <= n:
                length = struct.unpack_from("<I", raw, pos)[0]
                pos += 4
                if length != 0xFFFFFFFF and pos + length <= n:
                    pos += length
                continue
            break

        if explicit_vr:
            if pos + 2 > n:
                break
            vr = raw[pos : pos + 2]
            pos += 2
            if vr in long_vrs:
                if pos + 6 > n:
                    break
                pos += 2  # reserved
                length = struct.unpack_from("<I", raw, pos)[0]
                pos += 4
            else:
                if pos + 2 > n:
                    break
                length = struct.unpack_from("<H", raw, pos)[0]
                pos += 2
        else:
            if pos + 4 > n:
                break
            length = struct.unpack_from("<I", raw, pos)[0]
            pos += 4

        if length == 0xFFFFFFFF:
            # Undefined length encapsulated pixel data or sequence
            if (group, elem) == (0x7FE0, 0x0010):
                tags[(group, elem)] = b""
            break

        if pos + length > n:
            break
        val = raw[pos : pos + length]
        pos += length
        tags[(group, elem)] = val
        if (group, elem) == (0x7FE0, 0x0010):
            break

    def _str(tag: tuple[int, int], default: str = "") -> str:
        val = tags.get(tag)
        if not val:
            return default
        return val.decode("utf-8", errors="ignore").replace("\x00", "").strip() or default

    def _u16(tag: tuple[int, int]) -> int | None:
        val = tags.get(tag)
        if val and len(val) >= 2:
            return struct.unpack_from("<H", val, 0)[0]
        return None

    def _first_float(tag: tuple[int, int]) -> float | None:
        s = _str(tag)
        if not s:
            return None
        try:
            return float(s.split("\\")[0])
        except ValueError:
            return None

    modality = _str((0x0008, 0x0060), "Unknown")
    study_desc = _str((0x0008, 0x1030), "Local DICOM Study")
    body_part = _str((0x0018, 0x0015), "Unspecified")
    rows = _u16((0x0028, 0x0010))
    cols = _u16((0x0028, 0x0011))
    bits = _u16((0x0028, 0x0100))
    pixel_rep = _u16((0x0028, 0x0103)) or 0
    spp = _u16((0x0028, 0x0002)) or 1
    spacing = _str((0x0028, 0x0030), "") or None
    wc = _first_float((0x0028, 0x1050))
    ww = _first_float((0x0028, 0x1051))
    ts_uid = _str((0x0002, 0x0010), "") or None

    preview_url: str | None = None
    min_px: int | None = None
    max_px: int | None = None
    px_bytes = tags.get((0x7FE0, 0x0010))
    if px_bytes and rows and cols and rows <= 2048 and cols <= 2048 and spp == 1:
        count = rows * cols
        if bits == 8 and len(px_bytes) >= count:
            vals = px_bytes[:count]
            min_px, max_px = min(vals), max(vals)
            span = max(1, max_px - min_px)
            norm = bytes(int((b - min_px) * 255 / span) for b in vals)
            preview_url = _render_pgm_data_url(cols, rows, norm)
        elif bits == 16 and len(px_bytes) >= count * 2:
            fmt = f"<{count}{'h' if pixel_rep == 1 else 'H'}"
            unpacked = struct.unpack_from(fmt, px_bytes, 0)
            min_px, max_px = min(unpacked), max(unpacked)
            c_val = wc if wc is not None else (min_px + max_px) / 2.0
            w_val = ww if (ww is not None and ww > 0) else max(1.0, float(max_px - min_px))
            low = c_val - w_val / 2.0
            inv_w = 255.0 / w_val
            norm = bytes(
                0 if v <= low else (255 if v >= low + w_val else int((v - low) * inv_w))
                for v in unpacked
            )
            preview_url = _render_pgm_data_url(cols, rows, norm)

    return DicomInspectResponse(
        valid_dicom=True,
        modality=modality,
        study_description=study_desc,
        body_part=body_part,
        rows=rows,
        cols=cols,
        bits_allocated=bits,
        pixel_spacing=spacing,
        window_center=wc,
        window_width=ww,
        samples_per_pixel=spp,
        transfer_syntax_uid=ts_uid,
        pixel_preview_data_url=preview_url,
        min_pixel=min_px,
        max_pixel=max_px,
    )


@router.post("/inspect-dicom", response_model=DicomInspectResponse)
async def inspect_dicom_file(request: Request) -> DicomInspectResponse:
    """Reads a user-uploaded DICOM (.dcm) locally without storing PHI on disk."""
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        body = await request.json()
        b64 = body.get("content_base64", "")
        try:
            raw = base64.b64decode(b64)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid base64 DICOM payload.") from exc
    else:
        raw = await request.body()
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="DICOM file exceeds 25 MB local limit.")
    try:
        return parse_dicom_part10(raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/educational-atlases", response_model=list[AnatomicalSlicePreset])
def list_educational_slice_presets() -> list[AnatomicalSlicePreset]:
    """Returns cross-sectional anatomical landmarks synchronized to BodyParts3D & HuBMAP IDs."""
    return EDUCATIONAL_SLICE_PRESETS
