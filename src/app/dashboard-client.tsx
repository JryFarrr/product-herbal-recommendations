"use client";

import { useState } from "react";
import { RankedList, type RankedListItem } from "./ranked-list";
import { ProductFilters, type Filters } from "./product-filters";

const EMPTY_FILTERS: Filters = { priceRange: null, specificity: null, processing: null, form: null };

export function DashboardClient({ items }: { items: RankedListItem[] }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const filtered = items.filter(
    (item) =>
      (filters.priceRange === null || item.priceRange === filters.priceRange) &&
      (filters.specificity === null || item.specificity === filters.specificity) &&
      (filters.processing === null || item.processing === filters.processing) &&
      (filters.form === null || item.form === filters.form)
  );

  return (
    <>
      <ProductFilters items={items} filters={filters} onChange={setFilters} />

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold">Lagi Nge-tren</h2>
        <RankedList items={filtered} variant="trend" />
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">Berpotensi Dijual</h2>
        <RankedList items={filtered} variant="opportunity" />
      </section>
    </>
  );
}
