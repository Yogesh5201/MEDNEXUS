'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  FlaskConical,
  Pill,
  ScanLine,
  ShieldAlert,
  Stethoscope,
  Upload,
} from 'lucide-react';
import type { AudienceMode } from '@/types/anatomy';

const SAMPLE_LAB_REPORT = `Comprehensive Diagnostics Laboratory — 2026-11-28
Hemoglobin: 10.8 g/dL (Ref: 12.0 - 15.5) L
WBC: 12.4 x10^3/uL (Ref: 4.5 - 11.0) H
HbA1c: 6.1 % (Ref: 4.0 - 5.6) H
Creatinine: 0.9 mg/dL (Ref: 0.6 - 1.2)
TSH: 2.3 mIU/L (Ref: 0.4 - 4.0)
Ferritin: 11 ng/mL`;

const SAMPLE_CLINICAL_DOC = `Discharge & Outpatient Note — Date: 2026-11-26
Diagnosis: Acute viral upper respiratory syndrome without pneumonia.
Finding: Temperature 38.4 C, mild pharyngeal erythema, clear lung auscultation bilaterally.
Medications mentioned: Acetaminophen 500 mg tablet twice daily as needed for fever.
Follow-up: Recheck in clinic if fever persists beyond 3 days or shortness of breath develops.`;

const SAMPLE_IMAGING_REPORT = `Chest X-Ray (PA and Lateral Radiograph) — 2026-11-27
Findings: Mild bibasilar bronchial wall thickening without focal lobar consolidation. Cardiac silhouette and mediastinal contours are within normal limits. Right upper rib cage and sternum intact.
Impression: Minimal airway inflammation; no acute focal pneumonia or pleural effusion.`;

interface LabItem {
  test_name: string;
  canonical_name: string;
  value: number;
  unit: string;
  reference_range: string;
  flag: string;
  what_it_measures: string;
  interpretation: string;
  prior_comparison?: {
    previous_date: string;
    previous_value: number;
    previous_unit: string;
    delta: number;
    trend: string;
  } | null;
  source_quote: string;
}

export function LabIntelligencePanel({ authToken }: { authToken: string | null }) {
  const [text, setText] = useState(SAMPLE_LAB_REPORT);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    collection_date: string | null;
    laboratory: string | null;
    parsed_count: number;
    abnormal_count: number;
    items: LabItem[];
    non_medical_source?: boolean;
    prompt_injection_detected?: boolean;
    quarantined_directives?: string[];
    extraction?: {
      extraction_method?: string;
      notice?: string;
      ocr_available?: boolean;
      ocr_engine?: string | null;
      ocr_confidence?: number;
    };
    disclaimer: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const analyzeText = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/analyze-labs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ report_text: text }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Lab analysis failed.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze labs.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const resp = await fetch('/api/ai/analyze-labs', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Lab file parsing failed.');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect uploaded file.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#00d4aa]" />
              Laboratory Report Intelligence (PDF, Text, Scans)
            </h2>
            <p className="text-[11px] text-[#94a3b8] mt-0.5">
              Preserves exact lab values, units, and ranges without inventing missing intervals. Compares consented `/health` lab history when signed in.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] hover:border-[#00d4aa] text-xs text-white cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#00d4aa]" />
            <span>Upload PDF / Text / Image</span>
            <input
              type="file"
              accept=".pdf,.txt,.csv,.json,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
              }}
            />
          </label>
        </div>

        <textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste laboratory report lines (e.g. Hemoglobin: 10.8 g/dL (Ref: 12.0 - 15.5) L)..."
          className="w-full p-3 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white font-mono focus:outline-none focus:border-[#00d4aa]"
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={analyzeText}
            disabled={loading || !text.trim()}
            className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold hover:bg-[#00e5bf] disabled:opacity-50"
          >
            {loading ? 'Analyzing Labs...' : 'Extract & Interpret Labs'}
          </button>
          <button
            type="button"
            onClick={() => setText(SAMPLE_LAB_REPORT)}
            className="px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-[#94a3b8] hover:text-white"
          >
            Load Synthetic Lab Panel
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/40 text-xs text-[#fca5a5]">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3">
          {result.extraction?.notice && (
            <div className="p-3 rounded-lg bg-[#f59e0b]/15 border border-[#f59e0b]/40 text-xs text-[#fde68a]">
              {result.extraction.notice}
            </div>
          )}

          {result.prompt_injection_detected && (
            <div className="p-3 rounded-lg bg-[#f59e0b]/15 border border-[#f59e0b]/40 text-xs text-[#fde68a]">
              <strong>Security Notice:</strong> Embedded instruction/prompt-injection line(s) in the uploaded lab report were quarantined and ignored; clinical rules &amp; numeric flags remain unaffected.
            </div>
          )}

          {result.non_medical_source && (
            <div className="p-3 rounded-lg bg-[#ef4444]/15 border border-[#ef4444]/40 text-xs text-[#fca5a5]">
              Non-medical or irrelevant document detected — refused to fabricate lab analytes or ranges.
            </div>
          )}

          <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-[#cbd5e1]">
              <strong className="text-white">{result.parsed_count} analytes extracted</strong>
              {result.laboratory ? ` • ${result.laboratory}` : ''}
              {result.collection_date ? ` • Date: ${result.collection_date}` : ''}
              {result.extraction?.extraction_method ? ` • Source: ${result.extraction.extraction_method}` : ''}
              {typeof result.extraction?.ocr_confidence === 'number'
                ? ` (${Math.round(result.extraction.ocr_confidence * 100)}% OCR conf)`
                : ''}
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#0a0e1a] border border-[#2d3a52] text-[11px] text-[#00d4aa]">
              {result.abnormal_count} flagged vs supplied range
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {result.items.map((item, idx) => {
              const flagCls =
                item.flag === 'HIGH' || item.flag === 'LOW'
                  ? 'bg-[#ef4444]/15 text-[#fca5a5] border-[#ef4444]/40'
                  : item.flag === 'NORMAL'
                    ? 'bg-[#22c55e]/15 text-[#86efac] border-[#22c55e]/40'
                    : 'bg-[#f59e0b]/15 text-[#fde68a] border-[#f59e0b]/40';
              return (
                <div
                  key={`${item.test_name}-${idx}`}
                  className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{item.canonical_name}</div>
                      <div className="text-[11px] text-[#94a3b8]">
                        Reported: <strong className="text-white">{item.value} {item.unit}</strong> • Ref: {item.reference_range}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${flagCls}`}>
                      {item.flag}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#cbd5e1]">
                    <strong className="text-[#00d4aa]">Measures:</strong> {item.what_it_measures}
                  </p>
                  <p className="text-[11px] text-[#94a3b8] leading-relaxed">{item.interpretation}</p>
                  {item.prior_comparison && (
                    <div className="p-2 rounded-lg bg-[#0a0e1a]/70 border border-[#00d4aa]/30 text-[11px] text-[#00d4aa]">
                      Prior ({item.prior_comparison.previous_date}): {item.prior_comparison.previous_value}{' '}
                      {item.prior_comparison.previous_unit} → {item.prior_comparison.trend} by{' '}
                      {Math.abs(item.prior_comparison.delta)}
                    </div>
                  )}
                  <div className="text-[10px] text-[#64748b] font-mono truncate">
                    Source: &ldquo;{item.source_quote}&rdquo;
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-[#64748b]">{result.disclaimer}</p>
        </div>
      )}
    </div>
  );
}

export function DocumentAndImagingPanel({ audienceMode }: { audienceMode: AudienceMode }) {
  const [subMode, setSubMode] = useState<'document' | 'imaging'>('document');
  const [docText, setDocText] = useState(SAMPLE_CLINICAL_DOC);
  const [imgText, setImgText] = useState(SAMPLE_IMAGING_REPORT);
  const [loading, setLoading] = useState(false);
  const [docResult, setDocResult] = useState<{
    prompt_injection_detected?: boolean;
    quarantined_directives?: string[];
    interpretation_summary: string;
    extracted_facts: { category: string; fact: string; source_quote: string }[];
    medications_mentioned: string[];
    dates_found: string[];
    missing_or_unclear: string[];
    questions_for_doctor: string[];
    extraction?: { notice?: string };
  } | null>(null);
  const [imgResult, setImgResult] = useState<{
    modality: string;
    impression_extracts: string[];
    key_findings: string[];
    linked_anatomy: { part_id: string; name: string; system: string; group: string }[];
    limitation_notice: string;
  } | null>(null);

  const runDocAnalyze = async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/ai/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ document_text: docText, audience_mode: audienceMode }),
      });
      if (resp.ok) setDocResult(await resp.json());
    } finally {
      setLoading(false);
    }
  };

  const runDocUpload = async (file: File) => {
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('audience_mode', audienceMode);
      const resp = await fetch('/api/ai/analyze-document', { method: 'POST', body: fd });
      if (resp.ok) setDocResult(await resp.json());
    } finally {
      setLoading(false);
    }
  };

  const runImgExplain = async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/ai/analyze-imaging-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report_text: imgText, audience_mode: audienceMode }),
      });
      if (resp.ok) setImgResult(await resp.json());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="inline-flex p-1 rounded-xl bg-[#131b2e] border border-[#1e293b] gap-1">
        <button
          type="button"
          onClick={() => setSubMode('document')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
            subMode === 'document' ? 'bg-[#00d4aa] text-[#0a0e1a]' : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          Clinical Note &amp; Discharge Intelligence
        </button>
        <button
          type="button"
          onClick={() => setSubMode('imaging')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
            subMode === 'imaging' ? 'bg-[#00d4aa] text-[#0a0e1a]' : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          Radiology Report &amp; 3D Correlation
        </button>
      </div>

      {subMode === 'document' ? (
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#00d4aa]" />
                Medical Document Intelligence (Verbatim Source Verification)
              </h2>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] text-xs text-white cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#00d4aa]" />
                <span>Upload PDF / Photo / Text</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) runDocUpload(f);
                  }}
                />
              </label>
            </div>

            <textarea
              rows={5}
              value={docText}
              onChange={(e) => setDocText(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
            />

            <button
              type="button"
              onClick={runDocAnalyze}
              disabled={loading || docText.trim().length < 10}
              className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold"
            >
              {loading ? 'Extracting...' : 'Extract Facts & Summarize'}
            </button>
          </div>

          {docResult && (
            <div className="space-y-3">
              {docResult.prompt_injection_detected && (
                <div className="p-3 rounded-lg bg-[#f59e0b]/15 border border-[#f59e0b]/40 text-xs text-[#fde68a]">
                  <strong>Security Notice:</strong> Suspicious instruction override line(s) in this document were quarantined and excluded from clinical extraction.
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2.5">
                <div className="font-semibold text-[#00d4aa]">
                  Directly Extracted From Document (Verbatim)
                </div>
                {docResult.extracted_facts.map((f, i) => (
                  <div key={i} className="p-2.5 rounded-lg bg-[#0a0e1a]/70 border border-[#1e293b] space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-[#60a5fa] font-semibold">
                      {f.category}
                    </div>
                    <div className="text-white">{f.fact}</div>
                    <div className="text-[10px] text-[#64748b] italic">Quote: &ldquo;{f.source_quote}&rdquo;</div>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
                <div>
                  <div className="font-semibold text-[#fbbf24] mb-1">
                    AI/System Interpretation (Non-Diagnostic)
                  </div>
                  <p className="text-[#cbd5e1] leading-relaxed">{docResult.interpretation_summary}</p>
                </div>
                {docResult.missing_or_unclear.length > 0 && (
                  <div>
                    <div className="font-semibold text-white mb-1">Unclear / Missing From Source</div>
                    <ul className="space-y-1 text-[#94a3b8]">
                      {docResult.missing_or_unclear.map((m) => (
                        <li key={m}>• {m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <ScanLine className="w-4 h-4 text-[#00d4aa]" />
                Radiology Report Explainer &amp; 3D Anatomy Linker
              </h2>
              <Link href="/imaging" className="text-xs text-[#00d4aa] hover:underline">
                Open Full DICOM &amp; Slice Studio →
              </Link>
            </div>
            <textarea
              rows={4}
              value={imgText}
              onChange={(e) => setImgText(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
            />
            <button
              type="button"
              onClick={runImgExplain}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold"
            >
              Explain Report &amp; Map Anatomy
            </button>
          </div>

          {imgResult && (
            <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3 text-xs">
              <div className="text-[#00d4aa] font-semibold">Modality: {imgResult.modality}</div>
              {imgResult.linked_anatomy.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-white">Referenced 3D Anatomical Structures</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {imgResult.linked_anatomy.map((a) => (
                      <Link
                        key={a.part_id}
                        href={`/anatomy?part=${encodeURIComponent(a.part_id)}`}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] hover:border-[#00d4aa]/50"
                      >
                        <div>
                          <div className="text-white font-medium">{a.name}</div>
                          <div className="text-[10px] text-[#64748b]">{a.system} • {a.group}</div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#00d4aa]" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[11px] text-[#f59e0b]">{imgResult.limitation_notice}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MedicationIntelligencePanel({
  medications,
  allergies,
  conditions,
}: {
  medications: string;
  allergies: string;
  conditions: string;
}) {
  const [medInput, setMedInput] = useState(
    medications || 'Lisinopril 10 mg daily, Ibuprofen 400 mg prn, Amoxicillin 500 mg',
  );
  const [allergyInput, setAllergyInput] = useState(allergies || 'Penicillin');
  const [condInput, setCondInput] = useState(conditions || 'Hypertension');
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<{
    identified_medications: {
      input_text: string;
      generic_name: string;
      brand_examples: string[];
      drug_class: string;
      purpose: string;
      documented_schedule: string;
      safety_caution: string;
    }[];
    unrecognized_inputs: string[];
    duplicate_class_warnings: string[];
    allergy_warnings: string[];
    interaction_alerts: string[];
    categorized_findings?: {
      verified_interactions: { pair: string; summary: string; source_reference: string }[];
      potential_interactions_needing_review: { pair: string; summary: string; source_reference: string }[];
      duplicate_therapy: string[];
      allergy_warnings: string[];
      unknown_medications: string[];
      insufficient_evidence: { generic_name: string; note: string }[];
    };
    formulary_coverage?: {
      curated_formulary_size: number;
      source_standard: string;
      limitation_notice: string;
    };
    reconciliation_summary: string;
  } | null>(null);

  const runScreen = async () => {
    setLoading(true);
    try {
      const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
      const resp = await fetch('/api/ai/analyze-medications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          medications: split(medInput),
          allergies: split(allergyInput),
          conditions: split(condInput),
        }),
      });
      if (resp.ok) setRes(await resp.json());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3 text-xs">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Pill className="w-4 h-4 text-[#00d4aa]" />
          Medication Intelligence &amp; Interaction Screening
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">Medications (comma separated)</label>
            <input
              type="text"
              value={medInput}
              onChange={(e) => setMedInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">Recorded Allergies</label>
            <input
              type="text"
              value={allergyInput}
              onChange={(e) => setAllergyInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">Medical Conditions</label>
            <input
              type="text"
              value={condInput}
              onChange={(e) => setCondInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-white"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={runScreen}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] font-semibold"
        >
          {loading ? 'Screening...' : 'Run Reconciliation & Safety Check'}
        </button>
      </div>

      {res && (
        <div className="space-y-3 text-xs">
          {res.categorized_findings ? (
            <div className="space-y-2.5">
              {(res.categorized_findings.allergy_warnings.length > 0 ||
                res.categorized_findings.verified_interactions.length > 0 ||
                res.categorized_findings.duplicate_therapy.length > 0) && (
                <div className="p-4 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/40 space-y-2">
                  <div className="font-semibold text-[#fca5a5] flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    Allergies, Duplicate Therapy &amp; Verified Interactions
                  </div>
                  {res.categorized_findings.allergy_warnings.map((w) => (
                    <div key={w} className="text-[#fecaca]">[Allergy Warning] {w}</div>
                  ))}
                  {res.categorized_findings.duplicate_therapy.map((w) => (
                    <div key={w} className="text-[#fecaca]">[Duplicate Therapy] {w}</div>
                  ))}
                  {res.categorized_findings.verified_interactions.map((v) => (
                    <div key={v.pair} className="text-[#fecaca]">
                      <strong>[Verified Interaction — {v.source_reference}]</strong> {v.summary}
                    </div>
                  ))}
                </div>
              )}

              {res.categorized_findings.potential_interactions_needing_review.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#f59e0b]/10 border border-[#f59e0b]/40 space-y-1.5">
                  <div className="font-semibold text-[#fde68a]">Potential Interactions Requiring Professional Review</div>
                  {res.categorized_findings.potential_interactions_needing_review.map((p) => (
                    <div key={p.pair} className="text-[#fef3c7]">
                      <strong>[{p.source_reference}]</strong> {p.summary}
                    </div>
                  ))}
                </div>
              )}

              {(res.categorized_findings.unknown_medications.length > 0 ||
                res.categorized_findings.insufficient_evidence.length > 0) && (
                <div className="p-3.5 rounded-xl bg-[#0f1629] border border-[#1e293b] space-y-1.5 text-[#cbd5e1]">
                  {res.categorized_findings.unknown_medications.length > 0 && (
                    <div>
                      <strong className="text-[#fbbf24]">Unknown Medications (No Guessing):</strong>{' '}
                      {res.categorized_findings.unknown_medications.join(', ')}
                    </div>
                  )}
                  {res.categorized_findings.insufficient_evidence.map((item) => (
                    <div key={item.generic_name} className="text-[11px] text-[#94a3b8]">
                      <strong className="text-white">Insufficient Evidence ({item.generic_name}):</strong> {item.note}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            (res.allergy_warnings.length > 0 || res.interaction_alerts.length > 0 || res.duplicate_class_warnings.length > 0) && (
              <div className="p-4 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/40 space-y-1.5">
                <div className="font-semibold text-[#fca5a5] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Medication Safety &amp; Interaction Alerts
                </div>
                {[...res.allergy_warnings, ...res.duplicate_class_warnings, ...res.interaction_alerts].map((w) => (
                  <div key={w} className="text-[#fecaca]">• {w}</div>
                ))}
              </div>
            )
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {res.identified_medications.map((m) => (
              <div key={m.input_text} className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{m.generic_name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1a2342] text-[#00d4aa]">{m.drug_class}</span>
                </div>
                <div className="text-[11px] text-[#94a3b8]">Brands: {m.brand_examples.join(', ')}</div>
                <div className="text-[11px] text-[#cbd5e1]">Purpose: {m.purpose}</div>
                <div className="text-[11px] text-[#94a3b8]">Documented Schedule: <strong className="text-white">{m.documented_schedule}</strong></div>
                <div className="text-[11px] text-[#fbbf24]">Caution: {m.safety_caution}</div>
              </div>
            ))}
          </div>
          {res.formulary_coverage && (
            <p className="text-[10px] text-[#94a3b8]">{res.formulary_coverage.limitation_notice}</p>
          )}
          <p className="text-[11px] text-[#64748b]">{res.reconciliation_summary}</p>
        </div>
      )}
    </div>
  );
}

export function DoctorCopilotPanel({
  authToken,
  painLogs,
}: {
  authToken: string | null;
  painLogs: string[];
}) {
  const [patientId, setPatientId] = useState('pat-maya-001');
  const [chief, setChief] = useState('Persistent fever 102F for 2 days with dry cough');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soapText, setSoapText] = useState<{
    draft_status: string;
    triage_tier: string;
    subjective: string;
    objective: string;
    assessment: string;
    plan: string;
  } | null>(null);
  const [linked, setLinked] = useState<{ part_id: string; name: string; system: string }[]>([]);

  const generateDraft = async () => {
    if (!authToken) {
      setError('Sign in as a Doctor on My Health (/health) first to generate consented clinical drafts.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/doctor-copilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          patient_id: patientId,
          chief_complaint: chief,
          pain_observations: painLogs,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || `Error ${resp.status}`);
      setSoapText(data.draft);
      setLinked(data.linked_anatomy || []);
    } catch (err) {
      setSoapText(null);
      setError(err instanceof Error ? err.message : 'Unable to generate Doctor Copilot draft.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto text-xs">
      <div className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-[#00d4aa]" />
              Doctor Copilot — Consented Clinical Documentation &amp; Review
            </h2>
            <p className="text-[11px] text-[#94a3b8] mt-0.5">
              Enforces active patient consent before accessing records. Outputs editable, explicitly unsigned SOAP drafts.
            </p>
          </div>
          {!authToken && (
            <Link href="/health" className="text-xs text-[#00d4aa] hover:underline">
              Sign in as Dr. Arjun Rao (/health) →
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">Target Patient</label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-white"
            >
              <option value="pat-maya-001">Maya Patel (Consented)</option>
              <option value="pat-rohan-002">Rohan Verma (No Consent — Verify 403 Block)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-[#94a3b8] mb-1">Presenting Concern / Case Note Prompt</label>
            <input
              type="text"
              value={chief}
              onChange={(e) => setChief(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-white"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={generateDraft}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] font-semibold"
        >
          {loading ? 'Generating Consented Draft...' : 'Generate Editable SOAP Draft'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/40 text-[#fca5a5] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {soapText && (
        <div className="p-5 rounded-xl bg-[#131b2e] border border-[#00d4aa]/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1e293b]">
            <span className="px-2.5 py-0.5 rounded-full bg-[#f59e0b]/20 text-[#fcd34d] text-[10px] font-semibold">
              {soapText.draft_status}
            </span>
            <span className="text-[11px] text-[#00d4aa] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Triage: {soapText.triage_tier}
            </span>
          </div>

          {(
            [
              ['Subjective (S)', 'subjective'],
              ['Objective & Consented History (O)', 'objective'],
              ['Assessment & Considerations (A)', 'assessment'],
              ['Plan & Workup Considerations (P)', 'plan'],
            ] as const
          ).map(([label, key]) => (
            <div key={key}>
              <label className="block text-[11px] font-semibold text-[#00d4aa] mb-1">{label}</label>
              <textarea
                rows={4}
                value={soapText[key]}
                onChange={(e) => setSoapText({ ...soapText, [key]: e.target.value })}
                className="w-full p-2.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white font-mono focus:outline-none focus:border-[#00d4aa]"
              />
            </div>
          ))}

          {linked.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-[#94a3b8] flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-[#00d4aa]" /> Linked 3D Anatomy:
              </span>
              {linked.map((a) => (
                <Link
                  key={a.part_id}
                  href={`/anatomy?part=${encodeURIComponent(a.part_id)}`}
                  className="px-2 py-1 rounded-md bg-[#0a0e1a] border border-[#2d3a52] text-[11px] text-[#00d4aa] hover:border-[#00d4aa]"
                >
                  {a.name} ↗
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
