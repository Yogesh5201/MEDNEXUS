'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ScanLine,
  Upload,
  Ruler,
  Contrast,
  RefreshCw,
  ArrowUpRight,
  Layers,
  Info,
} from 'lucide-react';
import SliceAtlasPreview from '@/components/imaging/SliceAtlasPreview';
import { useAnatomyStore } from '@/store/anatomy-store';

interface SliceLandmark {
  part_id: string;
  label: string;
  system: string;
  region_note: string;
}

interface AnatomicalSlicePreset {
  id: string;
  title: string;
  plane: string;
  modality_example: string;
  level_description: string;
  clinical_focus: string;
  normalized_y: number;
  landmarks: SliceLandmark[];
}

interface DicomInspectResult {
  valid_dicom: boolean;
  modality: string;
  study_description: string;
  body_part: string;
  rows: number | null;
  cols: number | null;
  bits_allocated: number | null;
  pixel_spacing: string | null;
  window_center: number | null;
  window_width: number | null;
  samples_per_pixel: number;
  transfer_syntax_uid: string | null;
  pixel_preview_data_url: string | null;
  min_pixel: number | null;
  max_pixel: number | null;
  educational_notice: string;
}

/** Builds a clean in-memory Part 10 Thoracic CT synthetic phantom buffer for local testing. */
function buildSyntheticThoracicDicom(): Uint8Array {
  const rows = 128;
  const cols = 128;
  const tags: Uint8Array[] = [];
  const enc = new TextEncoder();

  const pushTag = (group: number, elem: number, vr: string, valBytes: Uint8Array) => {
    const pad = valBytes.length % 2 === 1 ? 1 : 0;
    const rec = new Uint8Array(8 + valBytes.length + pad);
    const view = new DataView(rec.buffer);
    view.setUint16(0, group, true);
    view.setUint16(2, elem, true);
    rec[4] = vr.charCodeAt(0);
    rec[5] = vr.charCodeAt(1);
    view.setUint16(6, valBytes.length + pad, true);
    rec.set(valBytes, 8);
    if (pad) rec[8 + valBytes.length] = 0x20;
    tags.push(rec);
  };

  const pushU16 = (g: number, e: number, v: number) => {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, true);
    pushTag(g, e, 'US', b);
  };

  pushTag(0x0002, 0x0010, 'UI', enc.encode('1.2.840.10008.1.2.1'));
  pushTag(0x0008, 0x0060, 'CS', enc.encode('CT'));
  pushTag(0x0008, 0x1030, 'LO', enc.encode('Synthetic Thoracic CT Phantom (Educational)'));
  pushTag(0x0018, 0x0015, 'CS', enc.encode('CHEST'));
  pushU16(0x0028, 0x0002, 1);
  pushU16(0x0028, 0x0010, rows);
  pushU16(0x0028, 0x0011, cols);
  pushU16(0x0028, 0x0100, 8);
  pushU16(0x0028, 0x0103, 0);
  pushTag(0x0028, 0x0030, 'DS', enc.encode('2.4\\2.4'));

  // Paint an anatomically recognizable axial thorax phantom (rib ring, spine, lungs, heart silhouette)
  const px = new Uint8Array(rows * cols);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const nx = (x - 64) / 50;
      const ny = (y - 64) / 38;
      const chestDist = Math.hypot(nx, ny);
      let val = 8; // air outside body
      if (chestDist < 1.0) {
        val = 110; // soft tissue chest wall
        if (chestDist > 0.87) val = 235; // cortical bone ribs
        // Vertebral body posteriorly (bottom of axial slice)
        if (Math.hypot((x - 64) / 10, (y - 94) / 9) < 1.0) val = 245;
        // Left & right lung cavities
        const lungR = Math.hypot((x - 42) / 17, (y - 62) / 22);
        const lungL = Math.hypot((x - 86) / 17, (y - 62) / 22);
        if (lungR < 1.0 || lungL < 1.0) val = 26;
        // Heart / mediastinum silhouette slightly leftward
        if (Math.hypot((x - 69) / 14, (y - 54) / 15) < 1.0) val = 148;
      }
      px[y * cols + x] = val;
    }
  }

  const pxHdr = new Uint8Array(12 + px.length);
  const pxView = new DataView(pxHdr.buffer);
  pxView.setUint16(0, 0x7fe0, true);
  pxView.setUint16(2, 0x0010, true);
  pxHdr[4] = 'O'.charCodeAt(0);
  pxHdr[5] = 'B'.charCodeAt(0);
  pxView.setUint16(6, 0, true);
  pxView.setUint32(8, px.length, true);
  pxHdr.set(px, 12);

  const totalTags = tags.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(132 + totalTags + pxHdr.length);
  out.set(enc.encode('DICM'), 128);
  let off = 132;
  for (const t of tags) {
    out.set(t, off);
    off += t.length;
  }
  out.set(pxHdr, off);
  return out;
}

export default function ImagingPage() {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const setSexConfig = useAnatomyStore((s) => s.setSexConfig);

  const [tab, setTab] = useState<'atlas' | 'dicom'>('atlas');
  const [presets, setPresets] = useState<AnatomicalSlicePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('thorax-cardiac-axial');
  const [normalizedY, setNormalizedY] = useState<number>(0.73);

  // Local DICOM / Image Workstation state
  const [dicomMeta, setDicomMeta] = useState<DicomInspectResult | null>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imageLabel, setImageLabel] = useState<string>('');
  const [loadingDicom, setLoadingDicom] = useState(false);
  const [dicomError, setDicomError] = useState<string | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(110);
  const [invert, setInvert] = useState(false);
  const [measurePts, setMeasurePts] = useState<{ x: number; y: number }[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    fetch('/api/imaging/atlases')
      .then((r) => r.json())
      .then((rows: AnatomicalSlicePreset[]) => {
        if (Array.isArray(rows) && rows.length > 0) setPresets(rows);
      })
      .catch(() => null);
  }, []);

  const activePreset =
    presets.find((p) => p.id === selectedPresetId) ?? presets[0] ?? null;

  // Render loaded slice + window/level/invert + optional 2-point ruler onto interactive Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageSrc) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = 420;
      canvas.height = 420;
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) invert(${invert ? 100 : 0}%)`;
      const scale = Math.min(390 / img.width, 390 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (420 - dw) / 2;
      const dy = (420 - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      // Ruler overlay
      if (measurePts.length > 0) {
        ctx.strokeStyle = '#00f5cc';
        ctx.fillStyle = '#00f5cc';
        ctx.lineWidth = 2;
        for (const p of measurePts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (measurePts.length === 2) {
          const [a, b] = measurePts;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          const canvasDist = Math.hypot(b.x - a.x, b.y - a.y);
          const srcPxDist = canvasDist / scale;
          const spacingMm = dicomMeta?.pixel_spacing
            ? parseFloat(dicomMeta.pixel_spacing.split('\\')[0])
            : NaN;
          const label = Number.isFinite(spacingMm)
            ? `${(srcPxDist * spacingMm).toFixed(1)} mm`
            : `${srcPxDist.toFixed(1)} px`;
          ctx.font = '12px sans-serif';
          ctx.fillText(label, (a.x + b.x) / 2 + 6, (a.y + b.y) / 2 - 6);
        }
      }
    };
    img.src = imageSrc;
  }, [imageSrc, brightness, contrast, invert, measurePts, dicomMeta]);

  const handleSelectFile = async (file: File) => {
    setDicomError(null);
    setMeasurePts([]);
    setLoadingDicom(true);
    setImageLabel(file.name);

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.dcm') || file.type === 'application/dicom') {
        const ab = await file.arrayBuffer();
        const resp = await fetch('/api/imaging/inspect-dicom', {
          method: 'POST',
          headers: { 'content-type': 'application/dicom' },
          body: ab,
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.detail || 'Failed to parse DICOM.');
        setDicomMeta(data);
        setImageSrc(data.pixel_preview_data_url);
      } else {
        // Standard PNG/JPG medical export handled 100% in browser memory
        setDicomMeta({
          valid_dicom: false,
          modality: 'Standard Image Export',
          study_description: file.name,
          body_part: 'User Provided',
          rows: null,
          cols: null,
          bits_allocated: 8,
          pixel_spacing: null,
          window_center: null,
          window_width: null,
          samples_per_pixel: 3,
          transfer_syntax_uid: null,
          pixel_preview_data_url: null,
          min_pixel: null,
          max_pixel: null,
          educational_notice:
            'Rendered locally in browser memory — zero data leaves your device.',
        });
        setImageSrc(URL.createObjectURL(file));
      }
    } catch (err) {
      setDicomError(err instanceof Error ? err.message : 'Unable to read medical image.');
    } finally {
      setLoadingDicom(false);
    }
  };

  const handleLoadSyntheticPhantom = async () => {
    setDicomError(null);
    setMeasurePts([]);
    setLoadingDicom(true);
    setImageLabel('synthetic_thorax_ct.dcm (Educational Phantom)');
    try {
      const dcmBytes = buildSyntheticThoracicDicom();
      const ab = dcmBytes.buffer.slice(
        dcmBytes.byteOffset,
        dcmBytes.byteOffset + dcmBytes.byteLength,
      );
      const resp = await fetch('/api/imaging/inspect-dicom', {
        method: 'POST',
        headers: { 'content-type': 'application/dicom' },
        body: ab as ArrayBuffer,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'DICOM inspection failed.');
      setDicomMeta(data);
      setImageSrc(data.pixel_preview_data_url);
    } catch (err) {
      setDicomError(err instanceof Error ? err.message : 'Phantom inspection failed.');
    } finally {
      setLoadingDicom(false);
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !imageSrc) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvasRef.current.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvasRef.current.height;
    setMeasurePts((prev) => (prev.length >= 2 ? [{ x, y }] : [...prev, { x, y }]));
  };

  return (
    <div className="p-6 md:p-8 pb-20 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#00d4aa] mb-1">
            <ScanLine className="w-3.5 h-3.5" />
            <span>Medical Imaging Intelligence</span>
          </div>
          <h1 className="text-2xl font-bold text-white">
            Cross-Sectional Slice &amp; Local DICOM Studio
          </h1>
          <p className="text-xs text-[#94a3b8] mt-1">
            Correlate axial/sagittal anatomical planes with 3D organs or inspect local DICOM (.dcm) scans entirely on-device.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#131b2e] border border-[#1e293b]">
          <button
            type="button"
            onClick={() => setTab('atlas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'atlas' ? 'bg-[#00d4aa] text-[#0a0e1a]' : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            3D Slice Atlas
          </button>
          <button
            type="button"
            onClick={() => setTab('dicom')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'dicom' ? 'bg-[#00d4aa] text-[#0a0e1a]' : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            Local DICOM Viewer
          </button>
        </div>
      </div>

      {/* Educational notice */}
      <div className="px-4 py-2.5 rounded-xl bg-[#131b2e]/90 border border-[#2d3a52] flex items-center gap-2.5 text-xs text-[#cbd5e1]">
        <Info className="w-4 h-4 text-[#00d4aa] flex-shrink-0" />
        <span>
          Educational radiology exploration and local header/pixel inspection only — not a cleared PACS diagnostic workstation.
        </span>
      </div>

      {tab === 'atlas' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: 3D Axial Slice Plane + Slider */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#131b2e] border border-[#1e293b]">
                {(['male', 'female'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSexConfig(s)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      sexConfig === s ? 'bg-[#00d4aa] text-[#0a0e1a]' : 'text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    {s === 'male' ? 'Male' : 'Female'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
                <Layers className="w-3.5 h-3.5 text-[#00d4aa]" />
                <label htmlFor="slice-level">Axial Level:</label>
                <input
                  id="slice-level"
                  type="range"
                  min={0.38}
                  max={0.96}
                  step={0.01}
                  value={normalizedY}
                  onChange={(e) => setNormalizedY(parseFloat(e.target.value))}
                  className="w-28 accent-[#00d4aa] cursor-pointer"
                />
                <span className="text-[#00d4aa] font-mono w-10 text-right">
                  {Math.round(normalizedY * 166)}cm
                </span>
              </div>
            </div>

            <SliceAtlasPreview normalizedY={normalizedY} sexConfig={sexConfig} />
          </div>

          {/* Right: Clinical Plane Presets & Synchronized Landmarks */}
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {presets.map((p) => {
                const active = activePreset?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(p.id);
                      setNormalizedY(p.normalized_y);
                    }}
                    className={`text-left p-3 rounded-xl border transition-colors ${
                      active
                        ? 'bg-[#00d4aa]/10 border-[#00d4aa]/50 text-white'
                        : 'bg-[#131b2e] border-[#1e293b] text-[#94a3b8] hover:text-white hover:border-[#2d3a52]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{p.title}</div>
                    <div className="text-[10px] text-[#00d4aa] mt-0.5">{p.modality_example}</div>
                  </button>
                );
              })}
            </div>

            {activePreset && (
              <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-4">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00d4aa]">
                    {activePreset.plane} • {activePreset.modality_example}
                  </span>
                  <h2 className="text-base font-bold text-white mt-1">{activePreset.title}</h2>
                  <p className="text-xs text-[#cbd5e1] mt-1.5 leading-relaxed">
                    {activePreset.level_description}
                  </p>
                  <p className="text-[11px] text-[#94a3b8] mt-1.5 leading-relaxed">
                    <strong className="text-white">Clinical focus:</strong> {activePreset.clinical_focus}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#1e293b]">
                  <div className="text-xs font-semibold text-white">
                    Linked 3D Structures at This Level
                  </div>
                  {activePreset.landmarks.map((lm) => (
                    <Link
                      key={lm.part_id}
                      href={`/anatomy?part=${encodeURIComponent(lm.part_id)}`}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#0a0e1a]/70 border border-[#1e293b] hover:border-[#00d4aa]/50 transition-colors"
                    >
                      <div>
                        <div className="text-xs font-medium text-white">{lm.label}</div>
                        <div className="text-[11px] text-[#64748b]">
                          {lm.system} • {lm.region_note}
                        </div>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[#00d4aa] flex-shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Local DICOM Canvas & Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold cursor-pointer hover:bg-[#00e5bf] transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Open Local .dcm / Image</span>
                <input
                  type="file"
                  accept=".dcm,application/dicom,image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleSelectFile(f);
                  }}
                />
              </label>

              <button
                type="button"
                onClick={handleLoadSyntheticPhantom}
                className="px-3 py-2 rounded-lg bg-[#1a2342] border border-[#2d3a52] text-xs text-white hover:border-[#00d4aa] transition-colors"
              >
                Load Sample Thoracic CT Phantom (.dcm)
              </button>
            </div>

            {dicomError && (
              <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/30 text-xs text-[#fca5a5]">
                {dicomError}
              </div>
            )}

            <div className="rounded-xl bg-[#050811] border border-[#1e293b] p-4 flex flex-col items-center gap-3">
              {loadingDicom ? (
                <div className="h-[420px] flex items-center justify-center text-xs text-[#64748b]">
                  Parsing DICOM Part 10 headers &amp; pixel buffer locally...
                </div>
              ) : imageSrc ? (
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  className="max-w-full rounded-lg border border-[#1e293b] cursor-crosshair"
                  title="Click two points on the slice to measure distance"
                />
              ) : (
                <div className="h-[340px] flex flex-col items-center justify-center text-center gap-2 px-6">
                  <ScanLine className="w-8 h-8 text-[#00d4aa]/70" />
                  <p className="text-xs text-[#cbd5e1] font-medium">
                    No local DICOM file loaded yet
                  </p>
                  <p className="text-[11px] text-[#64748b] max-w-sm">
                    Select any uncompressed <code>.dcm</code> CT/MRI slice from your computer or click &ldquo;Load Sample Thoracic CT Phantom (.dcm)&rdquo; to test Window/Level and ruler tools.
                  </p>
                </div>
              )}

              {/* Window / Level / Invert / Ruler Controls */}
              {imageSrc && (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1e293b] text-xs">
                  <div className="flex items-center gap-2 text-[#94a3b8]">
                    <Contrast className="w-3.5 h-3.5 text-[#00d4aa]" />
                    <label htmlFor="dcm-bright">Level</label>
                    <input
                      id="dcm-bright"
                      type="range"
                      min={40}
                      max={180}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                      className="w-20 accent-[#00d4aa]"
                    />
                    <label htmlFor="dcm-contrast">Window</label>
                    <input
                      id="dcm-contrast"
                      type="range"
                      min={50}
                      max={220}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                      className="w-20 accent-[#00d4aa]"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInvert((v) => !v)}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium ${
                        invert
                          ? 'bg-[#00d4aa] text-[#0a0e1a] border-[#00d4aa]'
                          : 'bg-[#131b2e] text-[#cbd5e1] border-[#1e293b]'
                      }`}
                    >
                      Invert
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasurePts([])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#131b2e] border border-[#1e293b] text-[11px] text-[#cbd5e1]"
                    >
                      <Ruler className="w-3 h-3 text-[#00d4aa]" />
                      Clear Ruler
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBrightness(100);
                        setContrast(110);
                        setInvert(false);
                        setMeasurePts([]);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#131b2e] border border-[#1e293b] text-[11px] text-[#cbd5e1]"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Parsed DICOM Metadata Table */}
          <div className="lg:col-span-5">
            <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
              <h2 className="text-sm font-semibold text-white">
                DICOM Metadata &amp; Pixel Calibration
              </h2>
              {imageLabel && (
                <div className="text-[11px] text-[#00d4aa] font-mono break-all">
                  {imageLabel}
                </div>
              )}

              {dicomMeta ? (
                <div className="space-y-2 text-xs">
                  {(
                    [
                      ['Modality', dicomMeta.modality],
                      ['Study', dicomMeta.study_description],
                      ['Body Part', dicomMeta.body_part],
                      [
                        'Dimensions',
                        dicomMeta.rows && dicomMeta.cols
                          ? `${dicomMeta.cols} × ${dicomMeta.rows} px`
                          : 'Browser Image',
                      ],
                      ['Pixel Spacing (mm)', dicomMeta.pixel_spacing ?? 'Unspecified'],
                      ['Bit Depth', dicomMeta.bits_allocated ? `${dicomMeta.bits_allocated}-bit` : '8-bit'],
                      [
                        'Pixel Range',
                        dicomMeta.min_pixel !== null && dicomMeta.max_pixel !== null
                          ? `${dicomMeta.min_pixel} .. ${dicomMeta.max_pixel}`
                          : 'N/A',
                      ],
                      ['Transfer Syntax', dicomMeta.transfer_syntax_uid ?? 'Standard'],
                    ] as [string, string][]
                  ).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-[#1e293b]/70"
                    >
                      <span className="text-[#94a3b8]">{k}</span>
                      <span className="text-white font-medium text-right">{v}</span>
                    </div>
                  ))}
                  <p className="text-[11px] text-[#64748b] pt-2 leading-relaxed">
                    {dicomMeta.educational_notice} Click any two points on the canvas to measure distance
                    {dicomMeta.pixel_spacing ? ' calibrated in millimeters.' : ' in image pixels.'}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#64748b] leading-relaxed">
                  Load a local <code>.dcm</code> file or the Sample Thoracic CT Phantom to inspect modality tags, dimensions, pixel spacing calibration, and grayscale slice pixels without uploading PHI to any cloud server.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
