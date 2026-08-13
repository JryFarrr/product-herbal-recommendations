"use client";

import type { RankedListItem } from "./ranked-list";

export type Filters = {
  priceRange: string | null;
  specificity: string | null;
  processing: string | null;
  form: string | null;
};

function uniqueValues(items: RankedListItem[], key: keyof Filters): string[] {
  const values = new Set(items.map((i) => i[key]).filter((v): v is string => v !== null));
  return [...values].sort();
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (v: string | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-500">{label}</span>
      <select
        className="rounded border border-gray-300 p-1"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
      >
        <option value="">Semua</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ProductFilters({
  items,
  filters,
  onChange,
}: {
  items: RankedListItem[];
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  return (
    <div className="mb-6 flex flex-wrap gap-4">
      <FilterSelect
        label="Range harga"
        value={filters.priceRange}
        options={uniqueValues(items, "priceRange")}
        onChange={(v) => onChange({ ...filters, priceRange: v })}
      />
      <FilterSelect
        label="Spesifikasi"
        value={filters.specificity}
        options={uniqueValues(items, "specificity")}
        onChange={(v) => onChange({ ...filters, specificity: v })}
      />
      <FilterSelect
        label="Pengolahan"
        value={filters.processing}
        options={uniqueValues(items, "processing")}
        onChange={(v) => onChange({ ...filters, processing: v })}
      />
      <FilterSelect
        label="Bentuk"
        value={filters.form}
        options={uniqueValues(items, "form")}
        onChange={(v) => onChange({ ...filters, form: v })}
      />
    </div>
  );
}
