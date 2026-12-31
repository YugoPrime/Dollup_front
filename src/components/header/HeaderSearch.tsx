"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchHints } from "@/lib/shop-tips";

function useAnimatedHint(active: boolean, hints: string[]): string {
  const [text, setText] = useState("");
  const idxRef = useRef(0);
  const charRef = useRef(0);
  const phaseRef = useRef<"typing" | "holding" | "erasing">("typing");

  useEffect(() => {
    if (!active) return;
    // Honor prefers-reduced-motion: show a single static hint, no typing loop.
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setText(hints[0]);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const phrase = hints[idxRef.current % hints.length];
      if (phaseRef.current === "typing") {
        if (charRef.current < phrase.length) {
          charRef.current++;
          setText(phrase.slice(0, charRef.current));
          timer = setTimeout(tick, 65);
        } else {
          phaseRef.current = "holding";
          timer = setTimeout(tick, 1400);
        }
      } else if (phaseRef.current === "holding") {
        phaseRef.current = "erasing";
        timer = setTimeout(tick, 50);
      } else {
        if (charRef.current > 0) {
          charRef.current--;
          setText(phrase.slice(0, charRef.current));
          timer = setTimeout(tick, 30);
        } else {
          idxRef.current = (idxRef.current + 1) % hints.length;
          phaseRef.current = "typing";
          timer = setTimeout(tick, 200);
        }
      }
    };
    timer = setTimeout(tick, 800);
    return () => clearTimeout(timer);
  }, [active, hints]);

  return text;
}

export function HeaderSearchDesktop({ exampleCode }: { exampleCode: string | null }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const hints = useMemo(() => searchHints(exampleCode), [exampleCode]);
  const animatedHint = useAnimatedHint(!focused && q === "", hints);
  const placeholder = focused || q ? "Search dresses, lingerie, accessories…" : animatedHint || "Search…";

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    router.push(`/shop?q=${encodeURIComponent(q.trim())}`);
  };

  const onClear = () => {
    setQ("");
    inputRef.current?.focus();
  };

  return (
    <form
      onSubmit={onSearch}
      data-shop-tip="search"
      className="hidden max-w-[420px] flex-1 items-center gap-2 rounded-full border border-blush-300 bg-blush-100 px-4 py-2 focus-within:border-coral-500 focus-within:ring-2 focus-within:ring-coral-500/20 md:mx-auto md:flex nav:mx-0 nav:max-w-[320px]"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8a7773" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
      <input
        ref={inputRef}
        aria-label="Search products"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        type="text"
        placeholder={placeholder}
        className="flex-1 bg-transparent font-sans text-sm text-ink outline-none placeholder:text-ink-muted"
      />
      {q && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="-mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-blush-300 hover:text-ink"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      )}
    </form>
  );
}

