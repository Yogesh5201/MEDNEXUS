'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  FileCode2,
  Lock,
  LogOut,
  Plus,
  Shield,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react';
import BiomarkerChart from './BiomarkerChart';
import { useAnatomyStore } from '@/store/anatomy-store';

type UserRole = 'patient' | 'doctor';
type RecordCategory =
  | 'condition'
  | 'medication'
  | 'allergy'
  | 'lab'
  | 'imaging'
  | 'symptom'
  | 'surgery';
type RecordOrigin = 'verified_clinical' | 'self_reported' | 'ai_note';

interface UserPublic {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  specialty?: string | null;
  is_synthetic: boolean;
}

interface HealthRecord {
  id: string;
  patient_id: string;
  category: RecordCategory;
  title: string;
  summary: string;
  record_origin: RecordOrigin;
  recorded_date: string;
  numeric_value?: number | null;
  unit?: string | null;
  reference_range?: string | null;
  author_id: string;
  author_name: string;
  created_at: string;
}

interface ConsentRecord {
  id: string;
  patient_id: string;
  patient_name: string;
  doctor_id: string;
  doctor_name: string;
  doctor_specialty?: string | null;
  status: 'granted' | 'revoked';
  scopes: string[];
  notes: string;
  updated_at: string;
}

interface AuditLogEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_patient_id?: string | null;
  outcome: 'allowed' | 'denied';
  detail: string;
  created_at: string;
}

const SESSION_STORAGE_KEY = 'mednexus_session_token_v1';

const ORIGIN_BADGE: Record<RecordOrigin, { label: string; style: string }> = {
  verified_clinical: {
    label: 'Verified Clinical',
    style: 'bg-[#00d4aa]/15 text-[#00d4aa] border-[#00d4aa]/40',
  },
  self_reported: {
    label: 'Self-Reported',
    style: 'bg-[#3b82f6]/15 text-[#93c5fd] border-[#3b82f6]/40',
  },
  ai_note: {
    label: 'AI Educational Note',
    style: 'bg-[#f59e0b]/15 text-[#fcd34d] border-[#f59e0b]/40',
  },
};

const CATEGORIES: { id: RecordCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'condition', label: 'Conditions' },
  { id: 'medication', label: 'Medications' },
  { id: 'allergy', label: 'Allergies' },
  { id: 'lab', label: 'Labs' },
  { id: 'imaging', label: 'Imaging' },
  { id: 'symptom', label: 'Symptoms' },
  { id: 'surgery', label: 'Surgeries' },
];

export default function HealthPlatformClient() {
  const recordActivity = useAnatomyStore((s) => s.recordActivity);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserPublic | null>(null);
  const [initializing, setInitializing] = useState(true);

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('patient');
  const [specialty, setSpecialty] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Workspace state
  const [activeTab, setActiveTab] = useState<'records' | 'trends' | 'consent' | 'audit'>('records');
  const [categoryFilter, setCategoryFilter] = useState<RecordCategory | 'all'>('all');
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [fhirJson, setFhirJson] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // New record form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState<RecordCategory>('symptom');
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newDate, setNewDate] = useState('2026-11-29');
  const [newOrigin, setNewOrigin] = useState<RecordOrigin>('self_reported');
  const [newNumericVal, setNewNumericVal] = useState('');
  const [newUnit, setNewUnit] = useState('');

  const apiFetch = useCallback(
    async (path: string, authToken: string, init?: RequestInit) => {
      const resp = await fetch(`/api/health-proxy/${path}`, {
        ...init,
        headers: {
          ...(init?.headers ?? {}),
          Authorization: `Bearer ${authToken}`,
        },
      });
      return resp;
    },
    [],
  );

  const loadWorkspaceData = useCallback(
    async (authToken: string, currentUser: UserPublic, patientTarget?: string | null) => {
      setAccessError(null);
      setFhirJson(null);

      // Consents
      const conResp = await apiFetch('health-platform/consents', authToken);
      const conData: ConsentRecord[] = conResp.ok ? await conResp.json() : [];
      setConsents(conData);

      // Audit logs
      const audResp = await apiFetch('health-platform/audit-logs', authToken);
      if (audResp.ok) {
        setAuditLogs(await audResp.json());
      }

      if (currentUser.role === 'patient') {
        const recResp = await apiFetch('health-platform/records', authToken);
        if (recResp.ok) {
          setRecords(await recResp.json());
        }
      } else {
        // Doctor: pick provided patientTarget or first granted patient
        const granted = conData.find((c) => c.status === 'granted');
        const target = patientTarget ?? granted?.patient_id ?? null;
        setSelectedPatientId(target);
        if (target) {
          const recResp = await apiFetch(
            `health-platform/records?patient_id=${encodeURIComponent(target)}`,
            authToken,
          );
          if (recResp.ok) {
            setRecords(await recResp.json());
          } else {
            const err = await recResp.json().catch(() => ({ detail: 'Access denied' }));
            setRecords([]);
            setAccessError(err.detail ?? 'Consent required to access patient records.');
            // Refresh audit logs so the blocked attempt shows up immediately!
            const audRefresh = await apiFetch('health-platform/audit-logs', authToken);
            if (audRefresh.ok) setAuditLogs(await audRefresh.json());
          }
        } else {
          setRecords([]);
        }
      }
    },
    [apiFetch],
  );

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const saved =
        typeof window !== 'undefined'
          ? window.localStorage.getItem(SESSION_STORAGE_KEY)
          : null;
      if (!saved) {
        if (active) setInitializing(false);
        return;
      }
      try {
        const resp = await apiFetch('auth/me', saved);
        if (!resp.ok) {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
          return;
        }
        const me: UserPublic = await resp.json();
        if (!active) return;
        setToken(saved);
        setUser(me);
        await loadWorkspaceData(saved, me);
      } catch {
        // Ignore network failure during initial check
      } finally {
        if (active) setInitializing(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, [apiFetch, loadWorkspaceData]);

  const handleAuthSuccess = async (authToken: string, loggedUser: UserPublic) => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, authToken);
    setToken(authToken);
    setUser(loggedUser);
    setAuthError(null);
    await loadWorkspaceData(authToken, loggedUser);
    recordActivity({
      label: `Signed in as ${loggedUser.role}`,
      detail: loggedUser.full_name,
      href: '/health',
    });
  };

  const performLogin = async (loginEmail: string, loginPass: string) => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const resp = await fetch('/api/health-proxy/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAuthError(data.detail ?? 'Sign-in failed.');
      } else {
        await handleAuthSuccess(data.token, data.user);
      }
    } catch {
      setAuthError('Unable to reach local Health Platform service on port 8000.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const resp = await fetch('/api/health-proxy/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          role: regRole,
          specialty: regRole === 'doctor' ? specialty || 'General Medicine' : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAuthError(data.detail ?? 'Registration failed.');
      } else {
        await handleAuthSuccess(data.token, data.user);
      }
    } catch {
      setAuthError('Unable to reach local Health Platform service.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await apiFetch('auth/logout', token, { method: 'POST' }).catch(() => null);
    }
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setRecords([]);
    setConsents([]);
    setAuditLogs([]);
    setSelectedPatientId(null);
    setFhirJson(null);
  };

  const handleSelectPatient = async (patientId: string) => {
    if (!token || !user) return;
    await loadWorkspaceData(token, user, patientId);
  };

  const handleToggleConsent = async (docId: string, nextStatus: 'granted' | 'revoked') => {
    if (!token || !user) return;
    const resp = await apiFetch('health-platform/consents', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctor_id: docId,
        status: nextStatus,
        scopes: ['records', 'labs', 'imaging', 'timeline'],
        notes:
          nextStatus === 'granted'
            ? 'Authorized clinical access via Patient Portal'
            : 'Consent revoked by patient',
      }),
    });
    if (resp.ok) {
      await loadWorkspaceData(token, user);
    }
  };

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user || !newTitle.trim() || !newSummary.trim()) return;

    const payload = {
      patient_id: user.role === 'doctor' ? selectedPatientId : user.id,
      category: newCategory,
      title: newTitle.trim(),
      summary: newSummary.trim(),
      record_origin: user.role === 'doctor' ? 'verified_clinical' : newOrigin,
      recorded_date: newDate,
      numeric_value: newNumericVal ? Number(newNumericVal) : null,
      unit: newUnit.trim() || null,
    };

    const resp = await apiFetch('health-platform/records', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      setNewTitle('');
      setNewSummary('');
      setNewNumericVal('');
      setNewUnit('');
      setShowAddForm(false);
      await loadWorkspaceData(token, user, selectedPatientId);
    }
  };

  const handleDeleteRecord = async (recordId: string) => {
    if (!token || !user) return;
    const resp = await apiFetch(`health-platform/records/${recordId}`, token, {
      method: 'DELETE',
    });
    if (resp.ok) {
      await loadWorkspaceData(token, user, selectedPatientId);
    }
  };

  const handleLoadFhirPreview = async () => {
    if (!token || !user) return;
    const query =
      user.role === 'doctor' && selectedPatientId
        ? `?patient_id=${encodeURIComponent(selectedPatientId)}`
        : '';
    const resp = await apiFetch(`health-platform/fhir-preview${query}`, token);
    if (resp.ok) {
      const data = await resp.json();
      setFhirJson(JSON.stringify(data, null, 2));
      const audResp = await apiFetch('health-platform/audit-logs', token);
      if (audResp.ok) setAuditLogs(await audResp.json());
    }
  };

  const handleCopyReport = async () => {
    const summaryLines = records.map(
      (r) =>
        `[${r.recorded_date}] (${r.category.toUpperCase()} | ${ORIGIN_BADGE[r.record_origin].label}) ${r.title}: ${r.summary}` +
        (r.numeric_value !== null && r.numeric_value !== undefined
          ? ` — ${r.numeric_value} ${r.unit ?? ''}`
          : ''),
    );
    try {
      await navigator.clipboard.writeText(
        `MEDNEXUS Synthetic Health Summary\nPatient ID: ${user?.role === 'doctor' ? selectedPatientId : user?.id}\n\n${summaryLines.join('\n')}`,
      );
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const filteredRecords = useMemo(() => {
    if (categoryFilter === 'all') return records;
    return records.filter((r) => r.category === categoryFilter);
  }, [records, categoryFilter]);

  const biomarkerGroups = useMemo(() => {
    const groups: Record<
      string,
      {
        id: string;
        date: string;
        value: number;
        unit: string;
        origin: RecordOrigin;
        referenceRange?: string | null;
      }[]
    > = {};

    records.forEach((r) => {
      if (r.category === 'lab' && r.numeric_value !== null && r.numeric_value !== undefined) {
        if (!groups[r.title]) groups[r.title] = [];
        groups[r.title].push({
          id: r.id,
          date: r.recorded_date,
          value: r.numeric_value,
          unit: r.unit ?? '',
          origin: r.record_origin,
          referenceRange: r.reference_range,
        });
      }
    });
    return groups;
  }, [records]);

  if (initializing) {
    return (
      <div className="p-8 text-center text-sm text-[#94a3b8]">
        Loading Health Platform session...
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // UNAUTHENTICATED VIEW (SIGN IN / REGISTER)
  // ─────────────────────────────────────────────
  if (!user || !token) {
    return (
      <div className="p-6 md:p-8 pb-20 max-w-4xl mx-auto space-y-6">
        <div className="p-4 rounded-xl bg-[#131b2e] border border-[#f59e0b]/40 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#f59e0b] flex-shrink-0 mt-0.5" />
          <div className="text-xs text-[#cbd5e1] leading-relaxed">
            <strong className="text-[#f59e0b]">Synthetic Development Environment:</strong> Use the
            pre-seeded synthetic patient and clinician accounts below to explore Personal Health
            Records, Consent Management, RBAC enforcement, and Audit Logging. Do not enter real
            patient medical information.
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Quick Synthetic Accounts */}
          <div className="p-5 rounded-2xl bg-[#131b2e] border border-[#1e293b] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="w-4 h-4 text-[#00d4aa]" />
              <span>Quick Synthetic Demo Sign-In</span>
            </div>
            <p className="text-xs text-[#94a3b8]">
              Test strict separation between patient portals and consented clinician workspaces.
            </p>

            <button
              type="button"
              disabled={authLoading}
              onClick={() =>
                performLogin('maya.patel@synthetic.mednexus.local', 'PatientDemo!2026')
              }
              className="w-full p-3.5 rounded-xl bg-[#0a0e1a] border border-[#1e293b] hover:border-[#00d4aa] text-left transition-colors"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#00d4aa]" />
                  Maya Patel (Synthetic Patient)
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#00d4aa]/15 text-[#00d4aa]">
                  Patient Role
                </span>
              </div>
              <p className="text-[11px] text-[#64748b]">
                Has labs, meds, allergies, imaging, &amp; active consent to Dr. Arjun Rao.
              </p>
            </button>

            <button
              type="button"
              disabled={authLoading}
              onClick={() =>
                performLogin('rohan.verma@synthetic.mednexus.local', 'PatientDemo!2026')
              }
              className="w-full p-3.5 rounded-xl bg-[#0a0e1a] border border-[#1e293b] hover:border-[#00d4aa] text-left transition-colors"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#3b82f6]" />
                  Rohan Verma (Synthetic Patient)
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#3b82f6]/15 text-[#93c5fd]">
                  Patient Role
                </span>
              </div>
              <p className="text-[11px] text-[#64748b]">
                Consent currently revoked — lets you inspect blocked-access audit entries.
              </p>
            </button>

            <button
              type="button"
              disabled={authLoading}
              onClick={() =>
                performLogin('dr.arjun.rao@synthetic.mednexus.local', 'DoctorDemo!2026')
              }
              className="w-full p-3.5 rounded-xl bg-[#0a0e1a] border border-[#1e293b] hover:border-[#00d4aa] text-left transition-colors"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-[#00d4aa]" />
                  Dr. Arjun Rao (Synthetic Clinician)
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#1a2342] text-[#cbd5e1] border border-[#2d3a52]">
                  Doctor Role
                </span>
              </div>
              <p className="text-[11px] text-[#64748b]">
                Can view &amp; document Maya&apos;s records; blocked on Rohan unless consented.
              </p>
            </button>
          </div>

          {/* Standard Login / Register Form */}
          <div className="p-5 rounded-2xl bg-[#131b2e] border border-[#1e293b] space-y-4">
            <div className="flex gap-2 border-b border-[#1e293b] pb-3">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  authMode === 'login'
                    ? 'bg-[#00d4aa] text-[#0a0e1a]'
                    : 'text-[#94a3b8] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  authMode === 'register'
                    ? 'bg-[#00d4aa] text-[#0a0e1a]'
                    : 'text-[#94a3b8] hover:text-white'
                }`}
              >
                Create Synthetic Account
              </button>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-[#ef4444]/15 border border-[#ef4444]/40 text-xs text-[#fecaca]">
                {authError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (authMode === 'login') {
                  performLogin(email, password);
                } else {
                  handleRegister(e);
                }
              }}
              className="space-y-3"
            >
              {authMode === 'register' && (
                <>
                  <div>
                    <label htmlFor="reg-name" className="block text-[11px] text-[#94a3b8] mb-1">
                      Full Name (Synthetic)
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="reg-role" className="block text-[11px] text-[#94a3b8] mb-1">
                        Role
                      </label>
                      <select
                        id="reg-role"
                        value={regRole}
                        onChange={(e) => setRegRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
                      >
                        <option value="patient">Patient</option>
                        <option value="doctor">Doctor</option>
                      </select>
                    </div>
                    {regRole === 'doctor' && (
                      <div>
                        <label htmlFor="reg-spec" className="block text-[11px] text-[#94a3b8] mb-1">
                          Specialty
                        </label>
                        <input
                          id="reg-spec"
                          type="text"
                          value={specialty}
                          onChange={(e) => setSpecialty(e.target.value)}
                          placeholder="Internal Medicine"
                          className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-[11px] text-[#94a3b8] mb-1">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
                />
              </div>

              <div>
                <label htmlFor="auth-pass" className="block text-[11px] text-[#94a3b8] mb-1">
                  Password {authMode === 'register' && '(min 8 chars)'}
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-xs disabled:opacity-50"
              >
                {authLoading
                  ? 'Authenticating...'
                  : authMode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // AUTHENTICATED PORTAL (PATIENT OR DOCTOR)
  // ─────────────────────────────────────────────
  const activePatientConsent =
    user.role === 'doctor'
      ? consents.find((c) => c.patient_id === selectedPatientId)
      : null;

  return (
    <div className="p-6 md:p-8 pb-20 max-w-6xl mx-auto space-y-6">
      {/* Identity & Role Header */}
      <div className="p-4 rounded-2xl bg-[#131b2e] border border-[#1e293b] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#00d4aa]/15 border border-[#00d4aa]/40 flex items-center justify-center">
            {user.role === 'doctor' ? (
              <Stethoscope className="w-5 h-5 text-[#00d4aa]" />
            ) : (
              <UserCheck className="w-5 h-5 text-[#00d4aa]" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-white">{user.full_name}</h1>
              <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#1a2342] border border-[#2d3a52] text-[#00d4aa]">
                {user.role === 'doctor' ? `Doctor • ${user.specialty ?? 'Clinician'}` : 'Patient Portal'}
              </span>
            </div>
            <p className="text-xs text-[#64748b]">{user.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {records.length > 0 && (
            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] text-xs text-white hover:border-[#00d4aa]"
            >
              {copiedReport ? (
                <Check className="w-3.5 h-3.5 text-[#00d4aa]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#00d4aa]" />
              )}
              <span>{copiedReport ? 'Copied Report' : 'Copy Summary Report'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-[#94a3b8] hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Doctor Patient Roster Bar */}
      {user.role === 'doctor' && (
        <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              Patient Directory (Consent-Enforced)
            </span>
            <span className="text-[11px] text-[#94a3b8]">
              Clinicians remain responsible for all clinical decisions
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {consents.map((c) => {
              const active = selectedPatientId === c.patient_id;
              const granted = c.status === 'granted';
              return (
                <button
                  key={c.patient_id}
                  type="button"
                  onClick={() => handleSelectPatient(c.patient_id)}
                  className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#1a2342] border-[#00d4aa]'
                      : 'bg-[#0a0e1a] border-[#1e293b] hover:border-[#2d3a52]'
                  }`}
                >
                  <div className="font-medium text-white">{c.patient_name}</div>
                  <div
                    className={`text-[10px] ${
                      granted ? 'text-[#22c55e]' : 'text-[#ef4444]'
                    }`}
                  >
                    {granted ? 'Consent Granted' : 'No Consent (403 Blocked)'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Blocked Access Alert */}
      {accessError && (
        <div className="p-4 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#ef4444] flex-shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-bold text-[#ef4444] uppercase tracking-wider mb-0.5">
              Access Blocked by Consent Policy
            </div>
            <p className="text-xs text-[#fecaca]">{accessError}</p>
            <p className="text-[11px] text-[#94a3b8] mt-1">
              This blocked access attempt has been recorded in the immutable audit log.
            </p>
          </div>
        </div>
      )}

      {/* Main Workspace Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#1e293b] pb-3">
        {(
          [
            { id: 'records', label: 'Health Timeline & Records', icon: ClipboardList },
            { id: 'trends', label: 'Biomarker Trends', icon: Activity },
            { id: 'consent', label: 'Consent & Access', icon: Shield },
            { id: 'audit', label: 'Audit Logs & FHIR', icon: FileCode2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? 'bg-[#00d4aa] text-[#0a0e1a]'
                  : 'bg-[#131b2e] text-[#94a3b8] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: HEALTH TIMELINE & RECORDS */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-[#00d4aa]/15 text-[#00d4aa] border-[#00d4aa]/50'
                      : 'bg-[#131b2e] text-[#94a3b8] border-[#1e293b] hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {(user.role === 'patient' || activePatientConsent?.status === 'granted') && (
              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {user.role === 'doctor' ? 'Add Verified Clinical Entry' : 'Add Health Entry'}
                </span>
              </button>
            )}
          </div>

          {showAddForm && (
            <form
              onSubmit={handleCreateRecord}
              className="p-4 rounded-xl bg-[#131b2e] border border-[#00d4aa]/40 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="rec-cat" className="block text-[11px] text-[#94a3b8] mb-1">
                    Category
                  </label>
                  <select
                    id="rec-cat"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as RecordCategory)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                  >
                    <option value="condition">Condition</option>
                    <option value="medication">Medication</option>
                    <option value="allergy">Allergy</option>
                    <option value="lab">Lab Result</option>
                    <option value="imaging">Imaging Record</option>
                    <option value="symptom">Symptom</option>
                    <option value="surgery">Surgery / Injury</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="rec-date" className="block text-[11px] text-[#94a3b8] mb-1">
                    Date
                  </label>
                  <input
                    id="rec-date"
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    required
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                  />
                </div>

                {user.role === 'patient' ? (
                  <div>
                    <label htmlFor="rec-origin" className="block text-[11px] text-[#94a3b8] mb-1">
                      Entry Source
                    </label>
                    <select
                      id="rec-origin"
                      value={newOrigin}
                      onChange={(e) => setNewOrigin(e.target.value as RecordOrigin)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                    >
                      <option value="self_reported">Self-Reported</option>
                      <option value="ai_note">AI Educational Note</option>
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end pb-1.5 text-[11px] text-[#00d4aa]">
                    Logged as Verified Clinical Record
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="rec-title" className="block text-[11px] text-[#94a3b8] mb-1">
                    Title
                  </label>
                  <input
                    id="rec-title"
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Vitamin D (25-OH)"
                    required
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                  />
                </div>
                {newCategory === 'lab' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="rec-val" className="block text-[11px] text-[#94a3b8] mb-1">
                        Value
                      </label>
                      <input
                        id="rec-val"
                        type="number"
                        step="0.1"
                        value={newNumericVal}
                        onChange={(e) => setNewNumericVal(e.target.value)}
                        placeholder="34.5"
                        className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="rec-unit" className="block text-[11px] text-[#94a3b8] mb-1">
                        Unit
                      </label>
                      <input
                        id="rec-unit"
                        type="text"
                        value={newUnit}
                        onChange={(e) => setNewUnit(e.target.value)}
                        placeholder="ng/mL"
                        className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="rec-sum" className="block text-[11px] text-[#94a3b8] mb-1">
                  Summary / Clinical Details
                </label>
                <textarea
                  id="rec-sum"
                  rows={2}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold"
                >
                  Save Record
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#0a0e1a] text-[#94a3b8] text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {filteredRecords.length === 0 ? (
            <div className="p-8 rounded-xl bg-[#131b2e] border border-[#1e293b] text-center text-xs text-[#64748b]">
              No records visible for this selection.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRecords.map((rec) => {
                const badge = ORIGIN_BADGE[rec.record_origin];
                return (
                  <div
                    key={rec.id}
                    className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-[#1a2342] text-[#cbd5e1]">
                          {rec.category}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${badge.style}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] text-[#64748b]">{rec.recorded_date}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-white">
                        {rec.title}
                        {rec.numeric_value !== null && rec.numeric_value !== undefined && (
                          <span className="ml-2 text-[#00d4aa]">
                            {rec.numeric_value} {rec.unit}
                          </span>
                        )}
                      </h3>
                      <p className="text-xs text-[#94a3b8] leading-relaxed">{rec.summary}</p>
                      <div className="text-[10px] text-[#64748b]">
                        Author: {rec.author_name}
                        {rec.reference_range ? ` • Reference: ${rec.reference_range}` : ''}
                      </div>
                    </div>

                    {(user.role === 'patient' || rec.author_id === user.id) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(rec.id)}
                        className="p-1.5 rounded-lg text-[#64748b] hover:text-[#ef4444] hover:bg-[#1a2342]"
                        aria-label={`Delete ${rec.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BIOMARKER TRENDS */}
      {activeTab === 'trends' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.keys(biomarkerGroups).length === 0 ? (
            <div className="md:col-span-2 p-8 rounded-xl bg-[#131b2e] border border-[#1e293b] text-center text-xs text-[#64748b]">
              No numeric lab biomarker records available for this view.
            </div>
          ) : (
            Object.entries(biomarkerGroups).map(([title, pts]) => (
              <BiomarkerChart key={title} title={title} points={pts} />
            ))
          )}
        </div>
      )}

      {/* TAB 3: CONSENT MANAGEMENT */}
      {activeTab === 'consent' && (
        <div className="space-y-3">
          {consents.map((c) => {
            const granted = c.status === 'granted';
            return (
              <div
                key={c.id}
                className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      {user.role === 'patient' ? c.doctor_name : c.patient_name}
                    </span>
                    {granted ? (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/30">
                        <CheckCircle2 className="w-3 h-3" /> Granted
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/30">
                        <XCircle className="w-3 h-3" /> Revoked
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#94a3b8]">{c.notes}</p>
                  <p className="text-[10px] text-[#64748b]">
                    Scopes: {c.scopes.length ? c.scopes.join(', ') : 'None'}
                  </p>
                </div>

                {user.role === 'patient' && (
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleConsent(c.doctor_id, granted ? 'revoked' : 'granted')
                    }
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      granted
                        ? 'bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/40 hover:bg-[#ef4444]/25'
                        : 'bg-[#00d4aa] text-[#0a0e1a] hover:bg-[#00e5bf]'
                    }`}
                  >
                    {granted ? 'Revoke Consent' : 'Grant Consent'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 4: AUDIT LOGS & FHIR R4 */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {/* FHIR R4 Export Preview */}
          <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  HL7 FHIR R4 Bundle Preview
                </h3>
                <p className="text-xs text-[#94a3b8]">
                  Standards-ready JSON export for synthetic Patient, Conditions, Observations, Medications, and Allergies.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadFhirPreview}
                className="px-3.5 py-1.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] hover:border-[#00d4aa] text-xs font-medium text-white"
              >
                Generate FHIR Bundle
              </button>
            </div>
            {fhirJson && (
              <pre className="p-3 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-[11px] text-[#00d4aa] overflow-x-auto max-h-64">
                {fhirJson}
              </pre>
            )}
          </div>

          {/* Audit Log Table */}
          <div className="rounded-xl bg-[#131b2e] border border-[#1e293b] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1e293b] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Security &amp; Access Audit Log</h3>
              <span className="text-[11px] text-[#64748b]">{auditLogs.length} events</span>
            </div>
            <div className="divide-y divide-[#1e293b] max-h-80 overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded ${
                          log.outcome === 'allowed'
                            ? 'bg-[#22c55e]/15 text-[#22c55e]'
                            : 'bg-[#ef4444]/15 text-[#ef4444]'
                        }`}
                      >
                        {log.outcome}
                      </span>
                      <span className="font-medium text-white">{log.action}</span>
                      <span className="text-[#94a3b8]">by {log.actor_name}</span>
                    </div>
                    <p className="text-[11px] text-[#64748b] mt-0.5">{log.detail}</p>
                  </div>
                  <span className="text-[10px] text-[#64748b]">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
