// A BCG-matrix-style demand-vs-competition quadrant chart — the same idea
// as the classic growth-share matrix, adapted to two axes that actually
// exist here: demand reach (hashtag spread + mention breadth, averaged and
// normalized) on X, competitor count on Y. Quadrant dividers sit at the
// MEDIAN of the current product set, not a fixed threshold, since what
// counts as "high demand" is relative to what's actually being tracked.

export type BcgItem = {
  productId: number;
  name: string;
  hashtagSpread: number | null;
  mentionBreadth: number | null;
  sellerCount: number | null;
};

export type BcgQuadrant = "golden" | "niche" | "red_ocean" | "hindari";

export const QUADRANT_LABEL: Record<BcgQuadrant, string> = {
  golden: "Golden Opportunity",
  niche: "Niche",
  red_ocean: "Red Ocean",
  hindari: "Hindari",
};

export const QUADRANT_REASON: Record<BcgQuadrant, string> = {
  golden: "demand tinggi, kompetitor sedikit",
  niche: "demand rendah, kompetitor sedikit",
  red_ocean: "demand tinggi, kompetitor banyak",
  hindari: "demand rendah, kompetitor banyak",
};

const W = 640;
const H = 420;
const PAD = { top: 24, right: 24, bottom: 44, left: 48 };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function normalizer(values: number[]): (v: number) => number {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  return (v: number) => (range === 0 ? 0.5 : (v - min) / range);
}

// Shared classification so the chart and the top-pick explanations always
// agree on which quadrant a product falls in — one computation, two views.
export function classifyBcg(items: BcgItem[]) {
  const eligible = items.filter(
    (i): i is BcgItem & { hashtagSpread: number; mentionBreadth: number; sellerCount: number } =>
      i.hashtagSpread !== null && i.mentionBreadth !== null && i.sellerCount !== null
  );
  if (eligible.length < 2) return [];

  const hashtagNorm = normalizer(eligible.map((i) => i.hashtagSpread));
  const breadthNorm = normalizer(eligible.map((i) => i.mentionBreadth));
  const points = eligible.map((i) => ({
    ...i,
    demand: (hashtagNorm(i.hashtagSpread) + breadthNorm(i.mentionBreadth)) / 2,
  }));

  const demandMedian = median(points.map((p) => p.demand));
  const competitionMedian = median(points.map((p) => p.sellerCount));

  return points.map((p) => {
    const highDemand = p.demand >= demandMedian;
    const lowCompetition = p.sellerCount <= competitionMedian;
    const quadrant: BcgQuadrant = highDemand
      ? lowCompetition
        ? "golden"
        : "red_ocean"
      : lowCompetition
        ? "niche"
        : "hindari";
    return { ...p, quadrant };
  });
}

export function BcgMatrix({ items, highlightIds = [] }: { items: BcgItem[]; highlightIds?: number[] }) {
  const classified = classifyBcg(items);

  if (classified.length < 2) {
    return (
      <div className="card p-4">
        <h2 className="font-display text-[18px] font-semibold text-ink">Peta Demand vs. Kompetisi</h2>
        <p className="text-ink-muted mt-2 text-[13px]">Butuh minimal 2 produk dengan data lengkap untuk digambar.</p>
      </div>
    );
  }

  const points = classified;
  const demandMedian = median(points.map((p) => p.demand));
  const competitionMedian = median(points.map((p) => p.sellerCount));

  const demandNorm = normalizer(points.map((p) => p.demand));
  const competitionNorm = normalizer(points.map((p) => p.sellerCount));

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (demand: number) => PAD.left + demandNorm(demand) * innerW;
  // Low competition (good) plots near the top — min sellerCount -> small y.
  const y = (sellerCount: number) => PAD.top + competitionNorm(sellerCount) * innerH;

  const midX = PAD.left + demandNorm(demandMedian) * innerW;
  const midY = PAD.top + competitionNorm(competitionMedian) * innerH;

  return (
    <div className="card p-4">
      <h2 className="font-display text-[18px] font-semibold text-ink">Peta Demand vs. Kompetisi</h2>
      <p className="text-ink-secondary mt-1 text-[13px]">
        X = demand (sebaran hashtag + sebaran mention, dirata-rata) · Y = jumlah kompetitor (makin ke atas makin
        sedikit). Garis pembagi ada di median produk yang sedang dipantau. Titik bertanda{" "}
        <span className="text-terracotta font-semibold">1 / 2 / 3</span> adalah Top 1–3 hasil skor peluang.
      </p>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="Peta demand versus kompetisi">
        {/* Quadrant backgrounds */}
        <rect x={midX} y={PAD.top} width={PAD.left + innerW - midX} height={midY - PAD.top} fill="var(--green-soft)" opacity={0.5} />
        <rect x={PAD.left} y={PAD.top} width={midX - PAD.left} height={midY - PAD.top} fill="var(--surface-sunken)" opacity={0.6} />
        <rect x={midX} y={midY} width={PAD.left + innerW - midX} height={PAD.top + innerH - midY} fill="var(--gold-soft)" opacity={0.4} />
        <rect x={PAD.left} y={midY} width={midX - PAD.left} height={PAD.top + innerH - midY} fill="var(--terracotta-soft)" opacity={0.4} />

        {/* Quadrant labels */}
        <text x={PAD.left + innerW - 8} y={PAD.top + 16} textAnchor="end" style={{ font: "600 11px var(--font-sans)", fill: "var(--green)" }}>
          GOLDEN OPPORTUNITY
        </text>
        <text x={PAD.left + 8} y={PAD.top + 16} textAnchor="start" style={{ font: "600 11px var(--font-sans)", fill: "var(--ink-muted)" }}>
          NICHE
        </text>
        <text x={PAD.left + innerW - 8} y={PAD.top + innerH - 8} textAnchor="end" style={{ font: "600 11px var(--font-sans)", fill: "var(--gold)" }}>
          RED OCEAN
        </text>
        <text x={PAD.left + 8} y={PAD.top + innerH - 8} textAnchor="start" style={{ font: "600 11px var(--font-sans)", fill: "var(--terracotta)" }}>
          HINDARI
        </text>

        {/* Median divider lines */}
        <line x1={midX} y1={PAD.top} x2={midX} y2={PAD.top + innerH} stroke="var(--border-strong)" strokeDasharray="4 4" />
        <line x1={PAD.left} y1={midY} x2={PAD.left + innerW} y2={midY} stroke="var(--border-strong)" strokeDasharray="4 4" />

        {/* Axes */}
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + innerH} stroke="var(--border-strong)" />
        <line x1={PAD.left} y1={PAD.top + innerH} x2={PAD.left + innerW} y2={PAD.top + innerH} stroke="var(--border-strong)" />
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" style={{ font: "500 11px var(--font-sans)", fill: "var(--ink-muted)" }}>
          Demand (hashtag + mention) →
        </text>
        <text
          x={14}
          y={PAD.top + innerH / 2}
          textAnchor="middle"
          transform={`rotate(-90, 14, ${PAD.top + innerH / 2})`}
          style={{ font: "500 11px var(--font-sans)", fill: "var(--ink-muted)" }}
        >
          ← Makin banyak kompetitor
        </text>

        {points.map((p) => {
          const rank = highlightIds.indexOf(p.productId);
          const isTop = rank !== -1;
          return (
            <g key={p.productId}>
              <circle
                cx={x(p.demand)}
                cy={y(p.sellerCount)}
                r={isTop ? 9 : 6}
                fill={isTop ? "var(--terracotta)" : "var(--gold)"}
                stroke="var(--surface)"
                strokeWidth="1.5"
              >
                <title>{`${p.name} — demand ${(p.demand * 100).toFixed(0)}, ${p.sellerCount} kompetitor, ${QUADRANT_LABEL[p.quadrant]}`}</title>
              </circle>
              {isTop && (
                <text
                  x={x(p.demand)}
                  y={y(p.sellerCount) + 3.5}
                  textAnchor="middle"
                  style={{ font: "700 9px var(--font-sans)", fill: "var(--surface)" }}
                >
                  {rank + 1}
                </text>
              )}
              <text
                x={x(p.demand) + (isTop ? 12 : 9)}
                y={y(p.sellerCount) + 3}
                style={{ font: isTop ? "700 10px var(--font-sans)" : "500 10px var(--font-sans)", fill: "var(--ink)" }}
              >
                {p.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
