// A real flowchart of the pipeline in src/app/api/cron/ingest/route.ts and
// src/lib/recompute.ts: a linear scrape/extract stage that then forks into
// two independent branches (trend z-score, competitor density) which
// re-converge into the opportunity score. Coordinates/edges are literal,
// not decorative — the shape below is the actual DAG the code executes.
// Constants kept as literals (see src/lib/scoring.ts, src/lib/opportunity.ts)
// so this stays a pure presentational file.

const W = 132;
const H = 58;

type Tone = "neutral" | "gold" | "green" | "terracotta";

type NodeDef = { id: string; lines: string[]; x: number; y: number; tone: Tone };

const NODES: NodeDef[] = [
  { id: "scrape", lines: ["Scrape", "TikTok + IG (Apify)"], x: 10, y: 24, tone: "neutral" },
  { id: "dedup", lines: ["Dedup", "Post"], x: 172, y: 24, tone: "neutral" },
  { id: "ekstrak", lines: ["Ekstrak Produk", "(Qwen 2.5-7B)"], x: 334, y: 24, tone: "neutral" },
  { id: "snapshot", lines: ["Trend", "Snapshot"], x: 496, y: 24, tone: "neutral" },
  { id: "zscore", lines: ["Z-Score", "Tren"], x: 658, y: 24, tone: "gold" },
  { id: "rankTren", lines: ["Rank", "Tren"], x: 820, y: 24, tone: "gold" },
  { id: "kompetitor", lines: ["Kompetitor", "Shopee"], x: 334, y: 210, tone: "green" },
  { id: "breadth", lines: ["Views·Likes·", "Hashtag·Post"], x: 496, y: 210, tone: "gold" },
  { id: "skorPeluang", lines: ["SAW", "→ Skor"], x: 658, y: 210, tone: "neutral" },
  { id: "rankPeluang", lines: ["Rank", "Peluang"], x: 820, y: 210, tone: "neutral" },
  { id: "produkSerupa", lines: ["Produk", "Serupa"], x: 430, y: 127, tone: "terracotta" },
];

type EdgeDef = { path: string; tone: Tone };

const EDGES: EdgeDef[] = [
  { path: "M142,53 H172", tone: "neutral" },
  { path: "M304,53 H334", tone: "neutral" },
  { path: "M466,53 H496", tone: "neutral" },
  { path: "M628,53 H658", tone: "gold" },
  { path: "M790,53 H820", tone: "gold" },
  { path: "M400,82 V210", tone: "green" },
  { path: "M600,82 V210", tone: "gold" },
  { path: "M466,225 H658", tone: "green" },
  { path: "M628,253 H658", tone: "gold" },
  { path: "M790,239 H820", tone: "neutral" },
  { path: "M300,156 H430", tone: "terracotta" },
];

const TONE_VAR: Record<Tone, string> = {
  neutral: "var(--ink-muted)",
  gold: "var(--gold)",
  green: "var(--green)",
  terracotta: "var(--terracotta)",
};

function Node({ node }: { node: NodeDef }) {
  const color = TONE_VAR[node.tone];
  return (
    <g>
      <rect
        x={node.x}
        y={node.y}
        width={W}
        height={H}
        rx={12}
        fill="var(--surface)"
        stroke={color}
        strokeWidth={node.tone === "neutral" ? 1.25 : 1.75}
      />
      <text x={node.x + W / 2} y={node.y + H / 2} textAnchor="middle">
        {node.lines.map((line, i) => (
          <tspan
            key={line}
            x={node.x + W / 2}
            dy={i === 0 ? (node.lines.length > 1 ? -7 : 4) : 15}
            style={{
              font: node.tone === "neutral" ? "500 12px var(--font-sans)" : "600 12px var(--font-sans)",
              fill: node.tone === "neutral" ? "var(--ink)" : color,
            }}
          >
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

function WorkflowChart() {
  return (
    <svg viewBox="0 -16 962 308" className="w-full">
      <defs>
        {(["neutral", "gold", "green", "terracotta"] as const).map((tone) => (
          <marker
            key={tone}
            id={`arrow-${tone}`}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={TONE_VAR[tone]} />
          </marker>
        ))}
      </defs>

      {/* Zone labels — z-score only ever produces a trend SIGNAL (top-right,
          statistical, no notion of "worth stocking"). The knowledge-based
          formula (bottom-right) is the recommendation itself — the only box
          that combines signals into a business decision. */}
      <rect x={646} y={4} width={314} height={90} rx={14} fill="none" stroke="var(--gold)" strokeOpacity={0.35} strokeDasharray="4 4" />
      <text x={803} y={-6} textAnchor="middle" style={{ font: "600 10px var(--font-sans)", fill: "var(--gold)", letterSpacing: "0.04em" }}>
        DETEKSI TREN — statistik, BUKAN rekomendasi
      </text>

      <rect x={646} y={196} width={314} height={82} rx={14} fill="none" stroke="var(--ink-muted)" strokeOpacity={0.4} strokeDasharray="4 4" />
      <text x={803} y={190} textAnchor="middle" style={{ font: "600 10px var(--font-sans)", fill: "var(--ink-secondary)", letterSpacing: "0.04em" }}>
        REKOMENDASI — SAW, 5 kriteria bobot sama
      </text>

      {/* What actually gets pulled, and from where — the two platforms and
          the real fields, not just an abstract "scrape" step. */}
      <text x={76} y={95} textAnchor="middle" style={{ font: "500 8px var(--font-sans)", fill: "var(--ink-muted)" }}>
        #jamu #herbal #obatherbal dst
      </text>
      <text x={76} y={107} textAnchor="middle" style={{ font: "500 8px var(--font-sans)", fill: "var(--ink-muted)" }}>
        caption · views · likes · comments
      </text>

      {/* No longer a dead end — these attributes never feed the opportunity
          formula (still true, see the ✕ below), but they DO feed a second,
          separate algorithm: content-based similarity (src/lib/similarity.ts).
          Two different recommenders, kept visually distinct on purpose. */}
      <rect x={10} y={122} width={290} height={68} rx={12} fill="none" stroke="var(--terracotta)" strokeOpacity={0.4} strokeDasharray="3 3" />
      <text x={155} y={140} textAnchor="middle" style={{ font: "600 11px var(--font-sans)", fill: "var(--terracotta)" }}>
        Atribut Deskriptif
      </text>
      <text x={155} y={155} textAnchor="middle" style={{ font: "500 9px var(--font-sans)", fill: "var(--ink-secondary)" }}>
        harga · jenis tanaman · spesifisitas · bentuk · pengolahan · deskripsi
      </text>
      <text x={155} y={170} textAnchor="middle" style={{ font: "600 9px var(--font-sans)", fill: "var(--terracotta)" }}>
        ✕ TIDAK masuk Skor Peluang — dipakai di kanan →
      </text>

      {EDGES.map((edge) => (
        <path
          key={edge.path}
          d={edge.path}
          fill="none"
          stroke={TONE_VAR[edge.tone]}
          strokeWidth={edge.tone === "neutral" ? 1.25 : 1.75}
          markerEnd={`url(#arrow-${edge.tone})`}
        />
      ))}

      {NODES.map((node) => (
        <Node key={node.id} node={node} />
      ))}
    </svg>
  );
}

export type AlgorithmExample = {
  name: string;
  sellerCount: number | null;
  opportunityScore: number | null;
  opportunityRank: number | null;
  quadrantLabel: string | null;
  quadrantReason: string | null;
};

const RANK_LABEL = ["Top 1", "Top 2", "Top 3"];

export function AlgorithmExplainer({ examples }: { examples: AlgorithmExample[] }) {
  return (
    <div className="card flex flex-col p-4">
      <h2 className="font-display text-[16px] font-semibold text-ink">Bagaimana Rekomendasi Ini Dihitung</h2>
      <p className="text-ink-secondary text-[12px]">
        Perangkingan pakai <strong className="text-ink font-semibold">SAW</strong> (Simple Additive Weighting).
      </p>

      <div className="mt-3">
        <WorkflowChart />
      </div>

      <div className="text-ink-muted mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]">
        <span>SAW, bobot 0.2: views, likes, hashtag, postingan, kompetitor Shopee (cost)</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="bg-terracotta h-2 w-2 rounded-full" />
          produk serupa — content-based, terpisah
        </span>
      </div>

      {examples.length > 0 ? (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {examples.map((ex, i) => (
            <div key={ex.name} className="border-border-strong rounded-[var(--radius-md)] border border-dashed p-3">
              <div className="text-ink-muted text-[10.5px] font-semibold tracking-wide uppercase">{RANK_LABEL[i]}</div>
              <p className="text-ink mt-1 text-[12.5px] leading-relaxed">
                <strong>{ex.name}</strong> — skor{" "}
                <strong className="tabular">{ex.opportunityScore !== null ? `${Math.round(ex.opportunityScore * 100)}/100` : "–"}</strong>
                {ex.quadrantLabel && (
                  <>
                    , kuadran BCG <strong>{ex.quadrantLabel}</strong> ({ex.quadrantReason})
                  </>
                )}
                .
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-ink-muted mt-3 text-[12px]">Belum ada produk dengan skor lengkap untuk dijadikan contoh.</p>
      )}
    </div>
  );
}
