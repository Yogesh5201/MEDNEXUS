'use client';

import { useEffect, useState } from 'react';
import {
  X,
  MapPin,
  Activity,
  GitBranch,
  Stethoscope,
  User,
  Microscope,
  Atom,
  Focus,
  EyeOff,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';
import { getSystemById } from '@/data/anatomy-systems';
import { getBiologicalHierarchy } from '@/data/anatomy-hierarchy';
import { buildSelectedPartInfo, loadAnatomyCatalog } from './anatomy-loader';
import type { AnatomyCatalog } from '@/types/anatomy';

type TabKey = 'overview' | 'hierarchy' | 'related';

export default function StructureInfoPanel() {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const audienceMode = useAnatomyStore((s) => s.audienceMode);
  const isolatedPartIds = useAnatomyStore((s) => s.isolatedPartIds);
  const hiddenPartIds = useAnatomyStore((s) => s.hiddenPartIds);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const requestFocusPart = useAnatomyStore((s) => s.requestFocusPart);
  const setAudienceMode = useAnatomyStore((s) => s.setAudienceMode);
  const isolateParts = useAnatomyStore((s) => s.isolateParts);
  const hidePart = useAnatomyStore((s) => s.hidePart);
  const restoreAllParts = useAnatomyStore((s) => s.restoreAllParts);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [catalog, setCatalog] = useState<AnatomyCatalog | null>(null);

  useEffect(() => {
    let active = true;
    loadAnatomyCatalog()
      .then((cat) => {
        if (active) setCatalog(cat);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  if (!selectedPart) {
    return (
      <div className="p-6 text-center text-sm text-[#64748b]">
        Click any structure on the 3D human body to inspect its anatomy.
      </div>
    );
  }

  const systemInfo = getSystemById(selectedPart.system);
  const bioHierarchy = getBiologicalHierarchy(
    `${selectedPart.system}.${selectedPart.name.toLowerCase()}`,
    selectedPart.system,
  );

  const isIsolated =
    Boolean(isolatedPartIds) &&
    isolatedPartIds?.includes(selectedPart.id);

  const relatedParts =
    catalog && selectedPart.relatedPartIds.length > 0
      ? selectedPart.relatedPartIds
          .map((id) => catalog.parts.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
      : [];

  return (
    <div className="p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <span
              className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: `${systemInfo?.color ?? '#00d4aa'}20`,
                borderColor: `${systemInfo?.color ?? '#00d4aa'}55`,
                color: systemInfo?.color ?? '#00d4aa',
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: systemInfo?.color ?? '#00d4aa' }}
              />
              {systemInfo?.name ?? selectedPart.system}
            </span>
            {selectedPart.sex && selectedPart.sex !== 'shared' && (
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#1a2342] text-[#cbd5e1] border border-[#2d3a52]">
                {selectedPart.sex === 'female' ? 'Female Anatomy' : 'Male Anatomy'}
              </span>
            )}
          </div>
          <h3 className="text-lg font-bold text-white leading-tight">
            {selectedPart.name}
          </h3>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            {selectedPart.group}
            {selectedPart.side ? ` • ${selectedPart.side} side` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => selectPart(null)}
          className="p-1.5 rounded-lg text-[#64748b] hover:text-white hover:bg-[#1a2342] transition-colors"
          aria-label="Clear selection"
          title="Close panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Interactive 3D Actions: Isolate / Hide / Restore */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() =>
            isolateParts(
              isIsolated
                ? null
                : [selectedPart.id, ...selectedPart.relatedPartIds],
            )
          }
          className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-medium border transition-colors ${
            isIsolated
              ? 'bg-[#00d4aa] text-[#0a0e1a] border-[#00d4aa]'
              : 'bg-[#131b2e] text-[#cbd5e1] border-[#1e293b] hover:border-[#00d4aa]/50 hover:text-white'
          }`}
          title="Isolate this structure in 3D"
        >
          <Focus className="w-3.5 h-3.5" />
          <span>{isIsolated ? 'Isolated' : 'Isolate'}</span>
        </button>

        <button
          type="button"
          onClick={() => hidePart(selectedPart.id)}
          className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-medium bg-[#131b2e] text-[#cbd5e1] border border-[#1e293b] hover:border-[#f59e0b]/50 hover:text-white transition-colors"
          title="Hide this structure to see underneath"
        >
          <EyeOff className="w-3.5 h-3.5" />
          <span>Hide</span>
        </button>

        <button
          type="button"
          onClick={restoreAllParts}
          disabled={!isolatedPartIds && hiddenPartIds.length === 0}
          className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-medium bg-[#131b2e] text-[#cbd5e1] border border-[#1e293b] hover:border-[#00d4aa]/50 hover:text-white disabled:opacity-40 transition-colors"
          title="Restore all hidden or isolated structures"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restore</span>
        </button>
      </div>

      {/* Audience toggle: Public vs Professional */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0a0e1a] border border-[#1e293b]">
        <button
          type="button"
          onClick={() => setAudienceMode('public')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
            audienceMode === 'public'
              ? 'bg-[#00d4aa] text-[#0a0e1a]'
              : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          <span>Everyday Guide</span>
        </button>
        <button
          type="button"
          onClick={() => setAudienceMode('professional')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
            audienceMode === 'professional'
              ? 'bg-[#00d4aa] text-[#0a0e1a]'
              : 'text-[#94a3b8] hover:text-white'
          }`}
        >
          <Stethoscope className="w-3.5 h-3.5" />
          <span>Clinical Detail</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#1e293b] text-xs font-medium">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'hierarchy', label: 'Hierarchy' },
            { id: 'related', label: 'Related' },
          ] as { id: TabKey; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 pb-2.5 border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-[#00d4aa] text-[#00d4aa]'
                : 'border-transparent text-[#64748b] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b]">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#00d4aa] mb-1.5">
              {audienceMode === 'public' ? 'Explanation' : 'Anatomical Summary'}
            </h4>
            <p className="text-xs text-[#e2e8f0] leading-relaxed">
              {selectedPart.description ||
                `${selectedPart.name} belongs to the ${selectedPart.group} region of the ${systemInfo?.name ?? selectedPart.system}.`}
            </p>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white mb-1">
              <MapPin className="w-3.5 h-3.5 text-[#00d4aa]" />
              <span>Region &amp; System</span>
            </div>
            <p className="text-xs text-[#94a3b8]">
              {selectedPart.group} — {systemInfo?.name ?? selectedPart.system}
              {selectedPart.side ? ` (${selectedPart.side})` : ''}
            </p>
          </div>

          {selectedPart.facts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Activity className="w-3.5 h-3.5 text-[#00d4aa]" />
                <span>Anatomical Characteristics</span>
              </div>
              <div className="space-y-1.5">
                {selectedPart.facts.map(([label, val]) => (
                  <div
                    key={`${label}-${val}`}
                    className="p-2.5 rounded-lg bg-[#131b2e] border border-[#1e293b]"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-[#00d4aa] font-semibold">
                      {label}
                    </div>
                    <div className="text-xs text-[#cbd5e1] mt-0.5 leading-relaxed">
                      {val}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MULTI-SCALE HIERARCHY */}
      {activeTab === 'hierarchy' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white mb-2">
              <GitBranch className="w-3.5 h-3.5 text-[#00d4aa]" />
              <span>Anatomical Hierarchy</span>
            </div>
            <div className="text-[11px] text-[#94a3b8] space-y-1">
              <div>1. Human Body</div>
              <div className="pl-2.5">2. ↳ {systemInfo?.name}</div>
              <div className="pl-5">3. ↳ {selectedPart.group}</div>
              <div className="pl-7 text-[#00d4aa] font-medium">
                4. ↳ {selectedPart.name}
                {selectedPart.side ? ` (${selectedPart.side})` : ''}
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-[#1e293b] text-[10px] text-[#64748b]">
              Source Mesh ID: <code>{selectedPart.id}</code> (BodyParts3D / FMA)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Microscope className="w-3.5 h-3.5 text-[#00d4aa]" />
              <span>System Tissue &amp; Cellular Layer</span>
            </div>

            {bioHierarchy.tissues.map((tissue) => (
              <div key={tissue.name} className="text-xs border-l-2 border-[#00d4aa]/40 pl-2.5">
                <div className="font-medium text-white">{tissue.name}</div>
                <div className="text-[10px] text-[#00d4aa] mb-0.5">{tissue.category}</div>
                <p className="text-[11px] text-[#94a3b8] leading-relaxed">
                  {audienceMode === 'public' ? tissue.simpleExplanation : tissue.histologyNotes}
                </p>
              </div>
            ))}

            <div className="pt-2 border-t border-[#1e293b] space-y-1.5">
              <div className="text-[11px] font-semibold text-[#cbd5e1]">Key Cell Types</div>
              {bioHierarchy.cells.map((cell) => (
                <div key={cell.name} className="text-[11px] bg-[#0a0e1a]/50 p-2 rounded-lg">
                  <div className="font-medium text-white">{cell.name}</div>
                  <div className="text-[10px] text-[#00d4aa]">{cell.role}</div>
                  <p className="text-[#94a3b8] mt-0.5 leading-relaxed">
                    {cell.simpleExplanation}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#1e293b] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1]">
                <Atom className="w-3.5 h-3.5 text-[#00d4aa]" />
                <span>Molecular Components</span>
              </div>
              {bioHierarchy.molecules.map((mol) => (
                <div key={mol.name} className="text-[11px] bg-[#0a0e1a]/50 p-2 rounded-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-white">{mol.name}</span>
                    <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#1a2342] text-[#94a3b8]">
                      {mol.category}
                    </span>
                  </div>
                  <p className="text-[#94a3b8] mt-0.5 leading-relaxed">{mol.function}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RELATED STRUCTURES */}
      {activeTab === 'related' && (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-white">
            Paired / Same-Concept Structures
          </h4>
          {relatedParts.length === 0 ? (
            <p className="text-xs text-[#64748b]">
              No paired sub-meshes share this concept.
            </p>
          ) : (
            <div className="space-y-1.5">
              {relatedParts.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => {
                    if (catalog) {
                      selectPart(buildSelectedPartInfo(rel, catalog, sexConfig));
                      requestFocusPart(rel.id);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-left transition-colors"
                >
                  <div>
                    <div className="text-xs font-medium text-white">
                      {rel.name}
                      {rel.side ? ` (${rel.side})` : ''}
                    </div>
                    <div className="text-[10px] text-[#64748b]">{rel.id}</div>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#00d4aa]" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Educational Attribution & Honest Scope */}
      <div className="mt-auto pt-3 border-t border-[#1e293b] text-[10px] text-[#64748b] leading-relaxed">
        Adapted from BodyParts3D (CC BY-SA 4.0) &amp; NIH HuBMAP HRA (CC BY 4.0). Bulbourethral glands, vulva, mammary glands, thyroid/parathyroid, tonsils, lymphatic vessels &amp; peripheral nerves are omitted rather than fabricated.
      </div>
    </div>
  );
}
