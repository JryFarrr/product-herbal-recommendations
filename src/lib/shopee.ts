const SHOPEE_ACTOR = process.env.APIFY_SHOPEE_ACTOR_ID ?? "xtracto~shopee-search";

// Field names are a best-effort guess at this actor's dataset shape,
// defended with fallbacks the same way src/lib/apify.ts handles
// actor-to-actor field variance. Verify against real output during
// Task 9's manual check and adjust the fallback chain if the actor
// returns different field names.
type ShopeeSearchItem = {
  shopId?: string | number;
  shop_id?: string | number;
  sellerId?: string | number;
};

async function runShopeeActor(actorId: string, input: Record<string, unknown>): Promise<ShopeeSearchItem[]> {
  const token = process.env.APIFY_TOKEN;
  // Apify's REST path takes one segment per actor ID — "owner/name" (the
  // human-readable form shown in the Apify console) must become "owner~name"
  // or the literal "/" splits it into an extra path segment and 404s.
  const pathSafeActorId = actorId.replace("/", "~");
  const url = `https://api.apify.com/v2/acts/${pathSafeActorId}/run-sync-get-dataset-items?token=${token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`Shopee actor ${actorId} failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

export async function countShopeeSellersForProduct(productName: string): Promise<number> {
  const items = await runShopeeActor(SHOPEE_ACTOR, { keyword: productName, limit: 40 });

  const shopIds = new Set(
    items
      .map((item) => item.shopId ?? item.shop_id ?? item.sellerId)
      .filter((id): id is string | number => id !== undefined)
      .map(String)
  );

  if (items.length > 0 && shopIds.size === 0) {
    console.warn(
      `shopee: got ${items.length} listings for "${productName}" but found no recognizable shop id field (checked shopId/shop_id/sellerId) — the actor's output shape may have changed`
    );
  }

  return shopIds.size;
}
