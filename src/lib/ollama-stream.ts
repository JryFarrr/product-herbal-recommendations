// Ollama's streaming /api/chat response is newline-delimited JSON, one
// object per token/chunk: {"message":{"role":"assistant","content":"..."},
// "done":false}. This turns that into a plain text byte stream — the
// client just decodes and appends, no NDJSON parsing in the browser.

export function parseOllamaLine(line: string): string {
  if (!line.trim()) return "";
  try {
    const obj = JSON.parse(line);
    return typeof obj?.message?.content === "string" ? obj.message.content : "";
  } catch {
    return "";
  }
}

export function ollamaContentStream(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const reader = body.getReader();
  let buffer = "";

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        if (buffer.trim()) controller.enqueue(encoder.encode(parseOllamaLine(buffer)));
        controller.close();
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const content = parseOllamaLine(line);
        if (content) controller.enqueue(encoder.encode(content));
      }
    },
    cancel() {
      reader.cancel();
    },
  });
}
