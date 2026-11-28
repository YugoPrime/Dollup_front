// Review page rules: the live points line and the steps Send runs. Pure (no
// "use client"), so review-points.test.ts runs it in plain Node. The amounts
// mirror the backend's review module (spec §1); the backend decides what is
// actually credited.

export type ReviewKind = "photo" | "words" | "private";

export const REVIEW_MIN_WORDS = 15;
export const REVIEW_MAX_PHOTOS = 5;
/** Longest review the backend takes (after trimming). */
export const REVIEW_MAX_WORDS = 2000;
export const REVIEW_PHOTO_POINTS = 25;
/** Words points in a photo order. */
export const REVIEW_WORDS_POINTS_WITH_PHOTOS = 25;
/** Words points in a words or private order (no photos allowed). */
export const REVIEW_WORDS_POINTS_ONLY = 50;

export function wordsPoints(kind: ReviewKind): number {
  return kind === "photo" ? REVIEW_WORDS_POINTS_WITH_PHOTOS : REVIEW_WORDS_POINTS_ONLY;
}

/**
 * Points for what she has added so far: words points land now, photo points
 * once staff have checked each photo.
 */
export function pointsLine(
  kind: ReviewKind,
  hasWords: boolean,
  photoCount: number,
): { now: number; pending: number; text: string } {
  const words = wordsPoints(kind);
  if (kind !== "photo") {
    return hasWords
      ? { now: words, pending: 0, text: `+${words} for your words now` }
      : { now: 0, pending: 0, text: `Write a few words to earn ${words} points` };
  }
  const n = Math.max(0, Math.min(photoCount, REVIEW_MAX_PHOTOS));
  const now = hasWords ? words : 0;
  const pending = n * REVIEW_PHOTO_POINTS;
  const parts: string[] = [];
  if (hasWords) parts.push(`+${now} for your words now`);
  if (n > 0) {
    const what = n === 1 ? "photo" : `${n} photos`;
    parts.push(`+${pending} for your ${what} once we've checked ${n === 1 ? "it" : "them"}`);
  }
  return {
    now,
    pending,
    text: parts.length ? parts.join(" · ") : "Add a photo or a few words to earn points",
  };
}

/** The backend's caps, checked before sending; same messages as the backend. */
export function reviewCapError(photoCount: number, wordsLength: number): string | null {
  if (photoCount > REVIEW_MAX_PHOTOS) return `You can add up to ${REVIEW_MAX_PHOTOS} photos.`;
  if (wordsLength > REVIEW_MAX_WORDS) return `Please keep your review under ${REVIEW_MAX_WORDS} characters.`;
  return null;
}

export type SubmitStep = "register" | "login" | "upload" | "submit";

/**
 * What Send runs, in order. Signed in (or signed in by an earlier try that
 * failed later) skips the account step.
 */
export function submitPlan(a: { signedIn: boolean; mode: "register" | "login" }): SubmitStep[] {
  return a.signedIn ? ["upload", "submit"] : [a.mode, "upload", "submit"];
}
