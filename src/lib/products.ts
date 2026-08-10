import { db } from "@/db/client";
import { products } from "@/db/schema";

export async function resolveProductId(name: string): Promise<number> {
  const [row] = await db
    .insert(products)
    .values({ name, category: "herbal", firstSeenAt: new Date() })
    .onConflictDoUpdate({ target: products.name, set: { name } })
    .returning({ id: products.id });
  return row.id;
}
