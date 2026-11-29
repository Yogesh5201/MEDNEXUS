'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  FileText,
  HelpCircle,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';
import { usePainStore } from '@/store/pain-store';

interface EvidenceCitation {
  id: string;
  title: string;
  source: string;
  summary: string;
  relevance_score: number;
}

interface SafetyAssessment {
  urgency: 'routine' | 'prompt_care' | 'emergency';
  emergency_detected: boolean;
  warnings: string[];
  blocked_autonomous_action: boolean;
  disclaimer: string;
}

interface MedicalChatResponse {
  reply: string;
  uncertainty_note: string;
  confidence_level: string;
  citations: EvidenceCitation[];
  safety: SafetyAssessment;
  differential_considerations: string[];
  questions_for_doctor: string[];
  provider_used: string;
  model_used: string;
}

interface DocumentSummaryResponse {
  summary: string;
  key_points: string[];
  questions_for_doctor: string[];
  safety: SafetyAssessment;
  provider_used: string;
  model_used: string;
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
}

const SYNTHETIC_SCENARIOS = [
  {
    label: 'Fever & body aches',
    message: 'I have fever (101.5°F) since yesterday with chills and body aches.',
    allergies: '',
    medications: '',
    conditions: '',
  },
  {
    label: 'Knee soreness after running',
    message:
      'I noticed mild aching soreness in my right knee after a 5km run yesterday. No swelling or locking.',
    allergies: '',
    medications: '',
    conditions: '',
  },
  {
    label: 'Chest tightness (Safety check)',
    message:
      'I have sudden chest tightness and shortness of breath spreading to my left arm.',
    allergies: '',
    medications: '',
    conditions: '',
  },
  {
    label: 'Penicillin allergy & throat pain',
    message:
      'I have a sore throat and mild fever. Which medication questions should I ask my doctor?',
    allergies: 'Penicillin',
    medications: 'Lisinopril',
    conditions: 'Hypertension',
  },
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

const SAMPLE_SYNTHETIC_NOTE =
  'Synthetic Outpatient Visit Summary: Patient seen for mild right knee soreness following a 5km run. Physical exam showed full range of motion without joint swelling or instability. Recommended rest, gradual return to activity, and follow-up if pain persists beyond 7 days or swelling develops.';

export default function MedicalAIClient() {
  const audienceMode = useAnatomyStore((s) => s.audienceMode);
  const recordActivity = useAnatomyStore((s) => s.recordActivity);
  const painEntries = usePainStore((s) => s.entries);
  const hydratePain = usePainStore((s) => s.hydrate);

  const [tab, setTab] = useState<'chat' | 'summarize'>('chat');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Context fields
  const [medications, setMedications] = useState('');
  const [allergies, setAllergies] = useState('');
  const [conditions, setConditions] = useState('');
  const [includePainLog, setIncludePainLog] = useState(true);

  // Document summary state
  const [docText, setDocText] = useState('');
  const [docSummary, setDocSummary] = useState<DocumentSummaryResponse | null>(null);
  const [docLoading, setDocLoading] = useState(false);

  useEffect(() => {
    hydratePain();
    fetch('/api/ai/health')
      .then((r) => r.json())
      .then((data: HealthStatus) => setHealth(data))
      .catch(() => setHealth({ backend_connected: false }));
  }, [hydratePain]);

  const splitCsv = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || loading) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          audience_mode: audienceMode,
          context: {
            medications: splitCsv(medications),
            allergies: splitCsv(allergies),
            conditions: splitCsv(conditions),
            pain_observations: includePainLog
              ? painEntries.map(
                  (p) => `${p.bodyRegion}: ${p.type}, severity ${p.severity}/10, ${p.duration}`,
                )
              : [],
          },
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error ?? 'Failed to receive response from Medical AI service.');
      } else {
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          meta: data as MedicalChatResponse,
        };
        setMessages([...nextMessages, aiMsg]);
        setHealth((prev) => ({
          ...prev,
          backend_connected: true,
          ollama_available: data.provider_used === 'ollama-local',
          active_adapter: data.provider_used,
        }));
        recordActivity({
          label: 'Consulted Medical AI',
          detail: trimmed.slice(0, 48),
          href: '/ai',
        });
      }
    } catch {
      setErrorMsg('Network error reaching the local Medical AI backend.');
    } finally {
      setLoading(false);
    }
  };

  const handleSummarize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (docText.trim().length < 10 || docLoading) return;
    setErrorMsg(null);
    setDocLoading(true);
    try {
      const resp = await fetch('/api/ai/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document_text: docText.trim(),
          audience_mode: audienceMode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error ?? 'Could not summarize document.');
      } else {
        setDocSummary(data as DocumentSummaryResponse);
      }
    } catch {
      setErrorMsg('Unable to reach the local summarizer service.');
    } finally {
      setDocLoading(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-4rem)] overflow-hidden">
      {/* Left Context Panel */}
      <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-[#1e293b] bg-[#0f1629] p-4 overflow-y-auto flex-shrink-0 space-y-4">
        {/* Connection Status */}
        <div className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-white">Local Assistant Status</span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                health?.backend_connected
                  ? 'bg-[#00d4aa]/20 text-[#00d4aa]'
                  : 'bg-[#f59e0b]/20 text-[#f59e0b]'
              }`}
            >
              {health === null
                ? 'Checking...'
                : health.backend_connected
                  ? health.ollama_available
                    ? 'Ollama Active'
                    : 'Local Reference Active'
                  : 'Service Offline'}
            </span>
          </div>
          <p className="text-[11px] text-[#94a3b8] leading-relaxed">
            {health?.backend_connected
              ? health.ollama_available
                ? `Connected to local Ollama (${health.available_models?.[0] ?? 'local model'}) with safety checks.`
                : 'Connected to local FastAPI safety and medical reference service (Ollama not detected on host).'
              : 'Start the local FastAPI backend on port 8000 to chat or summarize notes.'}
          </p>
        </div>

        {/* Health Context Inputs (Synthetic/Local) */}
        <div className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
          <div className="text-xs font-semibold text-white">Optional Context (Synthetic/Local)</div>

          <div>
            <label htmlFor="ai-meds" className="block text-[11px] text-[#94a3b8] mb-1">
              Current Medications
            </label>
            <input
              id="ai-meds"
              type="text"
              value={medications}
              onChange={(e) => setMedications(e.target.value)}
              placeholder="e.g. Lisinopril, Metformin"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          <div>
            <label htmlFor="ai-allergies" className="block text-[11px] text-[#94a3b8] mb-1">
              Allergies
            </label>
            <input
              id="ai-allergies"
              type="text"
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="e.g. Penicillin, Latex"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          <div>
            <label htmlFor="ai-conditions" className="block text-[11px] text-[#94a3b8] mb-1">
              Existing Conditions
            </label>
            <input
              id="ai-conditions"
              type="text"
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              placeholder="e.g. Asthma, Hypertension"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[#cbd5e1] cursor-pointer">
            <input
              type="checkbox"
              checked={includePainLog}
              onChange={(e) => setIncludePainLog(e.target.checked)}
              className="accent-[#00d4aa]"
            />
            <span>Include saved Pain Log ({painEntries.length})</span>
          </label>
        </div>

        {/* Synthetic Scenarios */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748b] px-1">
            Try Synthetic Scenario
          </div>
          {SYNTHETIC_SCENARIOS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              onClick={() => {
                setTab('chat');
                setAllergies(sc.allergies);
                setMedications(sc.medications);
                setConditions(sc.conditions);
                setInput(sc.message);
              }}
              className="w-full text-left px-3 py-2 rounded-lg bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-xs text-[#cbd5e1] hover:text-white transition-colors flex items-center gap-2"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00d4aa] flex-shrink-0" />
              <span className="truncate">{sc.label}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col bg-[#0a0e1a] min-w-0 pb-14 md:pb-0">
        {/* Top Mode Tabs + Safety Banner */}
        <div className="px-4 md:px-6 py-3 border-b border-[#1e293b] bg-[#0f1629]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'chat'
                  ? 'bg-[#00d4aa] text-[#0a0e1a]'
                  : 'bg-[#131b2e] text-[#94a3b8] hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Health Q&amp;A</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('summarize')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === 'summarize'
                  ? 'bg-[#00d4aa] text-[#0a0e1a]'
                  : 'bg-[#131b2e] text-[#94a3b8] hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Summarize Medical Note</span>
            </button>
          </div>

          <span className="text-[11px] text-[#94a3b8]">
            Never diagnoses or prescribes •{' '}
            <strong className="text-[#00d4aa]">
              {audienceMode === 'public' ? 'Everyday Language' : 'Clinician Reference Mode'}
            </strong>
          </span>
        </div>

        {errorMsg && (
          <div className="mx-4 md:mx-6 mt-3 p-3 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-xs text-[#fecaca]">
            {errorMsg}
          </div>
        )}

        {tab === 'chat' ? (
          <>
            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="max-w-xl mx-auto py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#131b2e] border border-[#1e293b] flex items-center justify-center mx-auto">
                    <Bot className="w-6 h-6 text-[#00d4aa]" />
                  </div>
                  <h2 className="text-lg font-semibold text-white">
                    Ask a Health or Anatomy Question
                  </h2>
                  <p className="text-xs text-[#94a3b8] leading-relaxed">
                    Describe symptoms, medications, or anatomy questions—or select a synthetic test
                    scenario on the left. MEDNEXUS checks for emergency warning signs, cites local
                    medical sources, and helps you prepare questions for a doctor.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-3xl ${msg.role === 'user' ? 'ml-auto' : 'mr-auto'}`}
                  >
                    <div
                      className={`p-4 rounded-2xl text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#1a2342] border border-[#2d3a52] text-white'
                          : 'bg-[#131b2e] border border-[#1e293b] text-[#e2e8f0]'
                      }`}
                    >
                      {/* Emergency alert */}
                      {msg.meta?.safety.emergency_detected && (
                        <div className="mb-3 p-3 rounded-xl bg-[#ef4444]/20 border border-[#ef4444]/50 flex items-start gap-2.5">
                          <ShieldAlert className="w-5 h-5 text-[#ef4444] flex-shrink-0 mt-0.5" />
                          <div className="text-xs text-[#fecaca] space-y-1">
                            <div className="font-bold uppercase tracking-wider text-[#ef4444]">
                              Emergency Warning Sign Detected
                            </div>
                            {msg.meta.safety.warnings.map((w) => (
                              <p key={w}>{w}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Non-emergency warnings */}
                      {!msg.meta?.safety.emergency_detected &&
                        msg.meta &&
                        msg.meta.safety.warnings.length > 0 && (
                          <div className="mb-3 p-3 rounded-xl bg-[#f59e0b]/15 border border-[#f59e0b]/40 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-[#f59e0b] flex-shrink-0 mt-0.5" />
                            <div className="text-xs text-[#fde68a] space-y-1">
                              {msg.meta.safety.warnings.map((w) => (
                                <p key={w}>{w}</p>
                              ))}
                            </div>
                          </div>
                        )}

                      <div className="text-xs md:text-sm space-y-0.5">
                        {msg.role === 'assistant'
                          ? renderFormattedReply(msg.content)
                          : msg.content}
                      </div>

                      {/* Metadata for Assistant replies */}
                      {msg.meta && (
                        <div className="mt-4 pt-3 border-t border-[#1e293b] space-y-3 text-xs">
                          {/* Uncertainty */}
                          <div className="text-[11px] text-[#94a3b8]">
                            <strong className="text-[#cbd5e1]">Uncertainty &amp; Scope:</strong>{' '}
                            {msg.meta.uncertainty_note}
                          </div>

                          {/* Clinician Differential Considerations (Professional view only) */}
                          {msg.meta.differential_considerations.length > 0 && (
                            <div className="p-3 rounded-xl bg-[#0a0e1a]/70 border border-[#1e293b]">
                              <div className="flex items-center gap-1.5 font-semibold text-[#00d4aa] mb-1.5">
                                <Stethoscope className="w-3.5 h-3.5" />
                                <span>Clinician Differential Considerations (Decision Support)</span>
                              </div>
                              <ul className="space-y-1 text-[11px] text-[#cbd5e1]">
                                {msg.meta.differential_considerations.map((d) => (
                                  <li key={d}>• {d}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Citations */}
                          {msg.meta.citations.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5 font-semibold text-white">
                                <BookOpen className="w-3.5 h-3.5 text-[#00d4aa]" />
                                <span>Medical Knowledge Sources</span>
                              </div>
                              {msg.meta.citations.map((c) => (
                                <div
                                  key={c.id}
                                  className="p-2.5 rounded-lg bg-[#0a0e1a]/60 border border-[#1e293b]"
                                >
                                  <div className="font-medium text-white text-[11px]">
                                    {c.title}
                                  </div>
                                  <div className="text-[10px] text-[#00d4aa] mb-0.5">
                                    {c.source}
                                  </div>
                                  <p className="text-[11px] text-[#94a3b8]">{c.summary}</p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Questions for doctor */}
                          {msg.meta.questions_for_doctor.length > 0 && (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 font-semibold text-white">
                                <HelpCircle className="w-3.5 h-3.5 text-[#00d4aa]" />
                                <span>Questions to Ask Your Doctor</span>
                              </div>
                              <ul className="space-y-0.5 text-[11px] text-[#94a3b8]">
                                {msg.meta.questions_for_doctor.map((q) => (
                                  <li key={q}>• {q}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="text-[10px] text-[#64748b] flex items-center justify-between">
                            <span>{msg.meta.safety.disclaimer}</span>
                            <span className="ml-2 whitespace-nowrap">{msg.meta.model_used}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="p-4 border-t border-[#1e293b] bg-[#0f1629]/80"
            >
              <div className="max-w-3xl mx-auto flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Describe a symptom, medication question, or anatomy topic..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#0a0e1a] border border-[#1e293b] text-sm text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{loading ? 'Checking...' : 'Ask'}</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          /* Document Summarizer Tab */
          <div className="flex-1 overflow-y-auto p-4 md:p-6">
            <div className="max-w-3xl mx-auto space-y-5">
              <form
                onSubmit={handleSummarize}
                className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    Medical Document Summarizer
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDocText(SAMPLE_SYNTHETIC_NOTE)}
                    className="text-xs text-[#00d4aa] hover:underline"
                  >
                    Load Synthetic Sample Note
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  placeholder="Paste a synthetic lab report, visit summary, or discharge note here..."
                  className="w-full p-3 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
                />
                <button
                  type="submit"
                  disabled={docLoading || docText.trim().length < 10}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-xs disabled:opacity-50"
                >
                  {docLoading ? 'Summarizing...' : 'Summarize Note'}
                </button>
              </form>

              {docSummary && (
                <div className="p-5 rounded-xl bg-[#131b2e] border border-[#00d4aa]/40 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Summary</h3>
                  <p className="text-[#e2e8f0] leading-relaxed">{docSummary.summary}</p>
                  {docSummary.key_points.length > 0 && (
                    <div>
                      <div className="font-semibold text-[#00d4aa] mb-1">Key Points</div>
                      <ul className="space-y-1 text-[#cbd5e1]">
                        {docSummary.key_points.map((pt) => (
                          <li key={pt}>• {pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div>
                    <div className="font-semibold text-white mb-1">
                      Questions for Your Doctor
                    </div>
                    <ul className="space-y-1 text-[#94a3b8]">
                      {docSummary.questions_for_doctor.map((q) => (
                        <li key={q}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-[10px] text-[#64748b] pt-2 border-t border-[#1e293b]">
                    {docSummary.safety.disclaimer}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
