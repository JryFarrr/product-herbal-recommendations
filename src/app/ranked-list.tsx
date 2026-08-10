type Item = {
  productId: number;
  name: string;
  hypeScore: number | null;
  rank: number | null;
  history: number[];
  isNew: boolean;
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${20 - ((v - min) / range) * 20}`)
    .join(" ");

  return (
    <svg viewBox="0 0 100 20" className="h-6 w-24 text-emerald-600" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function RankedList({ items }: { items: Item[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map((item) => (
        <li
          key={item.productId}
          className="flex items-center justify-between rounded border border-gray-200 p-4"
        >
          <div>
            <div className="font-medium">
              {item.name}
              {item.isNew && <span className="ml-2 text-xs text-amber-600">🆕 baru terdeteksi</span>}
            </div>
            {item.hypeScore === null ? (
              <div className="text-sm text-gray-400">belum cukup data</div>
            ) : (
              <div className="text-sm text-gray-500">skor: {item.hypeScore.toFixed(2)}</div>
            )}
          </div>
          <Sparkline values={item.history} />
        </li>
      ))}
    </ol>
  );
}
