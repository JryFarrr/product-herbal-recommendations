"use client";

import { useMemo, useState } from "react";
import { FormIcon, Pill, ScoreMeter, ZScoreBadge } from "./ui";

export type TableItem = {
  productId: number;
  name: string;
  isNew: boolean;
  priceRange: string | null;
  specificity: string | null;
  processing: string | null;
  form: string | null;
  plantCategory: string | null;
  description: string | null;
  hypeScore: number | null;
  sellerCount: number | null;
  opportunityScore: number | null;
  opportunityRank: number | null;
};

type SortKey =
  | "opportunityRank"
  | "name"
  | "form"
  | "plantCategory"
  | "specificity"
  | "priceRange"
  | "processing"
  | "sellerCount"
  | "hypeScore"
  | "opportunityScore";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "opportunityRank", label: "#" },
  { key: "name", label: "Produk" },
  { key: "plantCategory", label: "Jenis Tanaman" },
  { key: "form", label: "Bentuk" },
  { key: "specificity", label: "Spesifisitas" },
  { key: "priceRange", label: "Harga" },
  { key: "processing", label: "Pengolahan" },
  { key: "sellerCount", label: "Kompetitor" },
  { key: "hypeScore", label: "Tren" },
  { key: "opportunityScore", label: "Skor Peluang" },
];

const FORM_LABEL: Record<string, string> = { drink: "Minuman", food: "Makanan" };
const SPECIFICITY_LABEL: Record<string, string> = { general: "Umum", disease_specific: "Spesifik Penyakit" };
const PROCESSING_LABEL: Record<string, string> = { raw: "Mentah", processed: "Olahan" };
const PLANT_CATEGORY_LABEL: Record<string, string> = {
  rimpang: "Rimpang",
  daun: "Daun",
  bunga: "Bunga",
  akar: "Akar",
  kulit_batang: "Kulit/Batang",
  biji: "Biji",
  madu: "Madu",
  campuran: "Campuran",
};

function sortValue(item: TableItem, key: SortKey): string | number {
  switch (key) {
    case "opportunityRank":
      return item.opportunityRank ?? Infinity;
    case "name":
      return item.name;
    case "form":
      return item.form ?? "";
    case "plantCategory":
      return item.plantCategory ?? "";
    case "specificity":
      return item.specificity ?? "";
    case "priceRange":
      return item.priceRange ?? "";
    case "processing":
      return item.processing ?? "";
    case "sellerCount":
      return item.sellerCount ?? -1;
    case "hypeScore":
      return item.hypeScore ?? -Infinity;
    case "opportunityScore":
      return item.opportunityScore ?? -Infinity;
  }
}

function uniqueValues(items: TableItem[], key: "priceRange" | "specificity" | "processing" | "form" | "plantCategory") {
  return [...new Set(items.map((i) => i[key]).filter((v): v is string => v !== null))].sort();
}

export function OpportunityTable({ items }: { items: TableItem[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "opportunityRank", dir: 1 });
  const [priceRange, setPriceRange] = useState<string | null>(null);
  const [specificity, setSpecificity] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [form, setForm] = useState<string | null>(null);
  const [plantCategory, setPlantCategory] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      items.filter(
        (i) =>
          (priceRange === null || i.priceRange === priceRange) &&
          (specificity === null || i.specificity === specificity) &&
          (processing === null || i.processing === processing) &&
          (form === null || i.form === form) &&
          (plantCategory === null || i.plantCategory === plantCategory)
      ),
    [items, priceRange, specificity, processing, form, plantCategory]
  );

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const av = sortValue(a, sort.key);
      const bv = sortValue(b, sort.key);
      if (typeof av === "string" || typeof bv === "string") {
        return String(av).localeCompare(String(bv)) * sort.dir;
      }
      return (av - bv) * sort.dir;
    });
  }, [filtered, sort]);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  }

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-[18px] font-semibold text-ink">Semua Produk</h2>
        <p className="text-ink-muted text-[12px]">Klik judul kolom untuk urutkan.</p>
      </div>

      <div className="mt-3 flex flex-wrap gap-3">
        <FilterSelect
          label="Jenis Tanaman"
          value={plantCategory}
          options={uniqueValues(items, "plantCategory")}
          onChange={setPlantCategory}
          labels={PLANT_CATEGORY_LABEL}
        />
        <FilterSelect label="Harga" value={priceRange} options={uniqueValues(items, "priceRange")} onChange={setPriceRange} />
        <FilterSelect
          label="Spesifisitas"
          value={specificity}
          options={uniqueValues(items, "specificity")}
          onChange={setSpecificity}
          labels={SPECIFICITY_LABEL}
        />
        <FilterSelect
          label="Pengolahan"
          value={processing}
          options={uniqueValues(items, "processing")}
          onChange={setProcessing}
          labels={PROCESSING_LABEL}
        />
        <FilterSelect label="Bentuk" value={form} options={uniqueValues(items, "form")} onChange={setForm} labels={FORM_LABEL} />
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-border border-b">
              {COLUMNS.map((col) => (
                <th key={col.key} className="text-ink-secondary px-2 py-2 font-medium whitespace-nowrap">
                  <button type="button" onClick={() => toggleSort(col.key)} className="hover:text-ink inline-flex items-center gap-1">
                    {col.label}
                    {sort.key === col.key && <span className="text-green">{sort.dir === 1 ? "▲" : "▼"}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((item) => (
              <tr key={item.productId} className="border-border border-b last:border-0">
                <td className="tabular text-ink-muted px-2 py-3">{item.opportunityRank ?? "–"}</td>
                <td className="px-2 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-ink font-medium" title={item.description ?? undefined}>
                      {item.name}
                    </span>
                    {item.isNew && <Pill tone="green">Baru</Pill>}
                  </div>
                </td>
                <td className="text-ink-secondary px-2 py-3">
                  {item.plantCategory ? PLANT_CATEGORY_LABEL[item.plantCategory] : "–"}
                </td>
                <td className="px-2 py-3">
                  <div className="flex items-center gap-2">
                    <FormIcon form={item.form} />
                    <span className="text-ink-secondary">{item.form ? FORM_LABEL[item.form] : "–"}</span>
                  </div>
                </td>
                <td className="text-ink-secondary px-2 py-3">{item.specificity ? SPECIFICITY_LABEL[item.specificity] : "–"}</td>
                <td className="text-ink-secondary px-2 py-3">{item.priceRange ?? "–"}</td>
                <td className="text-ink-secondary px-2 py-3">{item.processing ? PROCESSING_LABEL[item.processing] : "–"}</td>
                <td className="tabular text-ink px-2 py-3">{item.sellerCount ?? "–"}</td>
                <td className="px-2 py-3">
                  <ZScoreBadge value={item.hypeScore} />
                </td>
                <td className="px-2 py-3">
                  <ScoreMeter value={item.opportunityScore} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <p className="text-ink-muted px-2 py-6 text-center text-[13px]">Tidak ada produk yang cocok dengan filter.</p>
        )}
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  labels,
}: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (v: string | null) => void;
  labels?: Record<string, string>;
}) {
  return (
    <label className="flex flex-col gap-1 text-[12px]">
      <span className="text-ink-muted">{label}</span>
      <select
        className="bg-surface-sunken border-border text-ink rounded-[var(--radius-sm)] border px-2 py-1.5 text-[13px]"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
      >
        <option value="">Semua</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {labels?.[opt] ?? opt}
          </option>
        ))}
      </select>
    </label>
  );
}
