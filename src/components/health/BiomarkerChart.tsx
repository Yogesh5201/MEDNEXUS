'use client';

interface BiomarkerPoint {
  id: string;
  date: string;
  value: number;
  unit: string;
  origin: 'verified_clinical' | 'self_reported' | 'ai_note';
  referenceRange?: string | null;
}

export default function BiomarkerChart({
  title,
  points,
}: {
  title: string;
  points: BiomarkerPoint[];
}) {
  if (points.length === 0) return null;

  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const padding = Math.max((maxVal - minVal) * 0.25, 1);
  const yMin = minVal - padding;
  const yMax = maxVal + padding;

  const width = 420;
  const height = 160;
  const padX = 40;
  const padY = 22;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = sorted.map((pt, idx) => {
    const x =
      sorted.length === 1
        ? padX + plotW / 2
        : padX + (idx / (sorted.length - 1)) * plotW;
    const y =
      padY + plotH - ((pt.value - yMin) / Math.max(yMax - yMin, 0.001)) * plotH;
    return { ...pt, x, y };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const latest = sorted[sorted.length - 1];

  return (
    <div className="p-4 rounded-xl bg-[#131b2e] border border-[#1e293b]">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h4 className="text-sm font-semibold text-white">{title}</h4>
          {latest.referenceRange && (
            <p className="text-[11px] text-[#64748b]">
              Reference: {latest.referenceRange}
            </p>
          )}
        </div>
        <div className="text-right">
          <div className="text-lg font-bold text-[#00d4aa]">
            {latest.value} {latest.unit}
          </div>
          <div className="text-[10px] text-[#64748b]">Latest ({latest.date})</div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-40 overflow-visible"
        role="img"
        aria-label={`${title} biomarker trend`}
      >
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padY + plotH * frac;
          const labelVal = (yMax - (yMax - yMin) * frac).toFixed(1);
          return (
            <g key={frac}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 6}
                y={y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="9"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        {/* Trend line */}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#00d4aa"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {/* Data points */}
        {coords.map((pt) => {
          const dotColor =
            pt.origin === 'verified_clinical' ? '#00d4aa' : '#3b82f6';
          return (
            <g key={pt.id}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="5"
                fill="#0a0e1a"
                stroke={dotColor}
                strokeWidth="2.5"
              />
              <text
                x={pt.x}
                y={pt.y - 10}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="9.5"
                fontWeight="600"
              >
                {pt.value}
              </text>
              <text
                x={pt.x}
                y={height - 4}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="8.5"
              >
                {pt.date}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex items-center gap-4 mt-2 text-[10px] text-[#94a3b8]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#00d4aa]" /> Verified Clinical
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#3b82f6]" /> Self-Reported
        </span>
      </div>
    </div>
  );
}
