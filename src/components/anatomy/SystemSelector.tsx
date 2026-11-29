'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  ChevronDown,
  ChevronRight,
  Search,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { ANATOMY_SYSTEMS } from '@/data/anatomy-systems';
import {
  buildSelectedPartInfo,
  isPartActiveForSex,
  loadAnatomyCatalog,
} from './anatomy-loader';
import { useAnatomyStore } from '@/store/anatomy-store';
import type { AnatomyCatalog, CatalogPart } from '@/types/anatomy';

export default function SystemSelector({
  onStructurePicked,
}: {
  onStructurePicked?: () => void;
}) {
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const activeSystem = useAnatomyStore((s) => s.activeSystem);
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const systemVisibility = useAnatomyStore((s) => s.systemVisibility);
  const isolatedPartIds = useAnatomyStore((s) => s.isolatedPartIds);
  const hiddenPartIds = useAnatomyStore((s) => s.hiddenPartIds);
  const setActiveSystem = useAnatomyStore((s) => s.setActiveSystem);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const requestFocusPart = useAnatomyStore((s) => s.requestFocusPart);
  const toggleSystemVisibility = useAnatomyStore((s) => s.toggleSystemVisibility);
  const setVisualizationMode = useAnatomyStore((s) => s.setVisualizationMode);
  const restoreAllParts = useAnatomyStore((s) => s.restoreAllParts);

  const [catalog, setCatalog] = useState<AnatomyCatalog | null>(null);
  const [query, setQuery] = useState('');
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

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

  const sexFilteredParts = useMemo(() => {
    if (!catalog) return [];
    return catalog.parts.filter((p) => isPartActiveForSex(p, sexConfig));
  }, [catalog, sexConfig]);

  const partCountBySystem = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of sexFilteredParts) {
      counts[p.system] = (counts[p.system] ?? 0) + 1;
    }
    return counts;
  }, [sexFilteredParts]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return sexFilteredParts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.group.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          p.englishRaw.toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [query, sexFilteredParts]);

  const groupsForActiveSystem = useMemo(() => {
    if (!activeSystem) return [];
    const groups = new Map<string, CatalogPart[]>();
    for (const part of sexFilteredParts) {
      if (part.system !== activeSystem) continue;
      const list = groups.get(part.group) ?? [];
      list.push(part);
      groups.set(part.group, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [sexFilteredParts, activeSystem]);

  const pickPart = (part: CatalogPart) => {
    if (!catalog) return;
    if (part.system !== activeSystem) {
      setActiveSystem(part.system);
    } else if (!systemVisibility[part.system]) {
      toggleSystemVisibility(part.system);
    }
    selectPart(buildSelectedPartInfo(part, catalog, sexConfig));
    requestFocusPart(part.id);
    onStructurePicked?.();
  };

  const hasHiddenOrIsolated =
    Boolean(isolatedPartIds) || hiddenPartIds.length > 0;

  return (
    <div className="p-4 flex flex-col gap-3">
      {/* Header + Show All */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#00d4aa]" />
          <h3 className="text-sm font-semibold text-white">Body Systems</h3>
        </div>
        <button
          type="button"
          onClick={() => setVisualizationMode('all')}
          className="text-xs px-2.5 py-1 rounded-md font-medium text-[#94a3b8] hover:text-white bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 transition-colors"
        >
          Show All
        </button>
      </div>

      {/* Restore Hidden / Isolated banner */}
      {hasHiddenOrIsolated && (
        <button
          type="button"
          onClick={restoreAllParts}
          className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#00d4aa]/15 border border-[#00d4aa]/40 text-xs text-[#00d4aa] font-medium hover:bg-[#00d4aa]/25 transition-colors"
        >
          <span>
            {isolatedPartIds
              ? 'Isolated view active'
              : `${hiddenPartIds.length} structure${hiddenPartIds.length === 1 ? '' : 's'} hidden`}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold">
            <RotateCcw className="w-3 h-3" /> Restore All
          </span>
        </button>
      )}

      {/* Search across active sex anatomical structures */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${sexFilteredParts.length > 0 ? sexFilteredParts.length : 'anatomical'} parts (${sexConfig})...`}
          className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
        />
      </div>

      {/* Search results mode */}
      {query.trim().length > 0 ? (
        <div className="space-y-1">
          <p className="text-[11px] text-[#64748b] px-1">
            {searchResults.length} matching structure{searchResults.length === 1 ? '' : 's'}
          </p>
          {searchResults.length === 0 ? (
            <p className="text-xs text-[#64748b] p-3 rounded-lg bg-[#131b2e] border border-[#1e293b]">
              No structures match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            searchResults.map((part) => {
              const isSelected = selectedPart?.id === part.id;
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => pickPart(part)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-colors ${
                    isSelected
                      ? 'bg-[#00d4aa]/15 border-[#00d4aa]/40 text-white'
                      : 'bg-[#131b2e] border-[#1e293b] text-[#94a3b8] hover:text-white hover:border-[#2d3a52]'
                  }`}
                >
                  <div className="font-medium text-white flex items-center justify-between gap-2">
                    <span className="truncate">{part.name}</span>
                    {part.side && (
                      <span className="text-[10px] text-[#00d4aa] flex-shrink-0">
                        {part.side}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#64748b] truncate">
                    {part.group} • {part.system}
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : (
        /* 11 Body Systems Accordion */
        <div className="space-y-1.5">
          {ANATOMY_SYSTEMS.map((sys) => {
            const isActive = activeSystem === sys.id;
            const isVisible = systemVisibility[sys.id];
            const meshCount = partCountBySystem[sys.id] ?? 0;

            return (
              <div
                key={sys.id}
                className={`rounded-xl border transition-colors ${
                  isActive
                    ? 'bg-[#131b2e] border-[#00d4aa]/50'
                    : 'bg-[#131b2e]/50 border-[#1e293b] hover:border-[#2d3a52]'
                }`}
              >
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedGroup(null);
                      setActiveSystem(isActive ? null : sys.id);
                    }}
                    className="flex-1 flex items-center gap-2.5 text-left min-w-0"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: sys.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">
                        {sys.name}
                      </div>
                      <div className="text-[10px] text-[#64748b]">
                        {meshCount > 0 ? `${meshCount} 3D meshes` : `${sys.structureCount} catalogued`}
                      </div>
                    </div>
                    {isActive ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#00d4aa] flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#64748b] flex-shrink-0" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleSystemVisibility(sys.id)}
                    className="p-1 rounded-md text-[#64748b] hover:text-white hover:bg-[#1a2342] transition-colors"
                    aria-label={`${isVisible ? 'Hide' : 'Show'} ${sys.name}`}
                    title={`${isVisible ? 'Hide' : 'Show'} ${sys.name}`}
                  >
                    {isVisible ? (
                      <Eye className="w-3.5 h-3.5 text-[#00d4aa]" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-[#64748b]" />
                    )}
                  </button>
                </div>

                {isActive && groupsForActiveSystem.length > 0 && (
                  <div className="px-2 pb-2.5 pt-1 border-t border-[#1e293b]/80 space-y-1">
                    {groupsForActiveSystem.map(([groupName, groupParts]) => {
                      const groupOpen = expandedGroup === groupName;
                      return (
                        <div key={groupName} className="rounded-lg bg-[#0a0e1a]/50">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedGroup(groupOpen ? null : groupName)
                            }
                            className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] text-[#cbd5e1] hover:text-white"
                          >
                            <span className="truncate font-medium">{groupName}</span>
                            <span className="text-[10px] text-[#64748b] ml-2">
                              {groupParts.length}
                            </span>
                          </button>

                          {groupOpen && (
                            <div className="px-1.5 pb-1.5 space-y-0.5">
                              {groupParts.map((part) => {
                                const isSel = selectedPart?.id === part.id;
                                const isHid = hiddenPartIds.includes(part.id);
                                return (
                                  <button
                                    key={part.id}
                                    type="button"
                                    onClick={() => pickPart(part)}
                                    className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-2 transition-colors ${
                                      isSel
                                        ? 'bg-[#00d4aa]/20 text-[#00d4aa] font-medium'
                                        : isHid
                                          ? 'text-[#475569] line-through'
                                          : 'text-[#94a3b8] hover:text-white hover:bg-[#1a2342]'
                                    }`}
                                  >
                                    <span className="truncate">{part.name}</span>
                                    {part.side && (
                                      <span className="text-[9px] text-[#64748b] flex-shrink-0">
                                        {part.side}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
