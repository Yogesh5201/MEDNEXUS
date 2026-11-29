'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Search,
  ExternalLink,
  Sparkles,
  Activity,
  FlaskConical,
  Database,
} from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';

type SourceFilter = 'all' | 'pubmed' | 'clinicaltrials' | 'uniprot';

interface ResearchResultItem {
  id: string;
  source: 'pubmed' | 'clinicaltrials' | 'uniprot';
  title: string;
  subtitle: string;
  summary: string;
  url: string;
  published_or_status: string;
  anatomy_part_id: string | null;
  anatomy_label: string | null;
  live: boolean;
}

interface ResearchSearchResponse {
  query: string;
  source_filter: string;
  live_sources_used: string[];
  fallback_used: boolean;
  results: ResearchResultItem[];
}

interface ResearchSynthesisResponse {
  summary: string;
  model_used: string;
  disclaimer: string;
}

const TOPIC_PILLS = [
  { label: 'Heart & Ventricular Anatomy', query: 'heart ventricular' },
  { label: 'Uterus & Pelvic Anatomy', query: 'uterus pelvic' },
  { label: 'Spinal Cord Neurology', query: 'spinal cord' },
  { label: 'Hepatic & Biliary Tract', query: 'liver hepatic' },
  { label: 'Renal Angiotensin System', query: 'kidney angiotensin' },
];

const SOURCE_BADGE: Record<
  ResearchResultItem['source'],
  { label: string; cls: string }
> = {
  pubmed: {
    label: 'PubMed',
    cls: 'bg-[#3b82f6]/15 text-[#60a5fa] border-[#3b82f6]/35',
  },
  clinicaltrials: {
    label: 'ClinicalTrials.gov',
    cls: 'bg-[#f59e0b]/15 text-[#fbbf24] border-[#f59e0b]/35',
  },
  uniprot: {
    label: 'UniProt Protein',
    cls: 'bg-[#a855f7]/15 text-[#c084fc] border-[#a855f7]/35',
  },
};

export default function ResearchPage() {
  const audienceMode = useAnatomyStore((s) => s.audienceMode);
  const [query, setQuery] = useState('heart ventricular');
  const [source, setSource] = useState<SourceFilter>('all');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ResearchSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [synthesizing, setSynthesizing] = useState(false);
  const [synthesis, setSynthesis] = useState<ResearchSynthesisResponse | null>(null);

  const runSearch = async (q: string, src: SourceFilter) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    setError(null);
    setSynthesis(null);
    try {
      const resp = await fetch(
        `/api/research?q=${encodeURIComponent(trimmed)}&source=${encodeURIComponent(src)}&limit=4`,
      );
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.detail || 'Research query failed.');
      setData(json as ResearchSearchResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query research backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/research?q=heart%20ventricular&source=all&limit=4')
      .then((resp) => resp.json())
      .then((json) => {
        if (!active) return;
        if (json?.results) setData(json as ResearchSearchResponse);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const handleSynthesize = async () => {
    if (!data || data.results.length === 0) return;
    setSynthesizing(true);
    try {
      const resp = await fetch('/api/research', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          query: data.query,
          audience_mode: audienceMode,
          items: data.results.slice(0, 6),
        }),
      });
      const json = await resp.json();
      if (resp.ok) setSynthesis(json as ResearchSynthesisResponse);
    } catch {
      // ignore quietly
    } finally {
      setSynthesizing(false);
    }
  };

  return (
    <div className="p-6 md:p-8 pb-20 max-w-6xl mx-auto space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#00d4aa] mb-1">
          <FlaskConical className="w-3.5 h-3.5" />
          <span>Biomedical Research Intelligence</span>
        </div>
        <h1 className="text-2xl font-bold text-white">
          Open Literature, Clinical Trials &amp; Protein Explorer
        </h1>
        <p className="text-xs text-[#94a3b8] mt-1">
          Search zero-cost public biomedical databases (NCBI PubMed, ClinicalTrials.gov v2, UniProtKB Homo sapiens) linked directly to MEDNEXUS 3D anatomy.
        </p>
      </div>

      {/* Search Bar & Source Selector */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(query, source);
        }}
        className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search organs, genes, diseases, trials (e.g. uterus, angiotensin, myocardium)..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0a0e1a] border border-[#1e293b] text-xs text-white placeholder-[#64748b] focus:outline-none focus:border-[#00d4aa]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-[#00d4aa] text-[#0a0e1a] text-xs font-semibold hover:bg-[#00e5bf] disabled:opacity-50 transition-colors"
          >
            {loading ? 'Searching...' : 'Search Databases'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Sources'],
                ['pubmed', 'PubMed'],
                ['clinicaltrials', 'ClinicalTrials.gov'],
                ['uniprot', 'UniProtKB'],
              ] as [SourceFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSource(id);
                  runSearch(query, id);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                  source === id
                    ? 'bg-[#00d4aa]/15 text-[#00d4aa] border-[#00d4aa]/45'
                    : 'bg-[#0a0e1a] text-[#94a3b8] border-[#1e293b] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TOPIC_PILLS.map((pill) => (
              <button
                key={pill.query}
                type="button"
                onClick={() => {
                  setQuery(pill.query);
                  runSearch(pill.query, source);
                }}
                className="px-2 py-1 rounded-md bg-[#1a2342]/70 hover:bg-[#1a2342] text-[10px] text-[#cbd5e1] border border-[#2d3a52]/60 transition-colors"
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-[#ef4444]/10 border border-[#ef4444]/30 text-xs text-[#fca5a5]">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
              <Database className="w-3.5 h-3.5 text-[#00d4aa]" />
              <span>
                {data.results.length} results for <strong className="text-white">&ldquo;{data.query}&rdquo;</strong>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] border bg-[#131b2e] border-[#2d3a52] text-[#00d4aa]">
                {data.live_sources_used.length > 0
                  ? `Live API (${data.live_sources_used.join(', ')})`
                  : 'Offline Curated Reference Fallback'}
              </span>
            </div>

            {data.results.length > 0 && (
              <button
                type="button"
                onClick={handleSynthesize}
                disabled={synthesizing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] hover:border-[#00d4aa] text-xs font-medium text-white transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#00d4aa]" />
                <span>
                  {synthesizing
                    ? 'Synthesizing...'
                    : `AI Literature Brief (${audienceMode === 'public' ? 'Everyday' : 'Clinical'})`}
                </span>
              </button>
            )}
          </div>

          {synthesis && (
            <div className="p-4 rounded-xl bg-[#00d4aa]/10 border border-[#00d4aa]/35 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#00d4aa]">
                <span>Educational Evidence Brief • {synthesis.model_used}</span>
              </div>
              <p className="text-xs text-[#e2e8f0] leading-relaxed whitespace-pre-wrap">
                {synthesis.summary}
              </p>
              <p className="text-[10px] text-[#94a3b8]">{synthesis.disclaimer}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.results.map((item) => {
              const badge = SOURCE_BADGE[item.source];
              return (
                <div
                  key={`${item.source}-${item.id}`}
                  className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b] flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}>
                      {badge.label} • {item.id}
                    </span>
                    {item.published_or_status && (
                      <span className="text-[10px] text-[#64748b] truncate">
                        {item.published_or_status}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[11px] text-[#00d4aa] mt-0.5">{item.subtitle}</p>
                  </div>

                  <p className="text-xs text-[#94a3b8] leading-relaxed flex-1">
                    {item.summary}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1e293b]/70">
                    {item.anatomy_part_id ? (
                      <Link
                        href={`/anatomy?part=${encodeURIComponent(item.anatomy_part_id)}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00d4aa] hover:underline"
                      >
                        <Activity className="w-3 h-3" />
                        <span>Inspect {item.anatomy_label} in 3D</span>
                      </Link>
                    ) : (
                      <span className="text-[10px] text-[#64748b] inline-flex items-center gap-1">
                        <BookOpen className="w-3 h-3" /> Educational citation
                      </span>
                    )}

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#cbd5e1] hover:text-white"
                    >
                      <span>Open Record</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
