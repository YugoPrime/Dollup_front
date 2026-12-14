"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Clock, Gift, Mail, Percent, Star, Tag, Truck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  ADVENT,
  adventPhase,
  doorOfDay,
  doorState,
  msUntilNextDoor,
  muDayLabel,
  todaysDoor,
} from "@/lib/advent";
import type { Door, DoorKind, DoorState } from "@/lib/advent";
import { trackAdventDoor } from "@/lib/analytics";
import { Bow } from "./Bow";
import { DoorSheet } from "./DoorSheet";
import { useAdventNow } from "./useAdventNow";

type Thumbs = { day: number; items: { title: string; thumbnail: string; href: string }[] };

const STORAGE_KEY = "dub_advent_opened_v1";
/** Bow off, ribbons away, paper parted, gold dust up: then the offer panel. Matches the adv-* timings in globals.css. */
const OPEN_MS = 1500;
const NOTE_MS = 3200;

const KIND_ICON: Record<DoorKind, LucideIcon> = {
  category: Tag,
  "happy-hour": Clock,
  "free-postage": Mail,
  "free-delivery": Truck,
  gift: Gift,
  "double-points": Star,
  "website-sunday": Percent,
};

// Wrapping paper per door. No two neighbours match in the 4-column grid
// (phones) or the 6-column grid (sm and up).
const PAPER_ORDER = [0, 1, 2, 0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 0];
const PAPER_CLASS = ["adv-paper-0", "adv-paper-1", "adv-paper-2"];

// Gold dust that rises when today's gift opens. Fixed values, so the server
// and the browser render the same markup.
const DUST = [
  { star: true, dx: 21, dy: -22, size: 7, delay: 0.55 },
  { star: false, dx: 23, dy: -5, size: 4, delay: 0.62 },
  { star: false, dx: -8, dy: -8, size: 5, delay: 0.69 },
  { star: true, dx: 0, dy: -13, size: 10, delay: 0.76 },
  { star: false, dx: -30, dy: -13, size: 3, delay: 0.83 },
  { star: false, dx: -29, dy: -33, size: 4, delay: 0.9 },
  { star: true, dx: -22, dy: -30, size: 9, delay: 0.55 },
  { star: false, dx: -23, dy: -50, size: 6, delay: 0.62 },
  { star: false, dx: 8, dy: -50, size: 3, delay: 0.69 },
  { star: true, dx: 0, dy: -47, size: 8, delay: 0.76 },
  { star: false, dx: 31, dy: -49, size: 5, delay: 0.83 },
  { star: false, dx: 30, dy: -31, size: 6, delay: 0.9 },
];

// Keep the locked-door message on screen: edge columns align to their outer edge.
type Edge = "start" | "mid" | "end";
const BUBBLE_ALIGN: Record<Edge, string> = {
  start: "left-0",
  mid: "left-1/2 -translate-x-1/2",
  end: "right-0",
};
const BUBBLE_ALIGN_SM: Record<Edge, string> = {
  start: "sm:left-0 sm:right-auto sm:translate-x-0",
  mid: "sm:left-1/2 sm:right-auto sm:-translate-x-1/2",
  end: "sm:left-auto sm:right-0 sm:translate-x-0",
};
function edgeOf(day: number, cols: number): Edge {
  const col = (day - 1) % cols;
  return col === 0 ? "start" : col === cols - 1 ? "end" : "mid";
}

function readOpened(): number[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}

function writeOpened(days: number[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(days));
  } catch {
    // storage blocked: the calendar still works for this visit
  }
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
}

/** The door's offer, short enough for a tile about 80px wide. */
function tileLabel(door: Door): string {
  if (door.kind === "gift" && door.gift) return `Free ${door.gift.name}${door.gift.adultOnly ? " (18+)" : ""}`;
  if (door.kind === "happy-hour" && door.percentOff) return `Happy hour ${door.percentOff}% off`;
  if (door.kind === "free-delivery") return "Free home delivery";
  return door.label;
}

function Sparkle({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={`fill-gold ${className}`}>
      <path d="M6 0 7.1 4.9 12 6 7.1 7.1 6 12 4.9 7.1 0 6 4.9 4.9Z" />
    </svg>
  );
}

// The locked-door message, under the tapped door. It scrolls itself into view
// so a door near the bottom of the screen doesn't hide it behind the bottom nav.
function NoteBubble({ text, align }: { text: string; align: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [text]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`adv-pop pointer-events-none absolute top-full z-10 mt-1.5 scroll-mb-24 whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-[12px] font-semibold text-white shadow-lg ${align}`}
    >
      {text}
    </span>
  );
}

function Ribbons() {
  return (
    <>
      <span aria-hidden="true" className="adv-rib-v" />
      <span aria-hidden="true" className="adv-rib-h" />
    </>
  );
}

function DoorTile({
  door,
  state,
  opened,
  opening,
  note,
  onTap,
}: {
  door: Door;
  state: DoorState;
  opened: boolean;
  opening: boolean;
  note: string | null;
  onTap: (door: Door) => void;
}) {
  // Door 24 is a wide closing tile on phones and the last square of the 6-column grid.
  const last = door.day === ADVENT.doors.length;
  const cell = `adv-rise relative ${last ? "col-span-4 sm:col-span-1" : ""}`;
  const shape = last ? "h-24 sm:h-auto sm:aspect-square" : "aspect-square";
  const rise = { "--adv-i": door.day } as CSSProperties;

  if (state === "past") {
    const Icon = KIND_ICON[door.kind];
    return (
      <li
        style={rise}
        className={`${cell} flex flex-col items-center justify-center gap-1 rounded-[14px] border border-blush-400 bg-cream-50 px-1.5 pb-1 pt-2.5 text-center ${shape}`}
        aria-label={`Door ${door.day}, past: ${door.label}`}
      >
        <span className="absolute left-2 top-1 font-display text-[11px] text-ink-muted">{door.day}</span>
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-[18px] flex-none text-champagne-bronze" />
        <span className="line-clamp-2 text-[10px] leading-[1.15] text-ink-soft">
          {last ? "Christmas Eve · " : ""}
          {tileLabel(door)}
        </span>
      </li>
    );
  }

  const today = state === "today";
  const wrapped = today && !opened;
  const bubbleAlign = `${BUBBLE_ALIGN[last ? "mid" : edgeOf(door.day, 4)]} ${BUBBLE_ALIGN_SM[edgeOf(door.day, 6)]}`;

  return (
    <li
      style={rise}
      className={`${cell} ${note ? "z-30" : today ? "z-10" : ""} ${opening ? "adv-opening" : ""}`}
    >
      <button
        type="button"
        onClick={(e) => {
          if (state === "locked" && !prefersReducedMotion()) {
            e.currentTarget.animate(
              [{ transform: "rotate(0)" }, { transform: "rotate(-2.2deg)" }, { transform: "rotate(1.6deg)" }, { transform: "rotate(0)" }],
              { duration: 400, easing: "ease-in-out" },
            );
          }
          onTap(door);
        }}
        aria-label={
          state === "locked"
            ? `Door ${door.day}, locked. Opens ${muDayLabel(door.day)}`
            : opened
              ? `Door ${door.day}, today. View offer`
              : `Door ${door.day}, today. Tap to open`
        }
        className={`relative block min-h-11 w-full overflow-hidden rounded-[14px] text-center transition-transform active:scale-[0.97] ${shape} ${
          today
            ? wrapped
              ? "adv-float shadow-[0_0_0_1.5px_var(--color-gold),0_14px_22px_-12px_rgba(168,65,47,0.6)]"
              : ""
            : `${PAPER_CLASS[PAPER_ORDER[door.day - 1]]} shadow-[inset_0_0_0_1px_rgba(255,255,255,0.55),inset_0_-10px_14px_-12px_rgba(120,40,28,0.18)]`
        }`}
      >
        {today ? (
          <>
            {/* What the paper parts to show, and what the tile keeps showing once it is open. */}
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-[3px] rounded-[inherit] bg-cream-50 p-1.5 ring-[1.5px] ring-inset ring-coral-500">
              <span className="text-[9px] font-bold uppercase leading-none tracking-[0.14em] text-champagne-bronze">
                {last ? "Christmas Eve" : "Today"}
              </span>
              <span className="line-clamp-3 font-display text-[12.5px] font-medium italic leading-[1.1] text-coral-700">
                {tileLabel(door)}
              </span>
              <span className="text-[9px] font-bold uppercase leading-none tracking-[0.12em] text-ink">
                See offer <span aria-hidden="true">→</span>
              </span>
            </span>
            {wrapped && (
              <span className="adv-wrap absolute inset-0 overflow-hidden rounded-[inherit]">
                <span aria-hidden="true" className="adv-half adv-half-l" />
                <span aria-hidden="true" className="adv-half adv-half-r" />
                <Ribbons />
                <Bow className="adv-bow left-[calc(50%-24px)] top-[calc(50%-12px)] w-12" />
                <span className="adv-fade absolute left-1.5 top-1.5 z-[3] flex size-5 items-center justify-center rounded-full bg-cream font-display text-xs font-medium text-ink ring-1 ring-gold/75">
                  {door.day}
                </span>
                <span className="adv-fade absolute inset-x-0 bottom-1.5 z-[3] text-[9px] font-bold uppercase leading-none tracking-[0.1em] text-ink">
                  <span className="rounded bg-cream/95 px-1 py-0.5">Tap to open</span>
                </span>
              </span>
            )}
          </>
        ) : (
          <>
            <Ribbons />
            <span className="absolute left-1/2 top-1/2 z-[2] flex size-[30px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-cream font-display text-[15px] font-medium text-ink-soft shadow-[0_2px_4px_rgba(120,40,28,0.12)] ring-1 ring-gold/75">
              {door.day}
            </span>
            {last && (
              <span className="absolute inset-x-0 bottom-2 z-[2] text-[9px] font-bold uppercase leading-none tracking-[0.1em] text-ink">
                <span className="rounded bg-cream px-1.5 py-0.5">Christmas Eve</span>
              </span>
            )}
          </>
        )}
      </button>
      {wrapped && (
        <span aria-hidden="true" className="adv-dust">
          {DUST.map((p, i) => (
            <i
              key={i}
              className={p.star ? "adv-star" : undefined}
              style={{ "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, "--s": `${p.size}px`, "--d": `${p.delay}s` } as CSSProperties}
            />
          ))}
        </span>
      )}
      {/* The status line below the grid reads the message out. */}
      {note && <NoteBubble text={note} align={bubbleAlign} />}
    </li>
  );
}

export function AdventCalendar({ initialNow, thumbs }: { initialNow: number; thumbs: Thumbs }) {
  const now = useAdventNow(initialNow);
  const phase = adventPhase(now);
  const [opened, setOpened] = useState<number[]>([]);
  const [sheetDay, setSheetDay] = useState<number | null>(null);
  const [openingDay, setOpeningDay] = useState<number | null>(null);
  const [note, setNote] = useState<{ day: number; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Read after hydration so server and first client render match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpened(readOpened());
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (noteTimer.current) clearTimeout(noteTimer.current);
    };
  }, []);

  const ms = msUntilNextDoor(now);
  const today = todaysDoor(now);

  function openSheet(day: number) {
    setNote(null);
    setSheetDay(day);
    trackAdventDoor("open", day);
  }

  function onTap(door: Door) {
    const state = doorState(door.day, now);
    if (state === "locked") {
      // Name the door: "Opens Thursday 3 December" alone read as if the
      // whole calendar started on the 3rd.
      setNote({ day: door.day, text: `Door ${door.day} opens ${muDayLabel(door.day)}` });
      if (noteTimer.current) clearTimeout(noteTimer.current);
      noteTimer.current = setTimeout(() => setNote(null), NOTE_MS);
      return;
    }
    if (state !== "today") return;
    if (opened.includes(door.day)) {
      openSheet(door.day);
      return;
    }
    if (openingDay !== null) return;
    const finish = () => {
      const next = [...opened, door.day];
      setOpened(next);
      writeOpened(next);
      setOpeningDay(null);
      openSheet(door.day);
    };
    if (prefersReducedMotion()) {
      finish();
    } else {
      setOpeningDay(door.day);
      timer.current = setTimeout(finish, OPEN_MS);
    }
  }

  const sheetDoor = sheetDay ? doorOfDay(sheetDay) : null;
  const sheetToday = sheetDoor !== null && doorState(sheetDoor.day, now) === "today";
  const sheetThumbs = sheetDoor && thumbs.day === sheetDoor.day && sheetToday ? thumbs.items : [];
  // A happy-hour door ends at 10pm, not midnight: its own line already says so.
  const sheetEndsInMs = sheetDoor && sheetToday && sheetDoor.kind !== "happy-hour" ? ms : null;

  return (
    <div className="bg-cream">
      <div className="mx-auto w-full max-w-xl px-4 pb-14 pt-6 sm:max-w-3xl sm:pt-10">
        <p className="text-center text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft">
          <span aria-hidden="true" className="text-gold">★ </span>1–24 December
        </p>
        <h1 className="mt-2 text-center font-display text-[2rem] font-medium leading-[1.05] tracking-tight text-ink sm:text-5xl">
          24 Days of <em className="italic text-coral-700">Doll Up</em>
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-center text-sm leading-snug text-ink-soft">
          A new treat behind every door. Open today&apos;s before midnight.
        </p>

        {phase === "teaser" && ms !== null && (
          <p className="mx-auto mt-5 w-fit rounded-full bg-blush-200 px-4 py-2 text-sm text-ink">
            Door 1 opens in <span className="font-semibold">{formatCountdown(ms)}</span>
          </p>
        )}
        {phase === "running" && today && ms !== null && (
          <p className="mx-auto mt-4 flex w-fit items-center gap-1.5 rounded-full bg-cream-50 px-3.5 py-1.5 text-[13px] text-ink-soft ring-1 ring-inset ring-gold/60">
            <Sparkle className="size-2.5 flex-none" />
            <span>
              Door {today.day + 1} opens in <span className="font-semibold text-ink">{formatCountdown(ms)}</span>
            </span>
          </p>
        )}
        {phase === "ended" && (
          <p className="mx-auto mt-5 max-w-xs rounded-2xl bg-blush-200 px-4 py-3 text-center font-display text-lg text-ink">
            That&apos;s a wrap. See you next Christmas
          </p>
        )}

        <ol className="mt-6 grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-3" aria-label="Advent doors">
          {ADVENT.doors.map((door) => (
            <DoorTile
              key={door.day}
              door={door}
              state={phase === "ended" ? "past" : phase === "teaser" ? "locked" : doorState(door.day, now)}
              opened={opened.includes(door.day)}
              opening={openingDay === door.day}
              note={note?.day === door.day ? note.text : null}
              onTap={onTap}
            />
          ))}
        </ol>

        <p role="status" aria-live="polite" className="sr-only">
          {note?.text}
        </p>

        <section className="mx-auto mt-11 max-w-xl rounded-2xl border border-blush-200 bg-white p-5">
          <h2 className="font-display text-xl font-medium text-ink">
            How it <em className="italic text-coral-700">works</em>
          </h2>
          <ol className="mt-3 space-y-2 text-sm leading-snug text-ink-soft">
            <li>1. A new door opens every day at midnight.</li>
            <li>2. The offer comes off by itself when you order on the website that day.</li>
            <li>3. Door offers are for website orders, not Instagram DMs.</li>
          </ol>
        </section>
      </div>

      {sheetDoor && (
        <DoorSheet door={sheetDoor} thumbs={sheetThumbs} endsInMs={sheetEndsInMs} onClose={() => setSheetDay(null)} />
      )}
    </div>
  );
}
