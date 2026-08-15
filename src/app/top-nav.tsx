import { BellIcon, LeafIcon } from "./ui";

const SECTIONS = [
  { href: "#ringkasan", label: "Ringkasan" },
  { href: "#produk", label: "Semua Produk" },
];

export function TopNav({ overdue }: { overdue: boolean }) {
  return (
    <nav className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="bg-green flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] text-white">
          <LeafIcon className="h-5 w-5" />
        </span>
        <span className="font-display text-ink text-[16px] font-semibold">Peluang Herbal</span>
      </div>

      <div className="border-border bg-surface hidden items-center gap-1 rounded-full border p-1 md:flex">
        {SECTIONS.map((s) => (
          <a
            key={s.href}
            href={s.href}
            className="text-ink-secondary hover:text-ink hover:bg-surface-sunken rounded-full px-4 py-2 text-[13px] font-medium transition-colors"
          >
            {s.label}
          </a>
        ))}
      </div>

      <span
        title={overdue ? "Pengecekan sudah lewat jadwal" : "Jadwal pengecekan masih aman"}
        className="border-border text-ink-secondary relative flex h-10 w-10 items-center justify-center rounded-full border"
      >
        <BellIcon className="h-[18px] w-[18px]" />
        {overdue && <span className="bg-terracotta absolute top-2.5 right-2.5 h-1.5 w-1.5 rounded-full" />}
      </span>
    </nav>
  );
}
