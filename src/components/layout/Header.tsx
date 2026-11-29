'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Search, ShieldCheck, X } from 'lucide-react';
import {
  buildSelectedPartInfo,
  isPartActiveForSex,
  loadAnatomyCatalog,
} from '@/components/anatomy/anatomy-loader';
import { useAnatomyStore } from '@/store/anatomy-store';
import type { AnatomyCatalog, CatalogPart } from '@/types/anatomy';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/anatomy': 'Anatomy Studio',
  '/pain': 'Pain Intelligence',
  '/imaging': 'Medical Imaging Studio',
  '/research': 'Biomedical Research',
  '/ai': 'Medical AI',
  '/health': 'My Health',
  '/more': 'More & Licensing',
};

export default function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const audienceMode = useAnatomyStore((s) => s.audienceMode);
  const systemVisibility = useAnatomyStore((s) => s.systemVisibility);
  const setAudienceMode = useAnatomyStore((s) => s.setAudienceMode);
  const setActiveSystem = useAnatomyStore((s) => s.setActiveSystem);
  const toggleSystemVisibility = useAnatomyStore((s) => s.toggleSystemVisibility);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const requestFocusPart = useAnatomyStore((s) => s.requestFocusPart);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [catalog, setCatalog] = useState<AnatomyCatalog | null>(null);

  useEffect(() => {
    if (!searchOpen || catalog) return;
    loadAnatomyCatalog()
      .then((cat) => setCatalog(cat))
      .catch(() => null);
  }, [searchOpen, catalog]);

  const title = PAGE_TITLES[pathname] ?? 'MEDNEXUS';

  const matches = useMemo(() => {
    if (!catalog) return [];
    const activeParts = catalog.parts.filter((item) =>
      isPartActiveForSex(item, sexConfig),
    );
    const q = query.trim().toLowerCase();
    if (!q) return activeParts.slice(0, 8);
    return activeParts
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          item.system.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [query, catalog, sexConfig]);

  const handleSelectResult = (part: CatalogPart) => {
    if (!catalog) return;
    setActiveSystem(part.system);
    if (!systemVisibility[part.system]) {
      toggleSystemVisibility(part.system);
    }
    selectPart(buildSelectedPartInfo(part, catalog, sexConfig));
    requestFocusPart(part.id);
    setSearchOpen(false);
    setQuery('');
    if (pathname !== '/anatomy') {
      router.push(`/anatomy?part=${encodeURIComponent(part.id)}`);
    }
  };

  return (
    <header className="flex items-center justify-between h-16 px-4 md:px-6 border-b border-[#1e293b] bg-[#0f1629]/80 backdrop-blur-sm flex-shrink-0 relative z-30">
      <div className="flex items-center gap-3">
        <h2 className="text-base md:text-lg font-semibold text-white">{title}</h2>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSearchOpen(!searchOpen);
            setSafetyOpen(false);
          }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#131b2e] border border-[#1e293b] hover:border-[#2d3a52] text-xs text-[#94a3b8] hover:text-white transition-colors"
          aria-label="Search anatomy"
        >
          <Search className="w-3.5 h-3.5 text-[#00d4aa]" />
          <span className="hidden sm:inline">Search anatomical structures...</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setAudienceMode(audienceMode === 'public' ? 'professional' : 'public')
          }
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/50 text-xs text-[#cbd5e1] transition-colors"
          title="Switch between everyday and clinical explanations"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#00d4aa]" />
          <span>{audienceMode === 'public' ? 'Public View' : 'Clinical View'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSafetyOpen(!safetyOpen);
            setSearchOpen(false);
          }}
          className="p-2 rounded-lg text-[#00d4aa] hover:bg-[#1a2342] transition-colors"
          aria-label="Platform safety information"
          title="Educational safety notice"
        >
          <ShieldCheck className="w-[18px] h-[18px]" />
        </button>
      </div>

      {/* Search Popover */}
      {searchOpen && (
        <div className="absolute right-4 md:right-6 top-14 w-[320px] sm:w-[390px] rounded-xl bg-[#131b2e] border border-[#2d3a52] shadow-2xl p-3 z-50">
          <div className="flex items-center gap-2 pb-2 border-b border-[#1e293b]">
            <Search className="w-4 h-4 text-[#00d4aa]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bones, muscles, organs, vessels..."
              className="flex-1 bg-transparent text-xs text-white placeholder-[#64748b] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="text-[#64748b] hover:text-white"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 max-h-64 overflow-y-auto space-y-1">
            {!catalog ? (
              <p className="text-xs text-[#64748b] py-3 text-center">
                Loading anatomical catalog...
              </p>
            ) : matches.length === 0 ? (
              <p className="text-xs text-[#64748b] py-3 text-center">
                No anatomical structures found.
              </p>
            ) : (
              matches.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectResult(item)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#1a2342] transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">
                      {item.name}
                      {item.side ? ` (${item.side})` : ''}
                    </div>
                    <div className="text-[10px] text-[#64748b] truncate capitalize">
                      {item.group} • {item.system}
                    </div>
                  </div>
                  <span className="text-[10px] text-[#00d4aa] flex-shrink-0">Inspect →</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Safety Popover */}
      {safetyOpen && (
        <div className="absolute right-4 md:right-6 top-14 w-[300px] rounded-xl bg-[#131b2e] border border-[#2d3a52] shadow-2xl p-4 z-50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#00d4aa]">
              Safety &amp; Model Provenance
            </span>
            <button
              type="button"
              onClick={() => setSafetyOpen(false)}
              className="text-[#64748b] hover:text-white"
              aria-label="Close safety notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-[#94a3b8] leading-relaxed mb-2">
            Dual-sex (Male &amp; Female) 3D anatomy assets derive from BodyParts3D (DBCLS,
            CC BY-SA 4.0) and NIH HuBMAP Human Reference Atlas (CC BY 4.0). Educational visualization
            only; not clinically validated.
          </p>
          <p className="text-[11px] text-[#64748b] leading-relaxed">
            Never use this tool for medical diagnosis or treatment decisions. Consult a qualified
            healthcare professional for clinical care.
          </p>
        </div>
      )}
    </header>
  );
}
