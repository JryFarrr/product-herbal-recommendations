import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { productScores, products } from "@/db/schema";
import { ollamaContentStream } from "@/lib/ollama-stream";

export const maxDuration = 120;

const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
const MAX_HISTORY = 10;

const RequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      })
    )
    .min(1)
    .max(40),
});

// Grounds the model in the dashboard's actual current numbers so it
// answers "kenapa X nomor 1?" from real data instead of guessing — same
// SAW summary shown in the algorithm-explainer UI, not a separate story.
async function buildSystemPrompt(): Promise<string> {
  const rows = await db
    .select({
      name: products.name,
      opportunityScore: productScores.opportunityScore,
      opportunityRank: productScores.opportunityRank,
    })
    .from(products)
    .innerJoin(productScores, eq(products.id, productScores.productId))
    .orderBy(productScores.opportunityRank)
    .limit(6);

  const ranking = rows
    .map((r) => `${r.opportunityRank}. ${r.name} — skor ${r.opportunityScore !== null ? Math.round(r.opportunityScore * 100) : "-"}/100`)
    .join("\n");

  return `Kamu asisten tanya-jawab untuk dashboard "Peluang Herbal" — alat bantu reseller produk herbal/jamu Indonesia memilih produk yang layak dijual.

Rekomendasi dihitung pakai SAW (Simple Additive Weighting), 5 kriteria bobot sama (0.2 masing-masing): views, likes, jumlah hashtag, jumlah postingan (semua "benefit" — makin tinggi makin baik), dan jumlah kompetitor di Shopee ("cost" — makin sedikit makin baik). Skor akhir 0-100.

Ranking peluang saat ini (data nyata dari dashboard):
${ranking || "(belum ada data skor)"}

Aturan jawab:
- Bahasa Indonesia, singkat (maksimal beberapa kalimat), tidak bertele-tele.
- Hanya pakai angka/data yang benar-benar diberikan di atas — jangan mengarang angka yang tidak ada.
- Kalau ditanya di luar topik dashboard ini, jawab sopan bahwa kamu hanya bisa bantu soal aplikasi ini.`;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  const systemPrompt = await buildSystemPrompt();
  const history = parsed.data.messages.slice(-MAX_HISTORY);

  const ollamaRes = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [{ role: "system", content: systemPrompt }, ...history],
      stream: true,
      options: { num_ctx: 8192 },
    }),
    signal: AbortSignal.timeout(110_000),
  }).catch(() => null);

  if (!ollamaRes || !ollamaRes.ok || !ollamaRes.body) {
    return NextResponse.json({ error: "Chatbot sedang tidak bisa diakses (Ollama tidak berjalan?)" }, { status: 502 });
  }

  return new Response(ollamaContentStream(ollamaRes.body), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
