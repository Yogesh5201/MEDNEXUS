'use client';

import Link from 'next/link';
import {
  Activity,
  Bot,
  Zap,
  Heart,
  AlertTriangle,
  ArrowRight,
  Clock,
  Brain,
  ScanLine,
  FlaskConical,
} from 'lucide-react';
import { useAnatomyStore } from '@/store/anatomy-store';

const FEATURES = [
  {
    title: 'Explore Human Body',
    description:
      'Dual-sex (Male & Female) 3D anatomy across all 11 systems with unified background context, camera presets, and search-to-focus.',
    icon: Activity,
    href: '/anatomy',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
  {
    title: 'Medical Imaging Studio',
    description:
      'Interactive 3D cross-sectional slice planes and local on-device DICOM (.dcm) header, window/level, and millimeter ruler inspection.',
    icon: ScanLine,
    href: '/imaging',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
  {
    title: 'Biomedical Research',
    description:
      'Zero-cost search across NCBI PubMed, ClinicalTrials.gov, and UniProtKB proteins linked directly to 3D structures and AI briefs.',
    icon: FlaskConical,
    href: '/research',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
  {
    title: 'Talk to Medical AI',
    description:
      'Conversational medical guidance designed for local-first operation with source citations and emergency warning detection.',
    icon: Bot,
    href: '/ai',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
  {
    title: 'Locate Pain',
    description:
      'Interactive Male/Female 3D body pain mapping with severity, duration, triggers, radiation path, and local history.',
    icon: Zap,
    href: '/pain',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
  {
    title: 'My Health Records',
    description:
      'Personal health timeline with conditions, medications, labs, biomarker trends, consent controls, and clinician portal.',
    icon: Heart,
    href: '/health',
    badge: 'Active',
    badgeColor: 'bg-[#00d4aa]/20 text-[#00d4aa] border-[#00d4aa]/30',
  },
];

export default function HomePage() {
  const recentActivity = useAnatomyStore((s) => s.recentActivity);

  return (
    <div className="p-6 md:p-8 pb-20 md:pb-10 max-w-6xl mx-auto">
      {/* Welcome Hero */}
      <section className="mb-8 fade-in">
        <div className="flex items-center gap-3 mb-2">
          <Brain className="w-8 h-8 text-[#00d4aa]" />
          <h1 className="text-3xl md:text-4xl font-bold text-white">
            Welcome to <span className="text-[#00d4aa]">MEDNEXUS</span>
          </h1>
        </div>
        <p className="text-lg text-[#94a3b8] mb-2">The Human Intelligence Platform</p>
        <p className="text-sm text-[#64748b] max-w-2xl mb-6 leading-relaxed">
          Understand your body in interactive 3D, prepare for healthcare visits, and explore
          verified biomedical knowledge — designed to run privately on your own machine.
        </p>
        <Link
          href="/anatomy"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#00d4aa] to-[#00b894] text-[#0a0e1a] font-semibold text-sm hover:from-[#00e5bf] hover:to-[#00d4aa] transition-all glow"
        >
          Open Anatomy Studio
          <ArrowRight className="w-4 h-4" />
        </Link>
      </section>

      {/* Core Modules Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
        {FEATURES.map((feature) => {
          const Icon = feature.icon;
          return (
            <Link
              key={feature.title}
              href={feature.href}
              className="group p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] hover:border-[#00d4aa]/40 hover:bg-[#1a2342] transition-all fade-in"
            >
              <div className="flex items-start justify-between mb-3">
                <div className="p-2.5 rounded-lg bg-[#1a2342] border border-[#2d3a52] group-hover:border-[#00d4aa]/40 transition-colors">
                  <Icon className="w-5 h-5 text-[#00d4aa]" />
                </div>
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded-full border font-medium ${feature.badgeColor}`}
                >
                  {feature.badge}
                </span>
              </div>
              <h3 className="text-white font-semibold mb-1 group-hover:text-[#00d4aa] transition-colors">
                {feature.title}
              </h3>
              <p className="text-sm text-[#94a3b8] leading-relaxed">{feature.description}</p>
            </Link>
          );
        })}
      </section>

      {/* Recent Activity */}
      <section className="mb-8 p-5 rounded-xl bg-[#131b2e] border border-[#1e293b]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#00d4aa]" />
            <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
          </div>
          <Link href="/anatomy" className="text-xs text-[#00d4aa] hover:underline">
            Explore Body →
          </Link>
        </div>

        {recentActivity.length === 0 ? (
          <p className="text-xs text-[#64748b] py-2">
            No structures inspected in this session yet. Open{' '}
            <Link href="/anatomy" className="text-[#00d4aa] hover:underline">
              Explore Body
            </Link>{' '}
            and select any organ, bone, or muscle to see your recent activity here.
          </p>
        ) : (
          <div className="divide-y divide-[#1e293b]">
            {recentActivity.slice(0, 5).map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="py-2.5 flex items-center justify-between hover:bg-[#1a2342]/40 px-2 -mx-2 rounded-lg transition-colors"
              >
                <div>
                  <div className="text-xs font-medium text-white">{item.label}</div>
                  <div className="text-[11px] text-[#64748b] capitalize">{item.detail}</div>
                </div>
                <span className="text-[11px] text-[#64748b]">{item.timestamp}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Safety Information */}
      <section className="p-4 rounded-xl bg-[#131b2e]/70 border border-[#1e293b] flex items-start gap-3 fade-in">
        <AlertTriangle className="w-5 h-5 text-[#f59e0b] flex-shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-medium text-[#f59e0b] mb-1">
            Safety & Educational Prototype Notice
          </h4>
          <p className="text-xs text-[#94a3b8] leading-relaxed">
            MEDNEXUS is an educational and research platform. It does not provide medical diagnoses,
            prescriptions, or clinical advice. If you experience severe symptoms or an emergency,
            seek immediate care from qualified medical professionals.
          </p>
        </div>
      </section>
    </div>
  );
}
