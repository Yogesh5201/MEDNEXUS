'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Layers, X, Zap } from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';
import {
  buildSelectedPartInfo,
  isPartActiveForSex,
  loadAnatomyCatalog,
} from '@/components/anatomy/anatomy-loader';
import SystemSelector from '@/components/anatomy/SystemSelector';
import AnatomyScene from '@/components/anatomy/AnatomyScene';
import StructureInfoPanel from '@/components/anatomy/StructureInfoPanel';
import AnatomyControls from '@/components/anatomy/AnatomyControls';
import ModeSwitcher from '@/components/anatomy/ModeSwitcher';

function PartQuerySync() {
  const searchParams = useSearchParams();
  const sexConfig = useAnatomyStore((s) => s.sexConfig);
  const setSexConfig = useAnatomyStore((s) => s.setSexConfig);
  const setActiveSystem = useAnatomyStore((s) => s.setActiveSystem);
  const selectPart = useAnatomyStore((s) => s.selectPart);
  const requestFocusPart = useAnatomyStore((s) => s.requestFocusPart);
  const toggleSystemVisibility = useAnatomyStore((s) => s.toggleSystemVisibility);
  const systemVisibility = useAnatomyStore((s) => s.systemVisibility);

  useEffect(() => {
    const partId = searchParams.get('part');
    if (!partId) return;
    loadAnatomyCatalog()
      .then((cat) => {
        const part = cat.parts.find((p) => p.id === partId);
        if (!part) return;
        const targetSex =
          part.sex === 'female' || part.sex === 'male' ? part.sex : sexConfig;
        if (targetSex !== sexConfig) {
          setSexConfig(targetSex);
        }
        setActiveSystem(part.system);
        if (!systemVisibility[part.system]) {
          toggleSystemVisibility(part.system);
        }
        if (isPartActiveForSex(part, targetSex)) {
          selectPart(buildSelectedPartInfo(part, cat, targetSex));
          requestFocusPart(part.id);
        }
      })
      .catch(() => null);
  }, [
    searchParams,
    sexConfig,
    setSexConfig,
    setActiveSystem,
    selectPart,
    requestFocusPart,
    systemVisibility,
    toggleSystemVisibility,
  ]);

  return null;
}

export default function AnatomyPage() {
  const selectedPart = useAnatomyStore((s) => s.selectedPart);
  const [mobileSystemsOpen, setMobileSystemsOpen] = useState(false);

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden relative">
      <Suspense fallback={null}>
        <PartQuerySync />
      </Suspense>

      {/* Desktop Left sidebar — System selector & 934-part browser */}
      <aside className="w-72 border-r border-[#1e293b] bg-[#0f1629] overflow-y-auto flex-shrink-0 hidden lg:block">
        <SystemSelector />
      </aside>

      {/* Mobile / Tablet Systems Drawer */}
      {mobileSystemsOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileSystemsOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-[#0f1629] border-r border-[#1e293b] overflow-y-auto z-50">
            <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-[#1e293b]">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#00d4aa]">
                Anatomical Layers
              </span>
              <button
                type="button"
                onClick={() => setMobileSystemsOpen(false)}
                className="p-1.5 rounded-lg text-[#94a3b8] hover:text-white hover:bg-[#1a2342]"
                aria-label="Close systems drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <SystemSelector onStructurePicked={() => setMobileSystemsOpen(false)} />
          </aside>
        </div>
      )}

      {/* Center — 3D Viewport */}
      <div className="flex-1 flex flex-col relative bg-[#0a0e1a] min-w-0">
        {/* Clean top bar with Mode Switcher + Educational Notice + Locate Pain */}
        <div className="z-10 px-3 py-2 border-b border-[#1e293b]/70 bg-[#0f1629]/75 backdrop-blur-sm flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileSystemsOpen(true)}
                className="lg:hidden flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131b2e] border border-[#2d3a52] text-xs font-medium text-white hover:border-[#00d4aa]"
              >
                <Layers className="w-3.5 h-3.5 text-[#00d4aa]" />
                <span>Systems</span>
              </button>

              <span className="text-[10px] text-[#94a3b8] uppercase tracking-wider font-medium">
                BodyParts3D (CC BY-SA 4.0) • NIH HuBMAP (CC BY 4.0) • Educational Only
              </span>
            </div>

            <Link
              href="/pain"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#131b2e] border border-[#2d3a52] text-xs font-medium text-white hover:border-[#00d4aa] transition-colors flex-shrink-0"
            >
              <Zap className="w-3.5 h-3.5 text-[#00d4aa]" />
              <span>Locate Pain</span>
            </Link>
          </div>

          <ModeSwitcher />
        </div>

        {/* 3D Canvas Container */}
        <div className="flex-1 relative min-h-0">
          <AnatomyScene />
          <AnatomyControls />
        </div>
      </div>

      {/* Desktop Right panel — Structure info */}
      {selectedPart && (
        <aside className="hidden md:block w-80 border-l border-[#1e293b] bg-[#0f1629] overflow-y-auto flex-shrink-0">
          <StructureInfoPanel />
        </aside>
      )}

      {/* Mobile Bottom Sheet — Structure info */}
      {selectedPart && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-30 max-h-[55vh] bg-[#0f1629] border-t border-[#2d3a52] rounded-t-2xl overflow-y-auto shadow-2xl">
          <StructureInfoPanel />
        </div>
      )}
    </div>
  );
}
