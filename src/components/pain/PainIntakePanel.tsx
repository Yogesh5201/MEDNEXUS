'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import { usePainStore } from '@/store/pain-store';
import { useAnatomyStore } from '@/store/anatomy-store';
import type { PainFrequency, PainOnset, PainType } from '@/types/anatomy';

const PAIN_TYPES: { id: PainType; label: string }[] = [
  { id: 'aching', label: 'Aching' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'dull', label: 'Dull' },
  { id: 'burning', label: 'Burning' },
  { id: 'throbbing', label: 'Throbbing' },
  { id: 'stabbing', label: 'Stabbing' },
  { id: 'cramping', label: 'Cramping' },
];

const COMMON_TRIGGERS = [
  'Movement',
  'Deep breath',
  'Eating',
  'Touch / Pressure',
  'Stress',
  'Rest / Lying down',
];

export default function PainIntakePanel() {
  const entries = usePainStore((s) => s.entries);
  const selectedEntryId = usePainStore((s) => s.selectedEntryId);
  const draftPosition = usePainStore((s) => s.draftPosition);
  const draftRegion = usePainStore((s) => s.draftRegion);
  const setDraftRegion = usePainStore((s) => s.setDraftRegion);
  const clearDraftPoint = usePainStore((s) => s.clearDraftPoint);
  const addEntry = usePainStore((s) => s.addEntry);
  const removeEntry = usePainStore((s) => s.removeEntry);
  const clearAllEntries = usePainStore((s) => s.clearAllEntries);
  const selectEntry = usePainStore((s) => s.selectEntry);
  const recordActivity = useAnatomyStore((s) => s.recordActivity);

  const [painType, setPainType] = useState<PainType>('aching');
  const [severity, setSeverity] = useState<number>(4);
  const [duration, setDuration] = useState('Since today');
  const [onset, setOnset] = useState<PainOnset>('gradual');
  const [frequency, setFrequency] = useState<PainFrequency>('occasional');
  const [triggers, setTriggers] = useState<string[]>([]);
  const [radiationPath, setRadiationPath] = useState('');
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);

  const toggleTrigger = (tag: string) => {
    setTriggers((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  };

  const isUrgentPattern =
    severity >= 7 &&
    /chest|head|neck|throat/i.test(draftRegion);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftPosition || !draftRegion.trim()) return;

    const saved = addEntry({
      bodyRegion: draftRegion.trim(),
      position: draftPosition,
      severity,
      type: painType,
      duration: duration.trim() || 'Unspecified',
      onset,
      frequency,
      triggers,
      radiationPath: radiationPath.trim() || 'None',
      notes: notes.trim(),
    });

    recordActivity({
      label: `Logged pain note: ${saved.bodyRegion}`,
      detail: `Severity ${saved.severity}/10 • ${saved.type}`,
      href: '/pain',
    });

    setTriggers([]);
    setRadiationPath('');
    setNotes('');
  };

  const handleCopySummary = async () => {
    if (entries.length === 0) return;
    const text = entries
      .map(
        (item, idx) =>
          `${idx + 1}. ${item.bodyRegion} (${item.createdAt})\n` +
          `   - Type: ${item.type} | Severity: ${item.severity}/10 | Onset: ${item.onset} | Frequency: ${item.frequency}\n` +
          `   - Duration: ${item.duration} | Radiation: ${item.radiationPath}\n` +
          `   - Triggers: ${item.triggers.length ? item.triggers.join(', ') : 'None noted'}\n` +
          (item.notes ? `   - Notes: ${item.notes}` : ''),
      )
      .join('\n\n');

    try {
      await navigator.clipboard.writeText(
        `MEDNEXUS Local Symptom Log (Not a diagnosis)\n\n${text}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  return (
    <div className="p-5 flex flex-col gap-5">
      {/* Safety Rule Reminder */}
      <div className="p-3 rounded-xl bg-[#131b2e] border border-[#f59e0b]/40 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#f59e0b] flex-shrink-0 mt-0.5" />
        <p className="text-[11px] text-[#cbd5e1] leading-relaxed">
          <strong className="text-[#f59e0b]">Observation Log Only:</strong> MEDNEXUS does not
          infer a diagnosis from pain location alone. Observations stay stored locally on your
          device so you can share accurate details with a clinician.
        </p>
      </div>

      {/* Intake Form */}
      {!draftPosition ? (
        <div className="p-5 rounded-xl bg-[#131b2e] border border-dashed border-[#2d3a52] text-center">
          <MapPin className="w-6 h-6 text-[#00d4aa] mx-auto mb-2" />
          <h3 className="text-sm font-semibold text-white mb-1">
            Select a Pain Region on the Body
          </h3>
          <p className="text-xs text-[#94a3b8] leading-relaxed">
            Click anywhere on the 3D body model to place a marker. You can record multiple pain
            locations and track their severity, triggers, and radiation.
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl bg-[#131b2e] border border-[#00d4aa]/40 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#00d4aa] uppercase tracking-wider">
              New Pain Observation
            </span>
            <button
              type="button"
              onClick={clearDraftPoint}
              className="text-[11px] text-[#94a3b8] hover:text-white"
            >
              Cancel pin
            </button>
          </div>

          {isUrgentPattern && (
            <div className="p-2.5 rounded-lg bg-[#ef4444]/15 border border-[#ef4444]/40 text-[11px] text-[#fecaca]">
              Severe chest, neck, or head pain can require urgent medical evaluation. If you are
              experiencing sudden severe symptoms, seek immediate emergency care.
            </div>
          )}

          {/* Region */}
          <div>
            <label htmlFor="pain-region" className="block text-[11px] text-[#94a3b8] mb-1">
              Body Region
            </label>
            <input
              id="pain-region"
              type="text"
              value={draftRegion}
              onChange={(e) => setDraftRegion(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white focus:outline-none focus:border-[#00d4aa]"
              required
            />
          </div>

          {/* Pain Type */}
          <div>
            <span className="block text-[11px] text-[#94a3b8] mb-1.5">Pain Quality</span>
            <div className="flex flex-wrap gap-1.5">
              {PAIN_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPainType(t.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    painType === t.id
                      ? 'bg-[#00d4aa] text-[#0a0e1a] border-[#00d4aa]'
                      : 'bg-[#0a0e1a] text-[#94a3b8] border-[#1e293b] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Severity */}
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[#94a3b8]">Severity (1–10)</span>
              <span className="font-semibold text-white">
                {severity}/10 ({severity >= 7 ? 'Severe' : severity >= 4 ? 'Moderate' : 'Mild'})
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={severity}
              onChange={(e) => setSeverity(Number(e.target.value))}
              className="w-full accent-[#00d4aa]"
            />
          </div>

          {/* Duration, Onset, Frequency */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="pain-duration" className="block text-[10px] text-[#94a3b8] mb-1">
                Duration
              </label>
              <input
                id="pain-duration"
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="e.g. 3 days"
                className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-[11px] text-white focus:outline-none focus:border-[#00d4aa]"
              />
            </div>

            <div>
              <label htmlFor="pain-onset" className="block text-[10px] text-[#94a3b8] mb-1">
                Onset
              </label>
              <select
                id="pain-onset"
                value={onset}
                onChange={(e) => setOnset(e.target.value as PainOnset)}
                className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-[11px] text-white focus:outline-none focus:border-[#00d4aa]"
              >
                <option value="gradual">Gradual</option>
                <option value="sudden">Sudden</option>
                <option value="intermittent">Intermittent</option>
                <option value="constant">Constant</option>
              </select>
            </div>

            <div>
              <label htmlFor="pain-freq" className="block text-[10px] text-[#94a3b8] mb-1">
                Frequency
              </label>
              <select
                id="pain-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as PainFrequency)}
                className="w-full px-2 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-[11px] text-white focus:outline-none focus:border-[#00d4aa]"
              >
                <option value="once">Once</option>
                <option value="occasional">Occasional</option>
                <option value="daily">Daily</option>
                <option value="constant">Constant</option>
              </select>
            </div>
          </div>

          {/* Triggers */}
          <div>
            <span className="block text-[11px] text-[#94a3b8] mb-1.5">Triggers</span>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_TRIGGERS.map((tag) => {
                const active = triggers.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTrigger(tag)}
                    className={`px-2 py-0.5 rounded-md text-[10px] border transition-colors ${
                      active
                        ? 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/50'
                        : 'bg-[#0a0e1a] text-[#94a3b8] border-[#1e293b] hover:text-white'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Radiation path */}
          <div>
            <label htmlFor="pain-radiation" className="block text-[11px] text-[#94a3b8] mb-1">
              Radiation Path (optional)
            </label>
            <input
              id="pain-radiation"
              type="text"
              value={radiationPath}
              onChange={(e) => setRadiationPath(e.target.value)}
              placeholder="e.g. Travels down left leg, or None"
              className="w-full px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="pain-notes" className="block text-[11px] text-[#94a3b8] mb-1">
              Additional Notes
            </label>
            <textarea
              id="pain-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What relieves it or makes it worse?"
              className="w-full px-3 py-1.5 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          <button
            type="submit"
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-xs hover:from-[#00e5bf] hover:to-[#00d4aa] transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Save Observation Locally</span>
          </button>
        </form>
      )}

      {/* Recorded Observations History */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
            Saved Observations ({entries.length})
          </h3>
          {entries.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1 text-[11px] text-[#00d4aa] hover:underline"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy Summary'}</span>
              </button>
              <button
                type="button"
                onClick={clearAllEntries}
                className="text-[11px] text-[#64748b] hover:text-[#ef4444]"
              >
                Clear All
              </button>
            </div>
          )}
        </div>

        {entries.length === 0 ? (
          <p className="text-xs text-[#64748b]">
            No pain observations recorded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {entries.map((entry) => {
              const selected = selectedEntryId === entry.id;
              const sevColor =
                entry.severity >= 7
                  ? 'text-[#ef4444] bg-[#ef4444]/15 border-[#ef4444]/30'
                  : entry.severity >= 4
                    ? 'text-[#f59e0b] bg-[#f59e0b]/15 border-[#f59e0b]/30'
                    : 'text-[#22c55e] bg-[#22c55e]/15 border-[#22c55e]/30';

              return (
                <div
                  key={entry.id}
                  onClick={() => selectEntry(entry.id)}
                  className={`p-3 rounded-xl border cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#1a2342] border-[#00d4aa]'
                      : 'bg-[#131b2e] border-[#1e293b] hover:border-[#2d3a52]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {entry.bodyRegion}
                      </div>
                      <div className="text-[10px] text-[#64748b]">
                        {entry.createdAt} • {entry.type} • {entry.onset}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${sevColor}`}
                      >
                        {entry.severity}/10
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeEntry(entry.id);
                        }}
                        className="p-1 text-[#64748b] hover:text-[#ef4444]"
                        aria-label={`Delete ${entry.bodyRegion} entry`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#94a3b8]">
                    Duration: {entry.duration} • Frequency: {entry.frequency}
                    {entry.radiationPath && entry.radiationPath !== 'None'
                      ? ` • Radiation: ${entry.radiationPath}`
                      : ''}
                  </div>
                  {entry.triggers.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {entry.triggers.map((tr) => (
                        <span
                          key={tr}
                          className="text-[9px] px-1.5 py-0.5 rounded bg-[#0a0e1a] text-[#cbd5e1]"
                        >
                          {tr}
                        </span>
                      ))}
                    </div>
                  )}
                  {entry.notes && (
                    <p className="text-[11px] text-[#cbd5e1] mt-1.5 italic">
                      &ldquo;{entry.notes}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
