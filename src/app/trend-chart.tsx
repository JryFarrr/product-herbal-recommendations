export type TrendSeries = {
  productId: number;
  name: string;
  color: string;
  points: { date: string; value: number }[];
};

const CHART_W = 640;
const CHART_H = 200;
const PAD = { top: 12, right: 12, bottom: 28, left: 12 };

function formatTick(d: Date, spansMonths: boolean) {
  return spansMonths
    ? d.toLocaleDateString("id-ID", { month: "short", year: "numeric" })
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export function TrendChart({ series }: { series: TrendSeries[] }) {
  const withData = series.filter((s) => s.points.length > 0);

  if (withData.length === 0) {
    return (
      <div className="card p-6">
        <h2 className="font-display text-[18px] font-semibold text-ink">Grafik Tren</h2>
        <p className="text-ink-muted mt-2 text-[13px]">Belum ada riwayat snapshot untuk digrafikkan.</p>
      </div>
    );
  }

  const allPoints = withData.flatMap((s) => s.points.map((p) => ({ ...p, t: new Date(p.date).getTime() })));
  const minT = Math.min(...allPoints.map((p) => p.t));
  const maxT = Math.max(...allPoints.map((p) => p.t));
  const spansMonths = maxT - minT > 1000 * 60 * 60 * 24 * 45;
  const tRange = maxT - minT || 1;

  const maxV = Math.max(...allPoints.map((p) => p.value), 1);

  const innerW = CHART_W - PAD.left - PAD.right;
  const innerH = CHART_H - PAD.top - PAD.bottom;

  const x = (t: number) => PAD.left + ((t - minT) / tRange) * innerW;
  const y = (v: number) => PAD.top + innerH - (v / maxV) * innerH;

  // A single distinct date (the expected state right after the first ever
  // ingest run) collapses min/max to the same instant — dedupe so the tick
  // labels don't render on top of each other with opposite anchors.
  const ticks = minT === maxT ? [minT] : [minT, minT + tRange / 2, maxT];

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[18px] font-semibold text-ink">Grafik Tren</h2>
        <div className="flex flex-wrap gap-3">
          {withData.map((s) => (
            <span key={s.productId} className="text-ink-secondary inline-flex items-center gap-1.5 text-[12px]">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>
      <p className="text-ink-muted mt-1 text-[12px]">
        Sinyal engagement (views+likes+komentar) per tanggal pengambilan data — proxy tren; histori z-score belum
        disimpan.
      </p>

      <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="mt-4 w-full" role="img" aria-label="Grafik tren produk teratas">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={PAD.left}
            x2={CHART_W - PAD.right}
            y1={PAD.top + innerH * (1 - f)}
            y2={PAD.top + innerH * (1 - f)}
            stroke="var(--border)"
          />
        ))}

        {ticks.map((t, i) => (
          <text
            key={i}
            x={x(t)}
            y={CHART_H - 8}
            textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}
            className="fill-ink-muted"
            style={{ font: "11px var(--font-sans)" }}
          >
            {formatTick(new Date(t), spansMonths)}
          </text>
        ))}

        {withData.map((s) => {
          const sorted = [...s.points].sort((a, b) => a.date.localeCompare(b.date));
          const path = sorted.map((p) => `${x(new Date(p.date).getTime())},${y(p.value)}`).join(" ");
          return (
            <g key={s.productId}>
              <polyline points={path} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {sorted.map((p) => (
                <circle key={p.date} cx={x(new Date(p.date).getTime())} cy={y(p.value)} r="3" fill={s.color}>
                  <title>{`${s.name} — ${formatTick(new Date(p.date), true)}: ${p.value.toLocaleString("id-ID")}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
