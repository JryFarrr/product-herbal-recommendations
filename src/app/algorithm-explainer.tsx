export type AlgorithmExample = {
  name: string;
  hypeScore: number | null;
  sellerCount: number | null;
  opportunityScore: number | null;
  opportunityRank: number | null;
} | null;

export function AlgorithmExplainer({ example }: { example: AlgorithmExample }) {
  return (
    <div className="card flex h-full flex-col p-6">
      <h2 className="font-display text-[18px] font-semibold text-ink">Bagaimana Rekomendasi Ini Dihitung</h2>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="bg-gold-soft border-gold rounded-[var(--radius-md)] border-l-4 p-4">
          <div className="text-gold text-[12px] font-semibold">Sinyal Tren — bobot 60%</div>
          <p className="text-ink-secondary mt-1 text-[12.5px] leading-snug">
            Seberapa jauh pertumbuhan post/like/komen produk ini dibanding rata-rata semua produk yang dipantau.
          </p>
        </div>
        <div className="bg-green-soft border-green rounded-[var(--radius-md)] border-l-4 p-4">
          <div className="text-green text-[12px] font-semibold">Sinyal Kompetisi — bobot 40%</div>
          <p className="text-ink-secondary mt-1 text-[12.5px] leading-snug">
            Makin sedikit toko yang sudah jual produk ini di Shopee, makin besar peluangnya buat kamu.
          </p>
        </div>
      </div>

      <div className="bg-surface-sunken mt-4 flex items-center justify-center rounded-[var(--radius-md)] py-4">
        <span className="font-display tabular text-[16px] font-semibold text-ink">
          Skor Peluang = <span className="text-gold">0.6 × Tren</span> + <span className="text-green">0.4 × Kompetisi</span>
        </span>
      </div>

      {example ? (
        <div className="border-border-strong mt-4 flex-1 rounded-[var(--radius-md)] border border-dashed p-4">
          <div className="text-ink-muted text-[11px] font-semibold tracking-wide uppercase">Contoh nyata dari data saat ini</div>
          <p className="text-ink mt-1.5 text-[13px] leading-relaxed">
            <strong>{example.name}</strong> lagi tumbuh{" "}
            <strong className="text-gold tabular">
              {example.hypeScore !== null ? `${example.hypeScore >= 0 ? "+" : ""}${example.hypeScore.toFixed(1)}σ` : "belum cukup data"}
            </strong>{" "}
            di atas rata-rata, dan cuma ada{" "}
            <strong className="text-green tabular">{example.sellerCount ?? "–"} toko</strong> lain yang jual —
            skornya{" "}
            <strong className="tabular">
              {example.opportunityScore !== null ? `${Math.round(example.opportunityScore * 100)}/100` : "–"}
            </strong>
            , rank <strong>#{example.opportunityRank ?? "–"}</strong>.
          </p>
        </div>
      ) : (
        <p className="text-ink-muted mt-4 text-[13px]">Belum ada produk dengan skor lengkap untuk dijadikan contoh.</p>
      )}
    </div>
  );
}
