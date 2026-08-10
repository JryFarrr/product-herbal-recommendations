import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const client = new Anthropic();

const ExtractionSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().describe("0-based index matching the input caption list"),
      products: z
        .array(z.string())
        .describe(
          "Specific herbal/jamu product names mentioned in this caption, normalized to a canonical Indonesian form (e.g. 'kunyit asem' -> 'kunyit asam'). Empty array if no specific product is named."
        ),
    })
  ),
});

const EXTRACTION_PROMPT = `You are extracting specific herbal/jamu product names from Indonesian TikTok/Instagram captions.

Rules:
- Only extract SPECIFIC named herbal products (e.g. "kunyit asam", "madu hutan", "temulawak", "jahe merah", "sarang semut", "beras kencur").
- Do NOT extract generic wellness words ("sehat", "herbal", "jamu" on its own, "obat alami") or promotional words ("diskon", "promo").
- Normalize spelling/naming variants to one canonical Indonesian name (e.g. "kunyit asem", "jamu kunyit asam" both become "kunyit asam").
- A caption can mention zero, one, or multiple products.
- Return exactly one result per input caption, in any order, using the given index to match it back.`;

// ponytail: fixed chunk size against a fixed max_tokens; tune if Haiku's
// practical output cap changes.
const CHUNK_SIZE = 40;

// Note: effort is intentionally omitted — output_config.effort is not
// supported on Haiku 4.5 and returns a 400 if set.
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

  const response = await client.messages.parse({
    model: "claude-haiku-4-5",
    max_tokens: 2048,
    output_config: { format: zodOutputFormat(ExtractionSchema) },
    messages: [{ role: "user", content: `${EXTRACTION_PROMPT}\n\nCaptions:\n${numbered}` }],
  });

  if (!response.parsed_output) {
    console.warn("extractChunk: missing parsed_output, treating chunk as no results");
    return captions.map(() => []);
  }

  const byIndex = new Map(response.parsed_output.results.map((r) => [r.index, r.products]));
  return captions.map((_, i) => byIndex.get(i) ?? []);
}
