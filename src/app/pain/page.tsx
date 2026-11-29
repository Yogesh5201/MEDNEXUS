'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Activity } from 'lucide-react';
import { usePainStore } from '@/store/pain-store';
import PainBodyScene from '@/components/pain/PainBodyScene';
import PainIntakePanel from '@/components/pain/PainIntakePanel';

export default function PainPage() {
  const hydrate = usePainStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-4rem)] overflow-hidden relative">
      {/* Left/Center — 3D Interactive Pain Body */}
      <div className="flex-1 relative h-full min-h-[340px] min-w-0 bg-[#0a0e1a]">
        <PainBodyScene />
        <Link
          href="/anatomy"
          className="absolute top-4 right-4 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131b2e]/90 border border-[#2d3a52] text-xs font-medium text-white hover:border-[#00d4aa] transition-colors"
        >
          <Activity className="w-3.5 h-3.5 text-[#00d4aa]" />
          <span>Explore Anatomy</span>
        </Link>
      </div>

      {/* Right — Symptom Intake & Local History */}
      <aside className="w-full lg:w-[380px] border-t lg:border-t-0 lg:border-l border-[#1e293b] bg-[#0f1629] overflow-y-auto flex-shrink-0 pb-16 md:pb-4">
        <PainIntakePanel />
      </aside>
    </div>
  );
}
