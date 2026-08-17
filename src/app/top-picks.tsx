import { FormIcon, Pill, ZScoreBadge } from "./ui";
import { QUADRANT_LABEL, QUADRANT_REASON, type BcgQuadrant } from "./bcg-matrix";

export type TopPickItem = {
  productId: number;
  name: string;
  form: string | null;
  hypeScore: number | null;
  opportunityScore: number | null;
  isNew: boolean;
  description: string | null;
  similar: string[];
  quadrant: BcgQuadrant | null;
};

const SLOT_COUNT = 6;
const LABELS = Array.from({ length: SLOT_COUNT }, (_, i) => `Top ${i + 1}`);

const QUADRANT_TONE: Record<BcgQuadrant, "green" | "gold" | "terracotta"> = {
  golden: "green",
  niche: "gold",
  red_ocean: "gold",
  hindari: "terracotta",
};

export function TopPicks({ items }: { items: TopPickItem[] }) {
  const slots = Array.from({ length: SLOT_COUNT }, (_, i) => items[i] ?? null);

  return (
    <div className="grid grid-cols-3 gap-3">
      {slots.map((item, i) => (
        <div key={item?.productId ?? i} className="card flex flex-col gap-2 p-3">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted text-[11px] font-semibold tracking-wide uppercase">{LABELS[i]}</span>
            {item?.isNew && <Pill tone="green">Baru</Pill>}
          </div>
          {item ? (
            <>
              <FormIcon form={item.form} />
              <div className="font-display truncate text-[14px] font-semibold text-ink">{item.name}</div>
              {item.description && <p className="text-ink-muted line-clamp-2 text-[11px] leading-snug">{item.description}</p>}
              <div className="flex items-center justify-between">
                <ZScoreBadge value={item.hypeScore} />
                <span className="tabular text-ink-secondary text-[12px]">
                  {item.opportunityScore !== null ? `${Math.round(item.opportunityScore * 100)} peluang` : "–"}
                </span>
              </div>
              {item.quadrant && (
                <p className="text-[11px] leading-snug">
                  <Pill tone={QUADRANT_TONE[item.quadrant]}>{QUADRANT_LABEL[item.quadrant]}</Pill>{" "}
                  <span className="text-ink-muted">— {QUADRANT_REASON[item.quadrant]}</span>
                </p>
              )}
              {item.similar.length > 0 && (
                <p className="text-ink-muted border-border truncate border-t pt-1.5 text-[11px]">
                  Serupa: <span className="text-ink-secondary">{item.similar.join(", ")}</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-ink-muted text-[12px]">Belum ada data.</p>
          )}
        </div>
      ))}
    </div>
  );
}
