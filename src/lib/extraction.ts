import { z } from "zod";

const OLLAMA_HOST = process.env.OLLAMA_HOST ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";

const ExtractionSchema = z.object({
  results: z.array(
    z.object({
      index: z.number(),
      products: z.array(z.string()),
    })
  ),
});

const EXTRACTION_PROMPT = `You are extracting specific herbal/jamu product names from Indonesian TikTok/Instagram captions.

Rules:
- Only extract SPECIFIC named herbal products (e.g. "kunyit asam", "madu hutan", "temulawak", "jahe merah", "sarang semut", "beras kencur").
- Do NOT extract generic wellness words ("sehat", "herbal" on its own, "obat alami") or promotional words ("diskon", "promo").
- Normalize spelling/naming variants to one canonical Indonesian name (e.g. "kunyit asem", "jamu kunyit asam" both become "kunyit asam").
- A caption can mention zero, one, or multiple products.
- Return exactly one result per input caption, in any order, using the given index to match it back.
- Respond with ONLY a JSON object of the exact shape {"results": [{"index": number, "products": string[]}, ...]} — no other text.`;

const CHUNK_SIZE = 40;

export async function extractProductMentions(captions: string[]): Promise<string[][]> {
  if (captions.length === 0) return [];

  const results: string[][] = [];
  for (let i = 0; i < captions.length; i += CHUNK_SIZE) {
    results.push(...(await extractChunk(captions.slice(i, i + CHUNK_SIZE))));
  }
  return results;
}

async function extractChunk(captions: string[]): Promise<string[][]> {
  const numbered = captions.map((c, i) => `${i}. ${c}`).join("\n");

  const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [{ role: "user", content: `${EXTRACTION_PROMPT}\n\nCaptions:\n${numbered}` }],
      format: "json",
      stream: false,
      options: { num_ctx: 8192 },
    }),
    signal: AbortSignal.timeout(120_000),
  });

  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const content: string | undefined = data.message?.content;
  if (!content) {
    console.warn("extractChunk: missing message content, treating chunk as no results");
    return captions.map(() => []);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    console.warn("extractChunk: model did not return valid JSON, treating chunk as no results");
    return captions.map(() => []);
  }

  const validated = ExtractionSchema.safeParse(parsed);
  if (!validated.success) {
    console.warn("extractChunk: JSON did not match expected schema, treating chunk as no results");
    return captions.map(() => []);
  }

  const byIndex = new Map(validated.data.results.map((r) => [r.index, r.products]));
  return captions.map((_, i) => byIndex.get(i) ?? []);
}
