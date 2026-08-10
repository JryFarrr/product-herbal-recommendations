import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { products } from "@/db/schema";

export async function resolveProductId(name: string): Promise<number> {
  const existing = await db.select().from(products).where(eq(products.name, name)).limit(1);
  if (existing.length > 0) return existing[0].id;

  const inserted = await db
    .insert(products)
    .values({ name, category: "herbal", firstSeenAt: new Date() })
    .returning({ id: products.id });
  return inserted[0].id;
}
