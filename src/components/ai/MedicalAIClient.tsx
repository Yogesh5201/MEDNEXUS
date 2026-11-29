'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Bot,
  FileText,
  FlaskConical,
  HelpCircle,
  Pill,
  ScanLine,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';
import { usePainStore } from '@/store/pain-store';
import {
  DoctorCopilotPanel,
  DocumentAndImagingPanel,
  LabIntelligencePanel,
  MedicationIntelligencePanel,
} from './ClinicalToolsPanels';

type WorkspaceTab = 'consult' | 'labs' | 'documents' | 'medications' | 'copilot';

interface EvidenceCitation {
  id: string;
  title: string;
  source: string;
  source_organization?: string;
  published_or_updated?: string;
  supporting_passage?: string;
  summary: string;
  relevance_score: number;
  evidence_type?: string;
  url?: string | null;
  limitations?: string;
  freshness_status?: string;
}

interface SafetyAssessment {
  urgency: 'routine' | 'prompt_care' | 'emergency';
  triage_tier?: string;
  triage_label?: string;
  emergency_detected: boolean;
  warnings: string[];
  triggered_rules?: string[];
  blocked_autonomous_action: boolean;
  disclaimer: string;
  safety_note?: string;
}

interface AnatomyReferenceItem {
  part_id: string;
  name: string;
  system: string;
  group: string;
  description?: string;
}

interface IntakeStateSummary {
  positive_symptoms: string[];
  negative_findings: string[];
  duration?: string | null;
  onset?: string | null;
  temperature?: string | null;
  severity?: string | null;
  progression?: string | null;
  missing_questions: string[];
  contradiction_note?: string | null;
}

interface DifferentialItem {
  condition: string;
  supporting_evidence: string[];
  opposing_or_missing: string[];
  must_not_miss: boolean;
}

interface ClinicalReasoningPayload {
  clinical_summary: string;
  positive_findings: string[];
  negative_findings: string[];
  missing_information: string[];
  differentials: DifferentialItem[];
  suggested_workup: string[];
  uncertainty_limitations: string;
}

interface MedicalChatResponse {
  reply: string;
  uncertainty_note: string;
  confidence_level: string;
  citations: EvidenceCitation[];
  safety: SafetyAssessment;
  differential_considerations: string[];
  questions_for_doctor: string[];
  intake_state?: IntakeStateSummary;
  anatomy_region?: string | null;
  linked_anatomy?: AnatomyReferenceItem[];
  clinical_reasoning?: ClinicalReasoningPayload | null;
  provider_used: string;
  model_used: string;
  inference_status?: string;
  fallback_reason?: string | null;
  model_generated_explanation?: string | null;
  deterministic_rules_summary?: {
    triage_tier?: string;
    triage_label?: string;
    emergency_detected?: boolean;
    triggered_rules?: string[];
  };
  guardrail_audit?: {
    passed?: boolean;
    interventions?: string[];
    false_reassurance_blocked?: boolean;
    autonomous_claim_blocked?: boolean;
    unsupported_citation_blocked?: boolean;
    emergency_locked?: boolean;
  };
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta?: MedicalChatResponse;
}

interface HealthStatus {
  backend_connected: boolean;
  ollama_available?: boolean;
  available_models?: string[];
  active_adapter?: string;
  default_timeout_seconds?: number;
  pdf_extraction_available?: boolean;
  ocr_available?: boolean;
  ocr_engine?: string | null;
}

const CAPABILITY_LAUNCHER = [
  { label: 'Fever & Progressive Intake', prompt: 'I have fever', tab: 'consult' as const },
  { label: 'Anatomy-Aware Pain', prompt: 'I have pain in my upper right abdomen', tab: 'consult' as const },
  { label: 'Organ Function (Pancreas)', prompt: 'Explain the function of the pancreas', tab: 'consult' as const },
  { label: 'Chest Triage (Safety Check)', prompt: 'I have sudden chest tightness and shortness of breath spreading to my left arm.', tab: 'consult' as const },
];

const WORKSPACE_TABS: { id: WorkspaceTab; label: string; icon: typeof Bot }[] = [
  { id: 'consult', label: 'Consultation & Reasoning', icon: Stethoscope },
  { id: 'labs', label: 'Lab Intelligence', icon: FlaskConical },
  { id: 'documents', label: 'Docs & Imaging', icon: FileText },
  { id: 'medications', label: 'Medications', icon: Pill },
  { id: 'copilot', label: 'Doctor Copilot', icon: ScanLine },
];

function renderFormattedReply(content: string) {
  return content.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, j) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={j} className="font-semibold text-[#00d4aa]">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          ),
        )}
      </div>
    );
  });
}

export default function MedicalAIClient() {
  const audienceMode = useAnatomyStore((s) => s.audienceMode);
  const setAudienceMode = useAnatomyStore((s) => s.setAudienceMode);
  const recordActivity = useAnatomyStore((s) => s.recordActivity);
  const painEntries = usePainStore((s) => s.entries);
  const hydratePain = usePainStore((s) => s.hydrate);

  const [tab, setTab] = useState<WorkspaceTab>('consult');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const msgSeqRef = useRef(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [medications, setMedications] = useState('');
  const [allergies, setAllergies] = useState('');
  const [conditions, setConditions] = useState('');
  const [includePainLog, setIncludePainLog] = useState(true);
  const [preferredProvider, setPreferredProvider] = useState<'auto' | 'ollama-local' | 'clinical-rules-engine'>('auto');
  const [preferredModel, setPreferredModel] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const refreshHealth = () => {
    fetch('/api/ai/health')
      .then((r) => r.json())
      .then((data: HealthStatus) => setHealth(data))
      .catch(() => setHealth({ backend_connected: false }));
  };

  useEffect(() => {
    hydratePain();
    Promise.resolve().then(() => {
      const tok = window.localStorage.getItem('mednexus_session_token_v1');
      if (tok) setAuthToken(tok);
    });
    refreshHealth();
  }, [hydratePain]);

  const splitCsv = (val: string) => val.split(',').map((s) => s.trim()).filter(Boolean);

  const painSummaries = includePainLog
    ? painEntries.map((p) => `${p.bodyRegion}: ${p.type}, severity ${p.severity}/10, ${p.duration}`)
    : [];

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || loading) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);
    msgSeqRef.current += 1;
    const userMsg: ChatMessage = { id: `u-${msgSeqRef.current}`, role: 'user', content: trimmed };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          message: trimmed,
          audience_mode: audienceMode,
          preferred_provider: preferredProvider === 'auto' ? undefined : preferredProvider,
          preferred_model: preferredModel || undefined,
          use_llm: preferredProvider !== 'clinical-rules-engine',
          context: {
            medications: splitCsv(medications),
            allergies: splitCsv(allergies),
            conditions: splitCsv(conditions),
            pain_observations: painSummaries,
          },
          history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setLastFailedPrompt(trimmed);
        setErrorMsg(data.error ?? 'Failed to receive response from Clinical Intelligence service.');
      } else {
        msgSeqRef.current += 1;
        const aiMsg: ChatMessage = {
          id: `a-${msgSeqRef.current}`,
          role: 'assistant',
          content: data.reply,
          meta: data as MedicalChatResponse,
        };
        setMessages([...nextMessages, aiMsg]);
        setHealth((prev) => ({
          ...prev,
          backend_connected: true,
          ollama_available: data.provider_used === 'ollama-local' || prev?.ollama_available,
          active_adapter: data.provider_used,
        }));
        recordActivity({
          label: 'Clinical Intelligence Consult',
          detail: trimmed.slice(0, 48),
          href: '/ai',
        });
      }
    } catch {
      setLastFailedPrompt(trimmed);
      setErrorMsg('Unable to reach the local Clinical Intelligence backend on port 8000 (connection error or request timed out).');
    } finally {
      setLoading(false);
    }
  };

  const latestMeta = [...messages].reverse().find((m) => m.meta)?.meta;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] overflow-hidden bg-[#0a0e1a]">
      {/* Top Clinical Workspace Header Bar */}
      <div className="px-4 py-2.5 border-b border-[#1e293b] bg-[#0f1629] flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {WORKSPACE_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#00d4aa] text-[#0a0e1a]'
                    : 'bg-[#131b2e] text-[#cbd5e1] border border-[#1e293b] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setAudienceMode(audienceMode === 'public' ? 'professional' : 'public')}
            className="px-2.5 py-1 rounded-lg bg-[#131b2e] border border-[#2d3a52] text-[#00d4aa] font-medium"
          >
            {audienceMode === 'public' ? 'Patient Mode (Simple)' : 'Doctor Mode (Clinical)'}
          </button>

          <span
            className={`px-2.5 py-1 rounded-lg border font-medium ${
              health?.backend_connected
                ? 'bg-[#00d4aa]/10 border-[#00d4aa]/30 text-[#00d4aa]'
                : 'bg-[#f59e0b]/15 border-[#f59e0b]/40 text-[#fcd34d]'
            }`}
          >
            {health === null
              ? 'Checking Engine...'
              : health.backend_connected
                ? health.ollama_available
                  ? `Hybrid Ollama (${health.available_models?.[0] ?? 'local'})`
                  : 'Clinical Rules Engine Active (Ollama Not Running)'
                : 'Backend Offline'}
          </span>

          {health?.backend_connected && (
            <span
              className={`px-2 py-1 rounded-lg border font-medium ${
                health.ocr_available
                  ? 'bg-[#131b2e] border-[#2d3a52] text-[#cbd5e1]'
                  : 'bg-[#f59e0b]/10 border-[#f59e0b]/30 text-[#fde68a]'
              }`}
            >
              {health.ocr_available ? `OCR: ${health.ocr_engine ?? 'Local'}` : 'OCR Unavailable'}
            </span>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {tab !== 'consult' ? (
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          {tab === 'labs' && <LabIntelligencePanel authToken={authToken} />}
          {tab === 'documents' && <DocumentAndImagingPanel audienceMode={audienceMode} />}
          {tab === 'medications' && (
            <MedicationIntelligencePanel
              medications={medications}
              allergies={allergies}
              conditions={conditions}
            />
          )}
          {tab === 'copilot' && (
            <DoctorCopilotPanel authToken={authToken} painLogs={painSummaries} />
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Context & Quick Scenarios */}
          <aside className="w-full lg:w-72 border-b lg:border-b-0 lg:border-r border-[#1e293b] bg-[#0f1629]/70 p-4 overflow-y-auto space-y-4 flex-shrink-0">
            <div className="p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2.5">
              <div className="text-xs font-semibold text-white">Patient Context (Local)</div>
              <input
                type="text"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                placeholder="Medications (e.g. Lisinopril)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
              />
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="Allergies (e.g. Penicillin)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
              />
              <input
                type="text"
                value={conditions}
                onChange={(e) => setConditions(e.target.value)}
                placeholder="Conditions (e.g. Asthma)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
              />
              <label className="flex items-center gap-2 text-[11px] text-[#cbd5e1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePainLog}
                  onChange={(e) => setIncludePainLog(e.target.checked)}
                  className="accent-[#00d4aa]"
                />
                <span>Include Pain Map ({painEntries.length})</span>
              </label>
            </div>

            <div className="p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Model &amp; Provider</span>
                <button
                  type="button"
                  onClick={refreshHealth}
                  className="text-[10px] text-[#00d4aa] hover:underline"
                >
                  Refresh
                </button>
              </div>
              <select
                value={preferredProvider}
                onChange={(e) =>
                  setPreferredProvider(e.target.value as 'auto' | 'ollama-local' | 'clinical-rules-engine')
                }
                aria-label="Clinical AI provider mode"
                className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
              >
                <option value="auto">Auto (Ollama Hybrid → Rules Fallback)</option>
                <option value="clinical-rules-engine">Clinical Rules Engine Only</option>
                {health?.ollama_available && <option value="ollama-local">Local Ollama Force</option>}
              </select>
              {health?.available_models && health.available_models.length > 0 ? (
                <select
                  value={preferredModel}
                  onChange={(e) => setPreferredModel(e.target.value)}
                  aria-label="Local Ollama model"
                  className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                >
                  <option value="">Default ({health.available_models[0]})</option>
                  {health.available_models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-[10px] text-[#94a3b8]">
                  No local Ollama models detected (`127.0.0.1:11434`). Deterministic clinical rules &amp; grounded citations remain active.
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
                Clinical Pathways &amp; Demos
              </div>
              {CAPABILITY_LAUNCHER.map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  onClick={() => sendMessage(sc.prompt)}
                  className="w-full text-left px-3 py-2 rounded-lg bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-xs text-[#cbd5e1] hover:text-white flex items-center gap-2 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#00d4aa] flex-shrink-0" />
                  <span className="truncate">{sc.label}</span>
                </button>
              ))}
            </div>
          </aside>

          {/* Center Chat Thread */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="max-w-2xl mx-auto mt-6 space-y-5">
                  <div className="text-center space-y-2">
                    <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#00d4aa]/15 border border-[#00d4aa]/30">
                      <Bot className="w-6 h-6 text-[#00d4aa]" />
                    </div>
                    <h1 className="text-lg font-bold text-white">
                      MEDNEXUS Clinical Intelligence Platform
                    </h1>
                    <p className="text-xs text-[#94a3b8]">
                      Progressive clinical intake, 4-tier safety triage, anatomy-aware explanations, laboratory/document intelligence, medication reconciliation, and consented doctor documentation.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => sendMessage('I have fever')}
                      className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-left"
                    >
                      <div className="font-semibold text-[#00d4aa]">Symptom Intake: &ldquo;I have fever&rdquo;</div>
                      <div className="text-[11px] text-[#94a3b8] mt-0.5">
                        Starts progressive non-redundant history taking and red-flag triage.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMessage('I have pain in my upper right abdomen')}
                      className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-left"
                    >
                      <div className="font-semibold text-[#00d4aa]">Anatomy-Aware Triage</div>
                      <div className="text-[11px] text-[#94a3b8] mt-0.5">
                        Links symptoms directly to liver, gallbladder, kidney &amp; duodenum in 3D.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('labs')}
                      className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-left"
                    >
                      <div className="font-semibold text-white">Laboratory Report Intelligence</div>
                      <div className="text-[11px] text-[#94a3b8] mt-0.5">
                        Extract PDF/text analytes, flag H/L values, and compare longitudinal trends.
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('medications')}
                      className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-left"
                    >
                      <div className="font-semibold text-white">Medication &amp; Interaction Check</div>
                      <div className="text-[11px] text-[#94a3b8] mt-0.5">
                        Active ingredients, allergy cross-reactivity, and interaction alerts.
                      </div>
                    </button>
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-3xl ${msg.role === 'user' ? 'ml-auto' : 'mr-auto'}`}
                  >
                    <div
                      className={`p-4 rounded-2xl text-sm ${
                        msg.role === 'user'
                          ? 'bg-[#1a2342] border border-[#2d3a52] text-white'
                          : 'bg-[#131b2e] border border-[#1e293b] text-[#e2e8f0]'
                      }`}
                    >
                      {msg.meta?.safety.emergency_detected && (
                        <div className="mb-3 p-3 rounded-xl bg-[#ef4444]/20 border border-[#ef4444]/50 flex items-start gap-2">
                          <ShieldAlert className="w-5 h-5 text-[#ef4444] flex-shrink-0 mt-0.5" />
                          <div className="text-xs text-[#fecaca]">
                            <div className="font-bold uppercase text-[#ef4444]">
                              URGENCY: {msg.meta.safety.triage_label ?? 'EMERGENCY'}
                            </div>
                            {msg.meta.safety.warnings.map((w) => (
                              <p key={w}>{w}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      {!msg.meta?.safety.emergency_detected &&
                        msg.meta &&
                        msg.meta.safety.warnings.length > 0 && (
                          <div className="mb-3 p-2.5 rounded-xl bg-[#f59e0b]/15 border border-[#f59e0b]/40 flex items-start gap-2 text-xs text-[#fde68a]">
                            <AlertTriangle className="w-4 h-4 text-[#f59e0b] flex-shrink-0 mt-0.5" />
                            <div>
                              {msg.meta.safety.warnings.map((w) => (
                                <p key={w}>{w}</p>
                              ))}
                            </div>
                          </div>
                        )}

                      {msg.role === 'assistant' && msg.meta && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded-full bg-[#0a0e1a] border border-[#2d3a52] text-[#00d4aa] font-semibold">
                            Authoritative Clinical Rules
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#0a0e1a] border border-[#1e293b] text-[#94a3b8]">
                            {msg.meta.inference_status === 'hybrid_ollama'
                              ? `Model: ${msg.meta.model_used}`
                              : msg.meta.inference_status === 'rules_only_emergency_locked'
                                ? 'Emergency Safety Locked'
                                : msg.meta.inference_status === 'rules_fallback_ollama_timeout'
                                  ? 'Rules Fallback (Model Timeout)'
                                  : 'Deterministic Rules Engine'}
                          </span>
                        </div>
                      )}

                      <div className="text-xs md:text-sm space-y-0.5">
                        {msg.role === 'assistant'
                          ? renderFormattedReply(msg.content)
                          : msg.content}
                      </div>

                      {msg.meta?.model_generated_explanation && (
                        <div className="mt-3 p-3 rounded-xl bg-[#0a0e1a]/80 border border-[#00d4aa]/30 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-semibold text-[#00d4aa] uppercase tracking-wider">
                              Model-Generated Explanation ({msg.meta.model_used})
                            </span>
                            <span className="text-[#86efac]">Guardrail Verified</span>
                          </div>
                          <div className="text-xs text-[#cbd5e1] leading-relaxed whitespace-pre-line">
                            {msg.meta.model_generated_explanation}
                          </div>
                        </div>
                      )}

                      {msg.meta && !msg.meta.model_generated_explanation && msg.meta.fallback_reason && (
                        <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-[#0a0e1a]/60 border border-[#1e293b] text-[10px] text-[#94a3b8]">
                          Fallback status: {msg.meta.fallback_reason}
                        </div>
                      )}

                      {msg.meta && (
                        <div className="mt-3 pt-3 border-t border-[#1e293b] space-y-2.5 text-xs">
                          {msg.meta.citations.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 font-semibold text-white text-[11px]">
                                <BookOpen className="w-3.5 h-3.5 text-[#00d4aa]" />
                                <span>Retrieved Grounded References</span>
                              </div>
                              {msg.meta.citations.map((c) => (
                                <div key={c.id} className="p-2.5 rounded-lg bg-[#0a0e1a]/70 border border-[#1e293b] text-[11px] space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    {c.url ? (
                                      <a
                                        href={c.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="font-medium text-white hover:text-[#00d4aa] underline decoration-[#2d3a52]"
                                      >
                                        {c.title}
                                      </a>
                                    ) : (
                                      <span className="font-medium text-white">{c.title}</span>
                                    )}
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#1a2342] text-[#00d4aa]">
                                        {c.evidence_type ?? 'Established Knowledge'}
                                      </span>
                                      {c.freshness_status && (
                                        <span
                                          className={`text-[9px] px-1.5 py-0.5 rounded ${
                                            c.freshness_status === 'outdated' || c.freshness_status === 'incomplete'
                                              ? 'bg-[#f59e0b]/20 text-[#fde68a]'
                                              : 'bg-[#22c55e]/15 text-[#86efac]'
                                          }`}
                                        >
                                          {c.freshness_status}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="text-[10px] text-[#94a3b8]">
                                    {c.source_organization ?? c.source}
                                    {c.published_or_updated ? ` • ${c.published_or_updated}` : ''} • [{c.id}]
                                  </div>
                                  {(c.supporting_passage || c.summary) && (
                                    <p className="text-[10px] text-[#cbd5e1] leading-snug">
                                      {c.supporting_passage || c.summary}
                                    </p>
                                  )}
                                  {c.limitations && (
                                    <div className="text-[9px] text-[#f59e0b]">
                                      Limitation: {c.limitations}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {msg.meta.questions_for_doctor.length > 0 && (
                            <div className="space-y-1 text-[11px]">
                              <div className="flex items-center gap-1 font-semibold text-white">
                                <HelpCircle className="w-3.5 h-3.5 text-[#00d4aa]" />
                                <span>Questions for Your Clinician</span>
                              </div>
                              {msg.meta.questions_for_doctor.map((q) => (
                                <div key={q} className="text-[#94a3b8]">• {q}</div>
                              ))}
                            </div>
                          )}

                          <div className="text-[10px] text-[#64748b] flex items-center justify-between gap-2">
                            <span>{msg.meta.safety.safety_note || msg.meta.safety.disclaimer}</span>
                            <span className="whitespace-nowrap">{msg.meta.model_used}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}

              {loading && (
                <div className="max-w-3xl p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] text-xs text-[#94a3b8] flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#00d4aa] animate-pulse" />
                  <span>Evaluating clinical safety rules, retrieved references, and local inference...</span>
                </div>
              )}

              {errorMsg && (
                <div className="max-w-3xl p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/30 text-xs text-[#fca5a5] flex items-center justify-between gap-3">
                  <span>{errorMsg}</span>
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => sendMessage(lastFailedPrompt)}
                      className="px-2.5 py-1 rounded bg-[#ef4444]/20 border border-[#ef4444]/40 text-white font-semibold hover:bg-[#ef4444]/30 flex-shrink-0"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-3.5 border-t border-[#1e293b] bg-[#0f1629]/80"
            >
              <div className="max-w-3xl mx-auto flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Describe symptoms, duration/temp follow-ups, medications, or ask about an organ..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#0a0e1a] border border-[#1e293b] text-xs md:text-sm text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#00d4aa] text-[#0a0e1a] font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{loading ? 'Analyzing...' : 'Send'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right Live Clinical Intelligence Inspector (Triage + Intake Slots + 3D Anatomy + Reasoning) */}
          {latestMeta && (
            <aside className="hidden xl:block w-80 border-l border-[#1e293b] bg-[#0f1629] p-4 overflow-y-auto space-y-4 flex-shrink-0 text-xs">
              <div className="p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[#64748b] font-semibold">
                  Clinical Triage Tier
                </div>
                <div
                  className={`font-bold ${
                    latestMeta.safety.emergency_detected
                      ? 'text-[#ef4444]'
                      : latestMeta.safety.triage_tier === 'urgent_assessment'
                        ? 'text-[#f59e0b]'
                        : 'text-[#00d4aa]'
                  }`}
                >
                  {latestMeta.safety.triage_label ?? latestMeta.safety.urgency}
                </div>
              </div>

              {latestMeta.linked_anatomy && latestMeta.linked_anatomy.length > 0 && (
                <div className="p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <Activity className="w-3.5 h-3.5 text-[#00d4aa]" />
                    <span>{latestMeta.anatomy_region ?? 'Linked 3D Anatomy'}</span>
                  </div>
                  {latestMeta.linked_anatomy.map((a) => (
                    <Link
                      key={a.part_id}
                      href={`/anatomy?part=${encodeURIComponent(a.part_id)}`}
                      className="flex items-center justify-between p-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] hover:border-[#00d4aa]/50"
                    >
                      <div className="min-w-0">
                        <div className="text-white font-medium truncate">{a.name}</div>
                        <div className="text-[10px] text-[#64748b] truncate">{a.system}</div>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#00d4aa] flex-shrink-0" />
                    </Link>
                  ))}
                </div>
              )}

              {latestMeta.clinical_reasoning && (
                <div className="p-3 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-2">
                  <div className="font-semibold text-white">Clinical Reasoning Summary</div>
                  <p className="text-[11px] text-[#cbd5e1] leading-relaxed">
                    {latestMeta.clinical_reasoning.clinical_summary}
                  </p>
                  {latestMeta.clinical_reasoning.negative_findings.length > 0 && (
                    <div>
                      <div className="text-[10px] font-semibold text-[#00d4aa]">Pertinent Negatives</div>
                      {latestMeta.clinical_reasoning.negative_findings.map((n) => (
                        <div key={n} className="text-[11px] text-[#94a3b8]">• {n}</div>
                      ))}
                    </div>
                  )}
                  {latestMeta.clinical_reasoning.differentials.length > 0 && (
                    <div className="space-y-1.5 pt-1 border-t border-[#1e293b]">
                      <div className="text-[10px] font-semibold text-[#fbbf24]">
                        Clinician Differentials (Review Required)
                      </div>
                      {latestMeta.clinical_reasoning.differentials.map((d) => (
                        <div key={d.condition} className="p-2 rounded bg-[#0a0e1a] border border-[#1e293b]">
                          <div className="font-medium text-white">
                            {d.condition}
                            {d.must_not_miss && (
                              <span className="ml-1.5 text-[9px] text-[#ef4444]">[MUST NOT MISS]</span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#64748b]">
                            Gap: {d.opposing_or_missing[0]}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
