"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Gift, LockKeyhole, RotateCcw, Sparkles } from "lucide-react";
import { ADVENT, adventNowMs, doorOfDay, doorState, happyHourState, msUntilNextDoor, todaysDoor } from "@/lib/advent";
import { readPreviewNow } from "@/components/advent/advent-preview-client";
import { countdownWords } from "@/lib/home-sections";
import styles from "./AdventSection.module.css";

const PARTICLES = [
  [-116, -112, -28], [-68, -154, 25], [4, -168, -18], [90, -142, 42], [135, -80, 15], [152, -5, 60],
  [126, 78, -38], [65, 115, 15], [-12, 132, 45], [-87, 108, -35], [-147, 38, 35], [-150, -42, -20],
];

// A 1 s clock (the countdown shows seconds). Same sources as useAdventNow:
// the server snapshot is the render time, the browser takes ?advent_preview=
// or the real (or dev fake) clock, so a cached page shows today's door.
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 1000);
  return () => clearInterval(timer);
}

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map((value) => String(value).padStart(2, "0"));
}

/**
 * Homepage advent gift box (wine + champagne), 1–24 Dec. The hero's
 * "Unwrap today’s door" button jumps here (#advent-calendar). Renders nothing
 * once the browser clock is outside the calendar.
 */
export function AdventSection({ initialNow }: { initialNow: number }) {
  const now = useSyncExternalStore(subscribe, () => Math.floor((readPreviewNow() ?? adventNowMs()) / 1000) * 1000, () => initialNow);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [openedDay, setOpenedDay] = useState<number | null>(null);
  const [openingDay, setOpeningDay] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offerRef = useRef<HTMLHeadingElement>(null);
  const giftDoorRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const resultId = useId();

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const today = todaysDoor(now);
  if (!today) return null;

  const door = doorOfDay(selectedDay ?? today.day);
  const state = doorState(door.day, now);
  const opened = openedDay === door.day;
  const opening = openingDay === door.day;
  const happyHour = happyHourState(door, now);
  const remaining = msUntilNextDoor(now);
  const time = remaining === null ? null : countdown(remaining);

  function reveal() {
    if (state === "locked" || opened || opening) return;
    setReplay((value) => value + 1);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bounds = stageRef.current?.getBoundingClientRect();
    if (bounds && (bounds.top < 120 || bounds.bottom > window.innerHeight - 80)) {
      stageRef.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "center" });
    }
    if (reducedMotion) {
      setOpenedDay(door.day);
      requestAnimationFrame(() => offerRef.current?.focus({ preventScroll: true }));
      return;
    }
    setOpeningDay(door.day);
    timerRef.current = setTimeout(() => {
      setOpeningDay(null);
      setOpenedDay(door.day);
      requestAnimationFrame(() => offerRef.current?.focus({ preventScroll: true }));
    }, 650);
  }

  function selectDoor(day: number) {
    if (timerRef.current) clearTimeout(timerRef.current);
    setSelectedDay(day);
    setOpenedDay(null);
    setOpeningDay(null);
  }

  const status = state === "past" ? "This treat has ended. Come back for today’s door."
    : state === "locked" ? `This door opens on ${door.day} December.`
    : happyHour === "later" ? "Tonight, 8–10pm · Mauritius time"
    : happyHour === "live" ? "Live until 10pm · Mauritius time"
    : happyHour === "over" ? "Happy hour has ended. A new treat opens at midnight."
    : "Website orders · Until midnight, Mauritius time";
  const canShop = state === "today" && happyHour !== "over" && happyHour !== "later";
  const firstMiniDay = Math.max(1, Math.min(today.day - 1, 20));
  const miniDays = Array.from({ length: 5 }, (_, index) => firstMiniDay + index);

  return (
    <section id="advent-calendar" tabIndex={-1} className={styles.section} aria-labelledby={`${resultId}-title`}>
      <div className={styles.ambientStars} aria-hidden="true"><i>✧</i><i>✦</i><i>✧</i><i>✦</i><i>✧</i></div>
      <div className={styles.content}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}><Sparkles size={15} aria-hidden /> 1–24 December · The Advent Calendar</p>
          <h2 id={`${resultId}-title`}>24 days.<br />A little <em>magic</em><br /> every day.</h2>
          <p className={styles.description}>A new day, a new little treat. Unwrap your daily Doll Up surprise as we count down to Christmas.</p>
          <div className={styles.actions}>
            {opened && canShop ? <Link className={styles.primaryAction} href={door.href}>Shop today’s offer</Link> : <button type="button" onClick={reveal} className={styles.primaryAction} disabled={opening || state === "locked" || opened}>{opening ? "Unwrapping your surprise…" : opened ? "Door revealed" : state === "locked" ? `Opens ${door.day} December` : `Unwrap door ${door.day}`}</button>}
            <Link href={ADVENT.path} className={styles.calendarLink}>Explore all 24 doors</Link>
            {opened && <button type="button" className={styles.replay} onClick={() => { setOpenedDay(null); setOpeningDay(null); requestAnimationFrame(() => giftDoorRef.current?.focus({ preventScroll: true })); }}><RotateCcw size={14} aria-hidden /> Wrap it again</button>}
          </div>
          {time && <div className={styles.countdown}>
            <p>{`Door ${today.day + 1} opens in`}<span className="sr-only">{` ${countdownWords(Number(time[0]), Number(time[1]))}`}</span></p>
            <div aria-hidden="true">{time.map((value, index) => <span key={index}><b>{value}</b><small>{["hours", "minutes", "seconds"][index]}</small></span>)}</div>
          </div>}
        </div>

        <div className={styles.calendarVisual}>
          <div className={styles.visualLabel}><span>{state === "today" ? "Today’s little surprise" : state === "past" ? "A look behind the door" : "Something lovely is coming"}</span><span>DEC {String(door.day).padStart(2, "0")}</span></div>
          <div ref={stageRef} className={`${styles.giftStage} ${opening ? styles.untying : ""} ${opened ? styles.opened : ""}`}>
            <span className={styles.stageOrbit} aria-hidden="true" />
            <div className={styles.giftBox}>
              <div id={resultId} className={styles.giftInside} aria-hidden={!opened}>
                <Sparkles size={25} strokeWidth={1.2} aria-hidden />
                <p>Door {door.day} · Unwrapped</p>
                <h3 ref={offerRef} tabIndex={-1}>{door.label}</h3>
                <span>{status}</span>
              </div>
              <span className={styles.doorBack} aria-hidden="true" />
              <button ref={giftDoorRef} type="button" onClick={reveal} className={styles.giftDoor} aria-label={`Open Advent door ${door.day}${state === "today" ? ", today’s surprise" : ""}`} aria-expanded={opened} aria-controls={resultId} disabled={opening || state === "locked" || opened}>
                <span className={styles.ribbonVertical} aria-hidden="true" />
                <span className={styles.ribbonHorizontal} aria-hidden="true" />
                <span className={styles.bow} aria-hidden="true"><i /><i /><b /></span>
                <span className={styles.doorDate}>December</span>
                <span className={styles.doorNumber}>{String(door.day).padStart(2, "0")}</span>
                <span className={styles.doorInstruction}>{state === "locked" ? <LockKeyhole size={15} aria-hidden /> : <Gift size={16} strokeWidth={1.2} aria-hidden />}{state === "locked" ? "A surprise awaits" : "Tap to unwrap"}</span>
                <span className={styles.doorStars} aria-hidden="true">✧</span>
              </button>
            </div>
            {opened && <div key={replay} className={styles.burst} aria-hidden="true">{PARTICLES.map(([x, y, rotation], index) => <i key={index} style={{ "--x": `${x}px`, "--y": `${y}px`, "--rotation": `${rotation}deg`, "--delay": `${index * 14}ms` } as CSSProperties}>{index % 3 === 0 ? "✧" : "✦"}</i>)}</div>}
          </div>
          <p className={styles.offerNote} aria-live="polite">{opened ? state === "past" ? "A little look back. This past offer is no longer available." : door.detail : state === "today" ? "A little ribbon. A little magic. A treat just for you." : status}</p>
          <div className={styles.miniDoors} role="group" aria-label="Advent days">
            {miniDays.map((day) => {
              const dayState = doorState(day, now);
              return <button key={day} type="button" onClick={() => selectDoor(day)} disabled={dayState === "locked"} aria-label={`Door ${day}${dayState === "locked" ? `, opens ${day} December` : dayState === "today" ? ", today" : ", past offer"}`} aria-pressed={door.day === day} className={dayState === "today" ? styles.todayMini : ""}><span>{String(day).padStart(2, "0")}</span><small>{dayState === "locked" ? <LockKeyhole size={12} aria-hidden /> : dayState === "today" ? "Today" : "Past"}</small></button>;
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
