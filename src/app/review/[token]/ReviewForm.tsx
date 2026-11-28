"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { login, logout, refreshCustomer, register, requestPasswordReset, useCustomer } from "@/lib/auth-client";
import { authErrorKind, isProfileMissingError } from "@/lib/auth-errors";
import { balanceLine, formatInt } from "@/lib/loyalty-rules";
import {
  submitReview,
  uploadReviewPhoto,
  type PublicItem,
  type PublicReviewRequest,
  type SubmitResult,
} from "@/lib/review-client";
import { resizeToJpeg } from "@/lib/review-photo";
import { saveReviewReturn } from "@/lib/review-return";
import {
  pointsLine,
  REVIEW_MAX_PHOTOS,
  REVIEW_MIN_WORDS,
  REVIEW_PHOTO_POINTS,
  reviewCapError,
  submitPlan,
  wordsPoints,
  type ReviewKind,
} from "@/lib/review-points";

// ---------------------------------------------------------------------------
// Wording Rahvi still signs off: the line right above Send. Sending the review
// is the consent, so the submit body carries consent_website/stories = true.
// ---------------------------------------------------------------------------

const SHARE_CONSENT_LINE: Record<ReviewKind, string> = {
  photo:
    "By sending your review, you agree that Doll Up can show your photos and words, with your first name and last initial, on our website and Instagram. Changed your mind? Message us and we'll take it down.",
  words:
    "By sending your review, you agree that Doll Up can show your words, with your first name and last initial, on our website and Instagram. Changed your mind? Message us and we'll take it down.",
  private:
    'By sending your review, you agree that Doll Up can show your words on our website and Instagram as "Verified buyer". Changed your mind? Message us and we\'ll take it down.',
};

const FACEBOOK_REVIEWS_URL = "https://www.facebook.com/dollupboutique/reviews";
const PHOTO_DECODE_ERROR = "Please choose a JPG or PNG photo.";
const ACCOUNT_EXISTS_NOTICE = "You already have an account with this email. Welcome back, enter your password.";
const ALREADY_IN = "This review is already in";
const EXPIRED_PREFIX = "This link has expired";
const GOOGLE_ACCOUNT_ERROR =
  "This email is linked to Google sign-in. Log in with Google on dollupboutique.com, then open this link again.";
const RESET_SENT = "Check your email for a link to set a new password, then come back to this page and log in.";
const RESET_NEEDS_EMAIL = 'Type your email above, then tap "Forgot password?" again.';

export type ReviewContact = { instagramUrl: string; whatsappUrl: string };

type Props = {
  token: string;
  request: PublicReviewRequest;
  /** Doll Rewards redeem minimum, for the balance line on the thank-you screen. */
  minRedeem: number;
  contact: ReviewContact;
};

type ProductItem = Extract<PublicItem, { type: "product" }>;
/** Her picked photo, already resized: `url` is a blob: URL of `blob` for the preview. */
type Photo = { url: string; blob: Blob };

function errorMessage(err: unknown): string {
  if (isProfileMissingError(err)) return GOOGLE_ACCOUNT_ERROR;
  const status = (err as { status?: number } | null)?.status;
  if (status === 401) return "Please log in again, then send your review.";
  if (err instanceof Error && err.message) {
    // fetch() itself failing (offline, blocked) throws a TypeError.
    if (!status && err instanceof TypeError) return "We couldn't reach Doll Up. Check your connection and try again.";
    return err.message;
  }
  return "Something went wrong. Please try again.";
}

function isEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

// ---------------------------------------------------------------------------
// Form state and the Send flow
// ---------------------------------------------------------------------------

function useReviewForm(token: string, request: PublicReviewRequest) {
  const auth = useCustomer();
  const customer = auth.customer;

  const products = request.items.filter(
    (i): i is ProductItem => i.type === "product" && i.photo_allowed && request.kind === "photo",
  );
  const others = request.items.flatMap((i) => {
    if (i.type === "discreet") return ["Discreet item"];
    if (i.type === "other") return ["Other item"];
    if (!i.photo_allowed || request.kind !== "photo") return [i.title];
    return [];
  });

  const [photos, setPhotos] = useState<Record<string, Photo>>({});
  const [preparing, setPreparing] = useState<Record<string, boolean>>({});
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({});
  const [words, setWords] = useState("");
  const [mode, setMode] = useState<"register" | "login">("register");
  const [notice, setNotice] = useState<string | null>(null);
  const [reset, setReset] = useState<"idle" | "sending" | "sent">("idle");
  const [firstName, setFirstName] = useState(request.first_name ?? "");
  const [lastName, setLastName] = useState(request.last_name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phase, setPhase] = useState<"form" | "sending" | "done" | "used" | "expired">("form");
  // Mirrors phase === "sending" synchronously, so a second tap in the same
  // tick, or a stray photo/log-out event, can't slip in while a send runs.
  const sendingRef = useRef(false);
  function goPhase(next: typeof phase) {
    sendingRef.current = next === "sending";
    setPhase(next);
  }
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);

  // Keys of photos already uploaded, per product, tied to the photo they came
  // from. A retry after a failed send skips them; a changed photo uploads again.
  const uploaded = useRef<Record<string, { url: string; key: string }>>({});

  // Object URLs made from picked files, revoked when replaced or on unmount.
  const created = useRef(new Set<string>());
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    const urls = created.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  function dropUrl(url: string | undefined) {
    if (url && created.current.has(url)) {
      URL.revokeObjectURL(url);
      created.current.delete(url);
    }
  }

  function setFlag<T>(set: (fn: (prev: Record<string, T>) => Record<string, T>) => void, id: string, value: T | null) {
    set((prev) => {
      const next = { ...prev };
      if (value === null) delete next[id];
      else next[id] = value;
      return next;
    });
  }

  async function pickPhoto(productId: string, file: File) {
    if (sendingRef.current) return;
    setFlag(setPhotoErrors, productId, null);
    setFlag(setPreparing, productId, true);
    try {
      const blob = await resizeToJpeg(file, 1600);
      const url = URL.createObjectURL(blob);
      created.current.add(url);
      dropUrl(photosRef.current[productId]?.url);
      setPhotos((prev) => ({ ...prev, [productId]: { url, blob } }));
    } catch {
      setFlag(setPhotoErrors, productId, PHOTO_DECODE_ERROR);
    } finally {
      setFlag(setPreparing, productId, null);
    }
  }

  function removePhoto(productId: string) {
    if (sendingRef.current) return;
    dropUrl(photos[productId]?.url);
    setFlag(setPhotos, productId, null);
  }

  const photoCount = products.filter((p) => photos[p.product_id]).length;
  const wordsTrim = words.trim();
  const hasWords = wordsTrim.length >= REVIEW_MIN_WORDS;
  const points = pointsLine(request.kind, hasWords, photoCount);
  const signedIn = auth.status === "ready" && customer !== null;

  function validate(): string | null {
    if (Object.keys(preparing).length) return "Your photo is still loading. One moment, then send.";
    const cap = reviewCapError(photoCount, wordsTrim.length);
    if (cap) return cap;
    if (wordsTrim && !hasWords) return `Please write at least ${REVIEW_MIN_WORDS} characters.`;
    if (request.kind === "photo") {
      if (!hasWords && photoCount === 0) return "Add a photo of you wearing it, or write a few words.";
    } else if (!hasWords) {
      return `Please write at least ${REVIEW_MIN_WORDS} characters.`;
    }
    if (signedIn) return null;
    if (mode === "login") {
      if (!email.trim() || !password) return "Please enter your email and password.";
      return null;
    }
    if (!firstName.trim()) return "Please add your first name.";
    if (!isEmail(email.trim())) return "Please enter a valid email.";
    if (password.length < 8) return "Password must be at least 8 characters.";
    return null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (sendingRef.current || auth.status !== "ready") return;
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    goPhase("sending");
    const cleanEmail = email.trim();
    try {
      for (const step of submitPlan({ signedIn, mode })) {
        if (step === "register") {
          try {
            await register({ email: cleanEmail, password, firstName: firstName.trim(), lastName: lastName.trim() });
          } catch (err) {
            if (authErrorKind(err) !== "account-exists") throw err;
            setMode("login");
            setPassword("");
            setNotice(ACCOUNT_EXISTS_NOTICE);
            goPhase("form");
            return;
          }
        } else if (step === "login") {
          try {
            await login(cleanEmail, password);
          } catch (err) {
            if (authErrorKind(err) !== "invalid-credentials") throw err;
            setError("That email and password don't match.");
            goPhase("form");
            return;
          }
        } else if (step === "upload") {
          for (const p of products) {
            const photo = photos[p.product_id];
            if (!photo || uploaded.current[p.product_id]?.url === photo.url) continue;
            const key = await uploadReviewPhoto(token, p.product_id, photo.blob);
            uploaded.current[p.product_id] = { url: photo.url, key };
          }
        } else {
          const sent = products.flatMap((p) => {
            const done = uploaded.current[p.product_id];
            return photos[p.product_id] && done?.url === photos[p.product_id].url
              ? [{ product_id: p.product_id, photo_key: done.key }]
              : [];
          });
          const res = await submitReview(token, {
            words: wordsTrim || null,
            photos: sent,
            consent_website: true,
            consent_stories: true,
          });
          setResult(res);
          goPhase("done");
          window.scrollTo({ top: 0 });
        }
      }
    } catch (err) {
      const msg = errorMessage(err);
      if (msg === ALREADY_IN) {
        goPhase("used");
        window.scrollTo({ top: 0 });
        return;
      }
      if (msg.startsWith(EXPIRED_PREFIX)) {
        goPhase("expired");
        window.scrollTo({ top: 0 });
        return;
      }
      if ((err as { status?: number } | null)?.status === 401) {
        // The session is gone: show the account fields again.
        setMode("login");
        await refreshCustomer();
      }
      setError(msg);
      goPhase("form");
    }
  }

  async function onLogout() {
    if (sendingRef.current) return;
    await logout();
    setMode("register");
    setNotice(null);
  }

  // "Forgot password?": the reset email goes to the email she typed and this
  // page stays open. The review link is remembered (2 h), so /reset-password
  // sends her back here through /login if she opens the email elsewhere.
  async function onForgotPassword() {
    if (sendingRef.current || reset === "sending") return;
    const clean = email.trim();
    if (!isEmail(clean)) {
      setError(RESET_NEEDS_EMAIL);
      return;
    }
    setError(null);
    saveReviewReturn(window.location.pathname);
    setReset("sending");
    try {
      await requestPasswordReset(clean);
    } catch (err) {
      // Same as /forgot-password: say "check your email" either way, so the
      // page never reveals whether the email has an account.
      console.warn("resetPassword error:", err);
    }
    setReset("sent");
  }

  return {
    request,
    products,
    others,
    photos,
    preparing,
    photoErrors,
    pickPhoto,
    removePhoto,
    photoCount,
    photosFull: photoCount >= REVIEW_MAX_PHOTOS,
    words,
    setWords,
    wordsTrim,
    hasWords,
    wordsLeft: Math.max(0, REVIEW_MIN_WORDS - wordsTrim.length),
    points,
    auth,
    signedIn,
    onLogout,
    onForgotPassword,
    reset,
    mode,
    setMode: (m: "register" | "login") => {
      setMode(m);
      setNotice(null);
      setReset("idle");
    },
    notice,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    email,
    setEmail,
    password,
    setPassword,
    phase,
    error,
    result,
    onSubmit,
  };
}

type FormState = ReturnType<typeof useReviewForm>;

function greetingName(r: PublicReviewRequest) {
  return r.first_name ? `Hi ${r.first_name}, ` : "Hi, ";
}

// ---------------------------------------------------------------------------
// Small shared pieces
// ---------------------------------------------------------------------------

function CameraIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function CheckIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

/** Thin gold line with a small diamond in the middle. */
function GoldRule({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`relative block h-px bg-champagne-gold/70 after:absolute after:left-1/2 after:top-[-3px] after:h-[7px] after:w-[7px] after:-translate-x-1/2 after:rotate-45 after:border after:border-champagne-gold after:bg-cream after:content-[''] ${className}`}
    />
  );
}

function Thumb({ product, sizes, className = "" }: { product: ProductItem; sizes: string; className?: string }) {
  return (
    <span className={`block overflow-hidden bg-blush-100 ${className}`}>
      {product.thumbnail ? (
        <Image src={product.thumbnail} alt={product.title} fill sizes={sizes} className="object-cover object-top" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center font-display text-lg italic text-champagne-bronze">DU</span>
      )}
    </span>
  );
}

function HerPhoto({ src, className = "" }: { src: string; className?: string }) {
  // A blob: URL from the file picker, so next/image's loader can't serve it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Your photo" className={`h-full w-full object-cover object-top ${className}`} />;
}

/** A label wrapping a hidden camera/gallery file input. */
function PhotoInput({
  onPick,
  disabled,
  className,
  children,
  label,
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  className: string;
  children: ReactNode;
  label: string;
}) {
  return (
    <label className={`${className} ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      {children}
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function OtherItems({ s, className = "" }: { s: FormState; className?: string }) {
  if (!s.others.length) return null;
  const lead = s.products.length ? "Also in this order" : "In this order";
  return (
    <p className={`text-[12px] text-ink-muted ${className}`}>
      {lead}: {s.others.join(", ")}
      {s.request.kind === "photo" ? " (no photo needed)" : ""}
    </p>
  );
}

const FIELD =
  "w-full rounded-lg border-[1.5px] border-blush-400 bg-white px-3 py-2.5 text-base text-ink outline-none focus:border-coral-500 disabled:opacity-60";
const LABEL = "mb-1.5 block text-[12px] font-semibold text-ink";
const LINK =
  "font-semibold text-ink underline decoration-champagne-gold underline-offset-[3px] disabled:cursor-not-allowed disabled:opacity-50";

function Field({
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  hint,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  hint?: string;
}) {
  const hintId = useId();
  return (
    <div className="min-w-0">
      <label className="block">
        <span className={LABEL}>{label}</span>
        <input
          type={type}
          value={value}
          autoComplete={autoComplete}
          aria-describedby={hint ? hintId : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={FIELD}
        />
      </label>
      {hint && (
        <p id={hintId} className="mt-1 text-[11px] text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function AccountFields({ s }: { s: FormState }) {
  if (s.auth.status === "loading") {
    return <p className="py-2 text-[14px] text-ink-muted">Checking your account…</p>;
  }
  if (s.signedIn) {
    return (
      <div className="space-y-1.5">
        <p className="text-[14px] text-ink-soft">
          Your points go to <span className="font-semibold text-ink">{s.auth.customer?.email}</span>
        </p>
        <p className="text-[13px] text-ink-muted">
          Not you?{" "}
          <button type="button" onClick={s.onLogout} className={LINK}>
            Log out
          </button>
        </p>
      </div>
    );
  }
  if (s.mode === "login") {
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-ink-soft">{s.notice ?? "Welcome back. Log in and your points go to your account."}</p>
        <Field label="Email" type="email" autoComplete="email" value={s.email} onChange={s.setEmail} />
        <Field label="Password" type="password" autoComplete="current-password" value={s.password} onChange={s.setPassword} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-muted">
          {/* Sends the reset email from here, so this page (her photos and
              words) stays open; no new tab to lose in an in-app browser. */}
          <button type="button" onClick={s.onForgotPassword} disabled={s.reset === "sending"} className={LINK}>
            {s.reset === "sending" ? "Sending…" : "Forgot password?"}
          </button>
          <button type="button" onClick={() => s.setMode("register")} className={LINK}>
            New here? Create an account
          </button>
        </div>
        {s.reset === "sent" && (
          <p role="status" className="rounded-xl border border-champagne-gold/50 bg-champagne-50 px-3.5 py-3 text-[13px] leading-snug text-ink">
            {RESET_SENT}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" autoComplete="given-name" value={s.firstName} onChange={s.setFirstName} />
        <Field label="Last name" autoComplete="family-name" value={s.lastName} onChange={s.setLastName} />
      </div>
      <Field label="Email" type="email" autoComplete="email" value={s.email} onChange={s.setEmail} />
      <Field
        label="Password"
        type="password"
        autoComplete="new-password"
        value={s.password}
        onChange={s.setPassword}
        hint="At least 8 characters"
      />
      <p className="text-[13px] text-ink-muted">
        Already have an account?{" "}
        <button type="button" onClick={() => s.setMode("login")} className={LINK}>
          Log in
        </button>
      </p>
    </div>
  );
}

function WordsHint({ s }: { s: FormState }) {
  return (
    <p className="mt-1.5 text-[12px] text-ink-muted">
      {s.hasWords ? (
        <span className="inline-flex items-center gap-1 text-ink-soft">
          <CheckIcon className="h-3 w-3 text-champagne-bronze" /> Thank you, that&apos;s plenty
        </span>
      ) : (
        `At least ${REVIEW_MIN_WORDS} characters${s.wordsTrim ? ` · ${s.wordsLeft} to go` : ""}`
      )}
    </p>
  );
}

const SUBMIT =
  "w-full rounded-full bg-ink px-6 py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-cream transition-colors duration-300 hover:bg-wine-900 disabled:cursor-wait disabled:opacity-70";
const BUTTON_OUTLINE =
  "inline-flex w-full items-center justify-center rounded-full border border-ink px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.16em] text-ink transition-colors duration-300 hover:bg-ink hover:text-cream";

function SectionHead({ index, title, aside, className = "" }: { index: string; title: string; aside?: string; className?: string }) {
  return (
    <div className={`flex items-baseline gap-2.5 ${className}`}>
      <span className="font-display text-[14px] italic text-champagne-bronze">{index}</span>
      <h2 className="font-display text-[22px] leading-tight text-ink">{title}</h2>
      {aside && (
        <span className="ml-auto shrink-0 text-[10px] font-bold uppercase tracking-[0.16em] text-champagne-bronze">{aside}</span>
      )}
    </div>
  );
}

function Kicker() {
  return <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-champagne-bronze">✦ Doll Rewards · Your review</p>;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-cream px-4 pb-16 pt-8">
      <div className="mx-auto max-w-[520px]">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One card per product, stacked (layout 1, picked 30 Nov)
// ---------------------------------------------------------------------------

function StackedCard({ s, product }: { s: FormState; product: ProductItem }) {
  const photo = s.photos[product.product_id];
  const busy = Boolean(s.preparing[product.product_id]);
  const photoError = s.photoErrors[product.product_id];
  return (
    <div className="rounded-2xl border border-blush-300 bg-white p-4 shadow-[0_6px_20px_rgba(198,74,54,0.05)]">
      <div className="flex items-center gap-3.5">
        <Thumb product={product} sizes="56px" className="relative h-[72px] w-[54px] shrink-0 rounded-t-full rounded-b-lg" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[17px] leading-snug text-ink">{product.title}</p>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            {photo
              ? `Photo added · +${REVIEW_PHOTO_POINTS} once we've checked it`
              : `+${REVIEW_PHOTO_POINTS} points for a photo of you in it`}
          </p>
        </div>
        {photo && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-cream">
            <CheckIcon />
          </span>
        )}
      </div>

      {photo ? (
        <div className="relative mt-4 h-[248px] overflow-hidden rounded-xl">
          <HerPhoto src={photo.url} />
          <div className="absolute inset-x-0 bottom-0 flex justify-end gap-2 bg-gradient-to-t from-ink/45 to-transparent p-3 pt-10">
            <PhotoInput
              label={`Change the photo for ${product.title}`}
              onPick={(f) => s.pickPhoto(product.product_id, f)}
              disabled={busy || s.phase === "sending"}
              className="rounded-full bg-cream px-3.5 py-1.5 text-[12px] font-semibold text-ink"
            >
              {busy ? "Loading…" : "Change photo"}
            </PhotoInput>
            <button
              type="button"
              onClick={() => s.removePhoto(product.product_id)}
              className="rounded-full border border-cream/80 px-3.5 py-1.5 text-[12px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <PhotoInput
          label={`Add a photo of you wearing ${product.title}`}
          onPick={(f) => s.pickPhoto(product.product_id, f)}
          disabled={s.photosFull || busy || s.phase === "sending"}
          className="mt-4 flex h-[118px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-champagne-gold bg-champagne-50/60 text-center transition-colors duration-300 hover:bg-champagne-50 focus-within:ring-2 focus-within:ring-coral-500/40"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink ring-1 ring-champagne-gold/60">
            <CameraIcon />
          </span>
          <span className="text-[14px] font-semibold text-ink">{busy ? "Preparing your photo…" : "Add a photo of you wearing it"}</span>
          <span className="-mt-1 text-[11px] text-ink-muted">Take one now or choose from your gallery</span>
        </PhotoInput>
      )}
      {photoError && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-coral-700">
          {photoError}
        </p>
      )}
    </div>
  );
}

function ReviewFormView({ s }: { s: FormState }) {
  const r = s.request;
  let n = 0;
  const next = () => String(++n).padStart(2, "0");
  const sending = s.phase === "sending";
  const intro =
    r.kind === "photo"
      ? "Add a photo of you wearing each piece and a few words. Every honest review earns points, good or bad."
      : "Tell us in a few words how you like it. Every honest review earns points, good or bad.";

  return (
    <div className="bg-cream px-4 pb-16 pt-8">
      <form onSubmit={s.onSubmit} noValidate className="mx-auto max-w-[520px]">
        {/* Locked while sending: what she sees is what gets sent. A disabled
            fieldset disables every input, textarea and button inside it,
            including the label-wrapped file inputs and "Log out". */}
        <fieldset disabled={sending} aria-busy={sending} className="m-0 min-w-0 border-0 p-0">
          <Kicker />
          <h1 className="mt-3 font-display text-[31px] leading-[1.1] text-ink">
            {greetingName(r)}how do you like your <em className="italic text-coral-500">order #{r.display_id}?</em>
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">{intro}</p>
          <GoldRule className="my-7" />

          {s.products.length > 0 && (
            <>
              <SectionHead index={next()} title="Your pieces" aside={`+${REVIEW_PHOTO_POINTS} per photo`} />
              <div className="mt-4 space-y-4">
                {s.products.map((p) => (
                  <StackedCard key={p.product_id} s={s} product={p} />
                ))}
              </div>
            </>
          )}
          <OtherItems s={s} className={s.products.length ? "mt-3" : "mb-6"} />

          <SectionHead
            index={next()}
            title="A few words"
            aside={`+${wordsPoints(r.kind)}`}
            className={s.products.length ? "mt-10" : ""}
          />
          <textarea
            value={s.words}
            onChange={(e) => s.setWords(e.target.value)}
            rows={4}
            placeholder={r.kind === "private" ? "How do you like it?" : "How does it fit? How did you feel wearing it?"}
            aria-label="A few words about your order"
            className="mt-4 w-full resize-none rounded-xl border-[1.5px] border-blush-400 bg-white px-3.5 py-3 text-base leading-relaxed text-ink outline-none placeholder:text-ink-muted/70 focus:border-coral-500 disabled:opacity-60"
          />
          <WordsHint s={s} />

          <div className="mt-6 flex items-start gap-3 rounded-xl border border-champagne-gold/50 bg-champagne-50 px-4 py-3.5" aria-live="polite">
            <span aria-hidden className="mt-0.5 font-display text-[18px] leading-none text-champagne-bronze">✦</span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-champagne-bronze">Your points</p>
              <p className="mt-1 text-[14px] font-medium leading-snug text-ink">{s.points.text}</p>
            </div>
          </div>

          <SectionHead index={next()} title="Your Doll Up account" className="mt-10" />
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
            Your points are saved here. Spend them on your next website order.
          </p>
          <div className="mt-4 rounded-2xl border border-blush-300 bg-white p-4">
            <AccountFields s={s} />
          </div>

          <p className="mt-8 text-[12px] leading-relaxed text-ink-muted">{SHARE_CONSENT_LINE[r.kind]}</p>
          {s.error && (
            <p role="alert" className="mt-4 rounded-xl border border-coral-500 bg-blush-100 px-4 py-3 text-[13px] font-medium text-coral-700">
              {s.error}
            </p>
          )}
          <button type="submit" disabled={sending || s.auth.status !== "ready"} className={`${SUBMIT} mt-4`}>
            {sending ? "Sending…" : "Send my review"}
          </button>
          {r.kind === "photo" && (
            <p className="mt-3 text-center text-[12px] leading-relaxed text-ink-muted">
              Photo points land once our team has checked your photo, usually the same day.
            </p>
          )}
        </fieldset>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Thank-you screen
// ---------------------------------------------------------------------------

function ThankYou({ s, minRedeem }: { s: FormState; minRedeem: number }) {
  const [copied, setCopied] = useState(false);
  const res = s.result;
  if (!res) return null;
  const balance = res.balance + (res.welcome_pending ? res.welcome_bonus : 0);

  function copyWords() {
    if (!s.wordsTrim || !navigator.clipboard) return;
    // Not awaited: the link opens Facebook straight away, the copy finishes meanwhile.
    navigator.clipboard.writeText(s.wordsTrim).then(
      () => setCopied(true),
      () => {},
    );
  }

  return (
    <Shell>
      <Kicker />
      <h1 className="mt-3 font-display text-[36px] leading-[1.1] text-ink">
        Thank <em className="italic text-coral-500">you!</em>
      </h1>
      <GoldRule className="my-7" />

      <div className="rounded-2xl border border-champagne-gold/50 bg-champagne-50 px-5 py-5" aria-live="polite">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-champagne-bronze">Your points</p>
        <ul className="mt-2 space-y-1.5 text-[15px] leading-snug text-ink">
          {res.points_now > 0 && <li>+{formatInt(res.points_now)} points added to your account</li>}
          {res.points_pending > 0 && (
            <li>
              +{formatInt(res.points_pending)} points once we&apos;ve checked your{" "}
              {res.points_pending > REVIEW_PHOTO_POINTS ? "photos" : "photo"}, usually the same day
            </li>
          )}
        </ul>
        <div className="mt-4 border-t border-champagne-gold/40 pt-4">
          <p className="font-display text-[22px] leading-tight text-ink">Your balance: {formatInt(balance)} points</p>
          <p className="mt-1 text-[14px] text-ink-soft">{balanceLine(balance, minRedeem)}</p>
          {res.welcome_pending && (
            <p className="mt-1 text-[12px] text-ink-muted">Includes your {formatInt(res.welcome_bonus)} welcome points.</p>
          )}
        </div>
      </div>

      <Link href="/shop" className={`${SUBMIT} mt-8 block text-center`}>
        Shop
      </Link>

      <GoldRule className="my-10" />
      <div className="text-center">
        <p className="font-display text-[20px] text-ink">Love Doll Up?</p>
        <a
          href={FACEBOOK_REVIEWS_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={copyWords}
          className={`${BUTTON_OUTLINE} mt-4`}
        >
          Recommend us on Facebook
        </a>
        {copied && (
          <p className="mt-2 text-[12px] text-ink-muted">Your words are copied. Paste them into your recommendation.</p>
        )}
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Link used / expired (server render, or after a send the backend refused)
// ---------------------------------------------------------------------------

export function ReviewMessage({ state, contact }: { state: "used" | "expired"; contact: ReviewContact }) {
  if (state === "used") {
    return (
      <Shell>
        <Kicker />
        <h1 className="mt-3 font-display text-[31px] leading-[1.1] text-ink">
          Thank you, your review <em className="italic text-coral-500">is in</em>
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">Your points are on your Doll Up account.</p>
        <GoldRule className="my-7" />
        <Link href="/account" className={`${SUBMIT} block text-center`}>
          Go to my account
        </Link>
      </Shell>
    );
  }
  return (
    <Shell>
      <Kicker />
      <h1 className="mt-3 font-display text-[31px] leading-[1.1] text-ink">This link has expired.</h1>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
        Message us on Instagram or WhatsApp and we&apos;ll send a new one.
      </p>
      <GoldRule className="my-7" />
      <div className="grid grid-cols-2 gap-3">
        <a href={contact.instagramUrl} target="_blank" rel="noopener noreferrer" className={BUTTON_OUTLINE}>
          Instagram
        </a>
        <a href={contact.whatsappUrl} target="_blank" rel="noopener noreferrer" className={BUTTON_OUTLINE}>
          WhatsApp
        </a>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------------------

export function ReviewForm({ token, request, minRedeem, contact }: Props) {
  const s = useReviewForm(token, request);
  if (s.phase === "done") return <ThankYou s={s} minRedeem={minRedeem} />;
  if (s.phase === "used" || s.phase === "expired") return <ReviewMessage state={s.phase} contact={contact} />;
  return <ReviewFormView s={s} />;
}
