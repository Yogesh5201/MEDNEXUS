'use client';

import { useAnatomyStore } from '@/store/anatomy-store';
import type { AnatomySexConfig, AnatomyVisualizationMode } from '@/types/anatomy';

const VISUALIZATION_MODES: { id: AnatomyVisualizationMode; label: string }[] = [
  { id: 'all', label: 'All Layers' },
  { id: 'external', label: 'External Body' },
  { id: 'skeleton', label: 'Skeletal' },
  { id: 'muscular', label: 'Muscular' },
  { id: 'nervous', label: 'Nervous' },
  { id: 'cardiovascular', label: 'Cardiovascular' },
  { id: 'respiratory', label: 'Respiratory' },
  { id: 'digestive', label: 'Digestive' },
  { id: 'urinary', label: 'Urinary' },
  { id: 'endocrine', label: 'Endocrine' },
  { id: 'lymphatic', label: 'Lymphatic' },
  { id: 'reproductive', label: 'Reproductive' },
];

const SEX_OPTIONS: { id: AnatomySexConfig; label: string }[] = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
];

export default function ModeSwitcher() {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const setSexConfig = useAnatomyStore((s) => s.setSexConfig);
  const visualizationMode = useAnatomyStore((s) => s.visualizationMode);
  const setVisualizationMode = useAnatomyStore((s) => s.setVisualizationMode);

  return (
    <div className="flex flex-wrap items-center gap-2 py-0.5">
      {/* Dual-Sex Anatomical Model Switcher */}
      <div
        role="group"
        aria-label="Anatomical sex configuration"
        className="inline-flex items-center p-0.5 rounded-lg bg-[#0a0e1a] border border-[#2d3a52] flex-shrink-0"
      >
        {SEX_OPTIONS.map((opt) => {
          const active = sexConfig === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSexConfig(opt.id)}
              aria-pressed={active}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-[#00d4aa] text-[#0a0e1a] shadow-sm'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Unified System Focus / Layer Modes */}
      <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
        {VISUALIZATION_MODES.map((m) => {
          const active = visualizationMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setVisualizationMode(m.id)}
              aria-pressed={active}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap border transition-colors ${
                active
                  ? 'bg-[#00d4aa] text-[#0a0e1a] border-[#00d4aa]'
                  : 'bg-[#131b2e]/90 text-[#cbd5e1] border-[#1e293b] hover:text-white hover:border-[#2d3a52]'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
