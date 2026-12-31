"use client";

import { Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// [crece-2] «Compartir»: on a phone, the system's own sheet (WhatsApp, Telegram…);
// with a mouse, or when there is no sheet, the link is copied and the button
// says so. The picture of the chat comes from the page's opengraph-image.
type Said = "idle" | "copied" | "failed";
// Short on purpose: at 320 px a longer one broke «Eventos pasados» in two lines.
const WORDS: Record<Said, string> = { idle: "Compartir", copied: "Copiado", failed: "No copiado" };

export function ShareButton({ path, title }: { path: string; title: string }) {
  const [said, setSaid] = useState<Said>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const say = (word: Said) => {
    setSaid(word);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid("idle"), 2500);
  };

  async function share() {
    // the page's own address, without whatever came after it (#historial, ?view=…)
    const url = new URL(path, window.location.origin).href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // closed without choosing: nothing to say
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      say("copied");
    } catch {
      say("failed");
    }
  }

  return (
    <button type="button" className="compartir" onClick={share}>
      <Share2 className="size-4" aria-hidden />
      {/* not role="status": the page's own notices are the only ones with that role */}
      <span aria-live="polite">{WORDS[said]}</span>
    </button>
  );
}
