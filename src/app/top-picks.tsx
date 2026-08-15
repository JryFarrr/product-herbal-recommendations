import { FormIcon, Pill, ZScoreBadge } from "./ui";

export type TopPickItem = {
  productId: number;
  name: string;
  form: string | null;
  hypeScore: number | null;
  opportunityScore: number | null;
  isNew: boolean;
};

const LABELS = ["Top 1", "Top 2", "Top 3"];

export function TopPicks({ items }: { items: TopPickItem[] }) {
  const slots = [items[0] ?? null, items[1] ?? null, items[2] ?? null];

  return (
    <div className="grid grid-cols-3 gap-4">
      {slots.map((item, i) => (
        <div key={item?.productId ?? i} className="card flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted text-[11px] font-semibold tracking-wide uppercase">{LABELS[i]}</span>
            {item?.isNew && <Pill tone="green">Baru</Pill>}
          </div>
          {item ? (
            <>
              <FormIcon form={item.form} />
              <div className="font-display truncate text-[14px] font-semibold text-ink">{item.name}</div>
              <div className="flex items-center justify-between">
                <ZScoreBadge value={item.hypeScore} />
                <span className="tabular text-ink-secondary text-[12px]">
                  {item.opportunityScore !== null ? `${Math.round(item.opportunityScore * 100)} peluang` : "–"}
                </span>
              </div>
            </>
          ) : (
            <p className="text-ink-muted text-[12px]">Belum ada data.</p>
          )}
        </div>
      ))}
    </div>
  );
}
