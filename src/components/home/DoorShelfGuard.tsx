"use client";

import type { ReactNode } from "react";
import { useAdventNow } from "@/components/advent/useAdventNow";
import { shelfVisible } from "@/lib/home-sections";

/**
 * Hides the server-rendered door row once the browser clock is past the door
 * it was rendered for (a cached page across midnight, or after 24 Dec).
 */
export function DoorShelfGuard({ day, initialNow, children }: { day: number; initialNow: number; children: ReactNode }) {
  const now = useAdventNow(initialNow);
  return shelfVisible(day, now) ? children : null;
}
