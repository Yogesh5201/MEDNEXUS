import { OPEN_SOURCE_ANATOMY_ASSETS } from '@/data/anatomy-assets';
import { Shield, Database, CheckCircle2, AlertCircle } from 'lucide-react';

export default function MorePage() {
  return (
    <div className="p-6 md:p-8 pb-20 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">
          Platform Architecture, Safety &amp; Open-Source Licenses
        </h1>
        <p className="text-sm text-[#94a3b8]">
          MEDNEXUS is engineered for zero-cost local execution using verified open-source tools and
          legally audited biomedical datasets.
        </p>
      </div>

      {/* Safety & Prototype Status */}
      <section className="p-5 rounded-xl bg-[#131b2e] border border-[#1e293b] mb-8">
        <div className="flex items-center gap-2 mb-2">
          <Shield className="w-4 h-4 text-[#00d4aa]" />
          <h2 className="text-sm font-semibold text-white">Medical &amp; Prototype Disclaimer</h2>
        </div>
        <p className="text-xs text-[#94a3b8] leading-relaxed">
          MEDNEXUS is an educational and research platform. It does not provide medical diagnoses,
          treatment recommendations, or clinical advice. Anatomy Studio renders 1,065 selectable meshes
          across 11 systems in dual Male (967 parts) and Female (1,011 parts) configurations derived from
          BodyParts3D (CC BY-SA 4.0) and NIH HuBMAP Human Reference Atlas (CC BY 4.0), omitting bulbourethral
          glands, vulva, mammary glands, thyroid/parathyroid glands, tonsils, lymphatic vessels, and peripheral
          nerves rather than fabricating anatomy.
        </p>
      </section>

      {/* Open-Source Asset & Dataset License Audit */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <Database className="w-4 h-4 text-[#00d4aa]" />
          <h2 className="text-base font-semibold text-white">
            Zero-Cost Asset &amp; Dataset License Audit
          </h2>
        </div>

        <div className="space-y-3">
          {OPEN_SOURCE_ANATOMY_ASSETS.map((asset) => (
            <div
              key={asset.id}
              className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold text-white">{asset.name}</h3>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#1a2342] border border-[#2d3a52] text-[#00d4aa]">
                  {asset.license}
                </span>
              </div>
              <p className="text-xs text-[#94a3b8] mb-2.5 leading-relaxed">
                {asset.completenessNotes}
              </p>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#cbd5e1] mb-2">
                <span className="inline-flex items-center gap-1">
                  {asset.commercialUseAllowed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22c55e]" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-[#f59e0b]" />
                  )}
                  Commercial use: {asset.commercialUseAllowed ? 'Allowed (with terms)' : 'Restricted (Non-Commercial)'}
                </span>
                <span>
                  ShareAlike: {asset.shareAlikeRequired ? 'Required' : 'Not required'}
                </span>
                <span>Format: {asset.assetFormat}</span>
              </div>
              <p className="text-[11px] text-[#64748b]">
                Attribution: {asset.attributionRequired}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
