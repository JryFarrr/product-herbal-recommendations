import { describe, it, expect, vi, afterEach } from "vitest";
import { countShopeeSellersForProduct } from "./shopee";

describe("countShopeeSellersForProduct", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts distinct seller/shop accounts across returned listings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [
          { itemId: "1", shopId: "shop-a", name: "Kunyit Asam 250ml" },
          { itemId: "2", shopId: "shop-b", name: "Kunyit Asam Segar" },
          { itemId: "3", shopId: "shop-a", name: "Kunyit Asam Botolan" },
        ],
      })
    );

    const count = await countShopeeSellersForProduct("kunyit asam");

    expect(count).toBe(2);
  });

  it("returns 0 when no listings are found", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
    );

    const count = await countShopeeSellersForProduct("produk yang tidak ada");

    expect(count).toBe(0);
  });

  it("throws when the actor call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => "actor error",
      })
    );

    await expect(countShopeeSellersForProduct("kunyit asam")).rejects.toThrow("Shopee actor");
  });
});
