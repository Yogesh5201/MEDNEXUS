'use client';

import { useAnatomyStore } from '@/store/anatomy-store';
import type { AnatomyVisualizationMode } from '@/types/anatomy';

const VISUALIZATION_MODES: { id: AnatomyVisualizationMode; label: string }[] = [
  { id: 'external', label: 'External Body' },
  { id: 'skeleton', label: 'Skeleton' },
  { id: 'muscular', label: 'Muscular' },
  { id: 'organs', label: 'Organs' },
  { id: 'nervous', label: 'Nervous' },
  { id: 'cardiovascular', label: 'Cardiovascular' },
  { id: 'respiratory', label: 'Respiratory' },
  { id: 'digestive', label: 'Digestive' },
  { id: 'all', label: 'All Layers' },
];

export default function ModeSwitcher() {
  const visualizationMode = useAnatomyStore((s) => s.visualizationMode);
  const setVisualizationMode = useAnatomyStore((s) => s.setVisualizationMode);

  return (
    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
      {VISUALIZATION_MODES.map((m) => {
        const active = visualizationMode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            onClick={() => setVisualizationMode(m.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap border transition-colors ${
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
  );
}
