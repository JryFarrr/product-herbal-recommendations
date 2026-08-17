"use client";

import { useEffect, useRef, useState } from "react";
import { ChatIcon } from "./ui";

type Message = { role: "user" | "assistant"; content: string };

const FALLBACK_ERROR = "Maaf, chatbot sedang tidak bisa diakses. Coba lagi sebentar lagi.";

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || loading) return;

    const history: Message[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) throw new Error("request failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        const snapshot = acc;
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", content: snapshot };
          return next;
        });
      }
    } catch {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { role: "assistant", content: FALLBACK_ERROR };
        return next;
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="bg-green fixed right-5 bottom-5 z-50 flex h-12 w-12 items-center justify-center rounded-full text-white shadow-[var(--shadow-raised)] transition-transform hover:scale-105"
        aria-label={open ? "Tutup chatbot" : "Buka chatbot"}
      >
        <ChatIcon className="h-5 w-5" />
      </button>

      {open && (
        <div className="card fixed right-5 bottom-20 z-50 flex h-[480px] w-[340px] flex-col overflow-hidden">
          <div className="border-border flex items-center justify-between border-b px-4 py-3">
            <span className="font-display text-[14px] font-semibold text-ink">Tanya Peluang Herbal</span>
            <button type="button" onClick={() => setOpen(false)} className="text-ink-muted hover:text-ink text-[13px]" aria-label="Tutup">
              ✕
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
            {messages.length === 0 && (
              <p className="text-ink-muted text-[12px] leading-relaxed">
                Tanya apa saja soal rekomendasi di dashboard ini, misalnya &ldquo;kenapa rose nomor 1?&rdquo;
              </p>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <p
                  className={`max-w-[85%] rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap ${
                    m.role === "user" ? "bg-green text-white" : "bg-surface-sunken text-ink"
                  }`}
                >
                  {m.content || (loading && i === messages.length - 1 ? "…" : "")}
                </p>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="border-border flex gap-2 border-t p-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ketik pertanyaan..."
              disabled={loading}
              className="border-border bg-surface-sunken text-ink flex-1 rounded-[var(--radius-sm)] border px-3 py-2 text-[12.5px] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="bg-green rounded-[var(--radius-sm)] px-3 py-2 text-[12.5px] font-medium text-white disabled:opacity-50"
            >
              Kirim
            </button>
          </form>
        </div>
      )}
    </>
  );
}
