'use client';

import { RotateCcw, Tag, XCircle, Layers } from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';
import type { ViewMode } from '@/types/anatomy';

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
];

export default function AnatomyControls() {
  const viewMode = useAnatomyStore((s) => s.viewMode);
  const showLabels = useAnatomyStore((s) => s.showLabels);
  const opacity = useAnatomyStore((s) => s.opacity);
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const isolatedPartIds = useAnatomyStore((s) => s.isolatedPartIds);
  const hiddenPartIds = useAnatomyStore((s) => s.hiddenPartIds);
  const setViewMode = useAnatomyStore((s) => s.setViewMode);
  const setShowLabels = useAnatomyStore((s) => s.setShowLabels);
  const setOpacity = useAnatomyStore((s) => s.setOpacity);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const restoreAllParts = useAnatomyStore((s) => s.restoreAllParts);
  const resetView = useAnatomyStore((s) => s.resetView);

  const hasHiddenOrIsolated =
    Boolean(isolatedPartIds) || hiddenPartIds.length > 0;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[94%] max-w-2xl flex justify-center">
      <div className="glass-card px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 shadow-xl">
        {/* Camera view presets */}
        <div className="flex items-center gap-1 bg-[#0a0e1a]/60 p-1 rounded-lg border border-[#1e293b]">
          {VIEW_MODES.map((mode) => {
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#00d4aa] text-[#0a0e1a]'
                    : 'text-[#94a3b8] hover:text-white hover:bg-[#1a2342]'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {/* Opacity control */}
        <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#0a0e1a]/60 border border-[#1e293b]">
          <Layers className="w-3.5 h-3.5 text-[#00d4aa]" />
          <label htmlFor="anatomy-opacity" className="text-[11px] text-[#94a3b8]">
            Opacity
          </label>
          <input
            id="anatomy-opacity"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(parseFloat(e.target.value))}
            className="w-16 accent-[#00d4aa] cursor-pointer"
          />
        </div>

        {/* Labels toggle */}
        <button
          type="button"
          onClick={() => setShowLabels(!showLabels)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            showLabels
              ? 'bg-[#00d4aa]/15 text-[#00d4aa] border-[#00d4aa]/40'
              : 'bg-[#0a0e1a]/60 text-[#94a3b8] border-[#1e293b] hover:text-white'
          }`}
          title="Toggle hover labels"
        >
          <Tag className="w-3.5 h-3.5" />
          <span>Labels</span>
        </button>

        {/* Clear selection */}
        {selectedPart && (
          <button
            type="button"
            onClick={() => selectPart(null)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#1a2342] text-white border border-[#2d3a52] hover:border-[#00d4aa]/50 transition-colors"
            title="Clear selected structure"
          >
            <XCircle className="w-3.5 h-3.5 text-[#00d4aa]" />
            <span>Clear</span>
          </button>
        )}

        {/* Restore hidden/isolated */}
        {hasHiddenOrIsolated && (
          <button
            type="button"
            onClick={restoreAllParts}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#00d4aa]/15 text-[#00d4aa] border border-[#00d4aa]/40 hover:bg-[#00d4aa]/25 transition-colors"
            title="Restore hidden or isolated structures"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore</span>
          </button>
        )}

        {/* Reset camera & mode */}
        <button
          type="button"
          onClick={resetView}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0a0e1a]/60 text-[#94a3b8] border border-[#1e293b] hover:text-white hover:border-[#2d3a52] transition-colors"
          title="Reset camera and default view"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
}
