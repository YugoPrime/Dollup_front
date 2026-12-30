// src/lib/checkout.ts
import type { HttpTypes } from "@medusajs/types";

export const DM_DELIVERY_METHODS = [
  "Pick Up",
  "Home Delivery",
  "Postage",
  "Express Postage",
  "Rodrigues Postage",
] as const;
export type DmDeliveryMethod = (typeof DM_DELIVERY_METHODS)[number];

export const HOME_DELIVERY_FREE_THRESHOLD_MUR = 1500;

// Free-over-Rs.1500 applies to the Home/Office Delivery tier. Match by name
// substring so it works for "Home/Office Delivery", "Home Delivery",
// "Livraison", or any future rename.
export function qualifiesForFreeHomeDelivery(
  optionName: string,
  subtotalMur: number,
): boolean {
  if (subtotalMur < HOME_DELIVERY_FREE_THRESHOLD_MUR) return false;
  const n = optionName.toLowerCase();
  return (
    n.includes("home") ||
    n.includes("office") ||
    n.includes("livraison")
  );
}

// Map a Medusa shipping-option name to the canonical DmDeliveryMethod the
// admin reads from order.metadata.delivery_method. Substring-based so renames
// in Medusa admin don't break the link. Order matters: "Express Postage" must
// be checked before plain "Postage".
export function shippingOptionToDeliveryMethod(
  optionName: string | null | undefined,
): DmDeliveryMethod | null {
  if (!optionName) return null;
  const n = optionName.toLowerCase();
  if (n.includes("rodrigues")) return "Rodrigues Postage";
  if (n.includes("express")) return "Express Postage";
  if (n.includes("home") || n.includes("office") || n.includes("livraison")) {
    return "Home Delivery";
  }
  if (n.includes("pick")) return "Pick Up";
  if (n.includes("post") || n.includes("registered")) return "Postage";
  return null;
}

// Delivery date applies to local methods only (in-person handoff or pickup).
// Postage methods ship via courier on Medusa's schedule, so the date input is
// hidden for those.
export function deliveryDateApplies(method: DmDeliveryMethod | null): boolean {
  return method === "Home Delivery" || method === "Pick Up";
}

// Payment methods. Strings match dollup-admin's PAYMENT_METHODS exactly so
// the existing admin order form select renders storefront-placed orders
// correctly without a translation layer.
export const ACCOUNT_TRANSFER_PAYMENT_METHOD = "Juice / Bank Transfer";
export const PAYMENT_METHODS = [
  "Cash",
  ACCOUNT_TRANSFER_PAYMENT_METHOD,
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// Cash on delivery is only offered for in-person handoff (Home Delivery or
// Pick Up). Courier methods (Postage / Express / Rodrigues) require non-cash
// since the courier handles the package and the customer never meets us.
export function allowedPaymentMethods(
  method: DmDeliveryMethod | null,
): readonly PaymentMethod[] {
  if (method === null || method === "Home Delivery" || method === "Pick Up") {
    return PAYMENT_METHODS;
  }
  return [ACCOUNT_TRANSFER_PAYMENT_METHOD];
}

// Postage / Express / Rodrigues with non-cash payment must wait for the funds
// to clear before the order is dispatched. The success page surfaces this as
// a prominent callout.
export function paymentClearedBeforeShipApplies(
  payment: PaymentMethod,
  delivery: DmDeliveryMethod | null,
): boolean {
  if (payment === "Cash") return false;
  return (
    delivery === "Postage" ||
    delivery === "Express Postage" ||
    delivery === "Rodrigues Postage"
  );
}

// MU is UTC+4 fixed (no DST). Build today's MU calendar day from a JS Date.
export function muDateParts(d: Date): { year: number; month: number; day: number; hour: number; dow: number } {
  const muMs = d.getTime() + 4 * 60 * 60 * 1000;
  const mu = new Date(muMs);
  return {
    year: mu.getUTCFullYear(),
    month: mu.getUTCMonth(),
    day: mu.getUTCDate(),
    hour: mu.getUTCHours(),
    // 0 = Sunday … 6 = Saturday
    dow: mu.getUTCDay(),
  };
}

function fmtYmd(y: number, m: number, d: number): string {
  const mm = String(m + 1).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  return `${y}-${mm}-${dd}`;
}

function dowOfYmd(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  // UTC math is fine — same calendar day, just need day-of-week.
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return fmtYmd(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

// Applies when store config can't be read. Matches DEFAULT_CUTOFF_HOUR in the
// backend's src/lib/delivery-cutoff.ts — the two must agree, or the site and
// the concierge promise different things.
export const DEFAULT_NEXT_DAY_CUTOFF_HOUR = 12;

// ─── Free postage, 1 – 12 Jan 2027 ────────────────────────────────────────
// Registered Postage is free on every order placed on these MU calendar days
// (Rahvi, 31 Dec 2026: free postage for the whole break, 1 to 12 Jan).
// Medusa gives the discount itself (automatic promotion FREEPOSTAGE, whose
// campaign runs 1 Jan 00:00 to 12 Jan 23:59 MU); this only makes the site say
// "Free" before the option is picked. Express and Rodrigues Postage stay paid.
//
// Self-switching: callers compare against the live MU calendar day, so the
// "Free" labels show on 1 Jan and drop on 13 Jan with no deploy. Move these
// and the campaign dates together, or the site promises a price Medusa won't
// charge. (The first run of this offer was 18 Oct – 1 Nov 2026.)
export const FREE_POSTAGE_FROM_YMD = "2027-01-01";
export const FREE_POSTAGE_UNTIL_YMD = "2027-01-12";

/** How the end date is written in customer-facing copy. */
export const FREE_POSTAGE_UNTIL_LABEL = "12 Jan";

/** True from the first to the last MU calendar day of the offer. */
export function freePostageActive(now: Date = new Date()): boolean {
  const { year, month, day } = muDateParts(now);
  const today = fmtYmd(year, month, day);
  return today >= FREE_POSTAGE_FROM_YMD && today <= FREE_POSTAGE_UNTIL_YMD;
}

/** Registered Postage (in-stock or pre-order) while the offer runs. */
export function qualifiesForFreePostage(
  optionName: string,
  now: Date = new Date(),
): boolean {
  return (
    freePostageActive(now) &&
    shippingOptionToDeliveryMethod(optionName) === "Postage"
  );
}

// ─── Holiday break, 31 Dec 2026 – 13 Jan 2027 ─────────────────────────────
// Orders stay open the whole time, dated after the break (spec
// docs/superpowers/specs/2026-12-23-holiday-break-design.md):
//  - the notice shows from 31 Dec 12:00 to 13 Jan 23:59 MU;
//  - pick-up at Pereybere resumes Wed 13 Jan. 31 Dec pick-up ("until 12:00")
//    stays open to orders placed by 30 Dec;
//  - postage orders are posted Wed 13 Jan, with pick-up (Rahvi, 31 Dec: it
//    was Thu 14 Jan until then). Postage has no date picker, so this only
//    changes what the notices say;
//  - home delivery resumes Thu 14 Jan. 31 Dec home delivery stays open to
//    orders placed before the 30 Dec cutoff.
// Self-switching: every caller compares against the live MU clock, so all of
// it turns on and off with no deploy.
//
// Mirrors src/lib/shop-break.ts in the backend (dollup-medusa), which drives
// the order email and the stories: move both together. To end the break
// early, change these constants and redeploy the storefront, AND set the
// backend's SHOP_BREAK_RESUMES_ON and redeploy the backend.
export const BREAK_NOTICE_FROM = "2026-12-31T12:00:00+04:00";
/** The last half-day: pick-up until 12:00 for orders placed by 30 Dec. */
export const BREAK_LAST_HALF_DAY_YMD = "2026-12-31";
/** First day with no hand-over at all. */
export const BREAK_CLOSED_FROM_YMD = "2027-01-01";
export const PICKUP_RESUMES_YMD = "2027-01-13";
export const DELIVERY_RESUMES_YMD = "2027-01-14";
export const POSTAGE_RESUMES_YMD = "2027-01-13";
export const PICKUP_RESUMES_LABEL = "Wed 13 Jan";
export const POSTAGE_RESUMES_LABEL = "Wed 13 Jan";
export const DELIVERY_RESUMES_LABEL = "Thu 14 Jan";
/** Replaces the "next-day" promise (product page, /shipping) during the notice. */
export const BREAK_ETA_LINE =
  "We're on a little break: pick-up & postage from Wed 13 Jan, home delivery from Thu 14 Jan.";

const BREAK_SPAN_LABEL = "1–13 Jan";
const BREAK_START_LABEL = "31 Dec 12:00";
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function muTodayYmd(now: Date): string {
  const { year, month, day } = muDateParts(now);
  return fmtYmd(year, month, day);
}

/** True from 31 Dec 12:00 to 13 Jan 23:59, Mauritius time. */
export function breakNoticeActive(now: number | Date = Date.now()): boolean {
  const t = typeof now === "number" ? now : now.getTime();
  if (t < Date.parse(BREAK_NOTICE_FROM)) return false;
  return muTodayYmd(new Date(t)) < DELIVERY_RESUMES_YMD;
}

/**
 * True when the break rules out this delivery / pickup date.
 *  - Home delivery: 1–13 Jan.
 *  - Pick-up (allowSameDay): 1–12 Jan, and 31 Dec once 31 Dec has started
 *    (an order placed that morning can't be told to collect within hours).
 */
export function breakBlocksDate(
  ymd: string,
  now: Date,
  allowSameDay: boolean,
): boolean {
  if (!YMD_RE.test(ymd)) return false;
  const resumes = allowSameDay ? PICKUP_RESUMES_YMD : DELIVERY_RESUMES_YMD;
  if (ymd >= BREAK_CLOSED_FROM_YMD && ymd < resumes) return true;
  if (!allowSameDay || ymd !== BREAK_LAST_HALF_DAY_YMD) return false;
  return muTodayYmd(now) >= BREAK_LAST_HALF_DAY_YMD;
}

/** "until 12:00" next to a 31 Dec pick-up date; null for every other date. */
export function breakDateNote(ymd: string, allowSameDay: boolean): string | null {
  return allowSameDay && ymd === BREAK_LAST_HALF_DAY_YMD ? "until 12:00" : null;
}

/** /shipping rate line during the notice: when delivery, pick-up or postage restarts. */
export function breakTimeframe(
  rateKey: string,
  now: Date = new Date(),
): string | null {
  if (!breakNoticeActive(now)) return null;
  if (rateKey === "home") return `From ${DELIVERY_RESUMES_LABEL}`;
  if (rateKey === "pickup") return `From ${PICKUP_RESUMES_LABEL}`;
  if (rateKey === "postRegular" || rateKey === "postExpress") {
    return `From ${POSTAGE_RESUMES_LABEL}`;
  }
  return null;
}

/**
 * Desktop product page stock line: "Ships in 1-2 days", or the first day
 * anything leaves the shop again (postage and pick-up, a day before delivery).
 */
export function inStockShipsLine(now: number | Date = Date.now()): string {
  return breakNoticeActive(now)
    ? `In stock · Ships from ${POSTAGE_RESUMES_LABEL}`
    : "In stock · Ships in 1-2 days";
}

// Earliest date the customer can pick. Rules:
//  - Default (delivery): the courier collects at the cutoff (MU time) every
//    day except Sunday and delivers the next day, never on a Sunday. An order
//    before today's cutoff rides today's pickup; anything later waits for the
//    next one.
//  - allowSameDay (pickup): today is fine, no Sundays (push to Monday).
//
// The weekend falls out of that rather than being written down: Friday after
// the cutoff rides Saturday's pickup and lands Monday; Saturday after the
// cutoff, and all of Sunday, wait for Monday's pickup and land Tuesday. The
// backend's Telegram cutoff prompt says the same (src/lib/delivery-cutoff.ts).
//
// The holiday break then pushes the date past any day it blocks
// (breakBlocksDate).
export function earliestDeliveryDate(
  now: Date = new Date(),
  allowSameDay = false,
  cutoffHour: number = DEFAULT_NEXT_DAY_CUTOFF_HOUR,
): string {
  let candidate = earliestIgnoringBreak(now, allowSameDay, cutoffHour);
  while (
    dowOfYmd(candidate) === 0 ||
    breakBlocksDate(candidate, now, allowSameDay)
  ) {
    candidate = addDaysYmd(candidate, 1);
  }
  return candidate;
}

// The courier, Sunday and same-day rules alone, without the holiday break.
// breakDateHint compares against it to tell whether the break moved a date.
function earliestIgnoringBreak(
  now: Date,
  allowSameDay: boolean,
  cutoffHour: number,
): string {
  const { year, month, day, hour } = muDateParts(now);
  const todayYmd = fmtYmd(year, month, day);
  let candidate: string;
  if (allowSameDay) {
    candidate = todayYmd;
  } else {
    let pickup = hour < cutoffHour ? todayYmd : addDaysYmd(todayYmd, 1);
    if (dowOfYmd(pickup) === 0) pickup = addDaysYmd(pickup, 1);
    candidate = addDaysYmd(pickup, 1);
  }
  if (dowOfYmd(candidate) === 0) candidate = addDaysYmd(candidate, 1);
  return candidate;
}

// True when the given yyyy-mm-dd is a valid delivery / pickup date right now.
export function isValidDeliveryDate(
  ymd: string,
  now: Date = new Date(),
  allowSameDay = false,
  cutoffHour: number = DEFAULT_NEXT_DAY_CUTOFF_HOUR,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  if (dowOfYmd(ymd) === 0) return false;
  if (breakBlocksDate(ymd, now, allowSameDay)) return false;
  return ymd >= earliestDeliveryDate(now, allowSameDay, cutoffHour);
}

// Returns the next `count` valid delivery / pickup dates starting from the
// earliest available one, skipping Sundays and holiday-break days. Powers the
// quick-pick chips on mobile checkout so customers can confirm a date in one
// tap.
export function nextValidDeliveryDates(
  count: number,
  now: Date = new Date(),
  allowSameDay = false,
  cutoffHour: number = DEFAULT_NEXT_DAY_CUTOFF_HOUR,
): string[] {
  const out: string[] = [];
  let candidate = earliestDeliveryDate(now, allowSameDay, cutoffHour);
  while (out.length < count) {
    if (
      dowOfYmd(candidate) !== 0 &&
      !breakBlocksDate(candidate, now, allowSameDay)
    ) {
      out.push(candidate);
    }
    candidate = addDaysYmd(candidate, 1);
  }
  return out;
}

// The quick-pick dates the courier, Sunday and same-day rules alone would give.
function nextDatesIgnoringBreak(
  count: number,
  now: Date,
  allowSameDay: boolean,
  cutoffHour: number,
): string[] {
  const out: string[] = [];
  let candidate = earliestIgnoringBreak(now, allowSameDay, cutoffHour);
  while (out.length < count) {
    if (dowOfYmd(candidate) !== 0) out.push(candidate);
    candidate = addDaysYmd(candidate, 1);
  }
  return out;
}

/**
 * The delivery-date section's hint while the holiday break changes the
 * quick-pick dates — before the notice window too, e.g. an order after the
 * 30 Dec cutoff gets 14 Jan with no notice anywhere else yet. Null when the
 * three dates on offer are the ones the usual rules would give.
 */
export function breakDateHint(
  now: Date,
  allowSameDay: boolean,
  cutoffHour: number,
): string | null {
  const offered = nextValidDeliveryDates(3, now, allowSameDay, cutoffHour);
  const usual = nextDatesIgnoringBreak(3, now, allowSameDay, cutoffHour);
  if (offered.join() === usual.join()) return null;
  const firstMoved = offered[0] !== usual[0];
  if (allowSameDay) {
    return firstMoved
      ? `We're on a break: pick-up reopens ${PICKUP_RESUMES_LABEL}. Closed Sundays.`
      : `We're on a break from ${BREAK_START_LABEL}: pick-up reopens ${PICKUP_RESUMES_LABEL}. Closed Sundays.`;
  }
  return firstMoved
    ? `We're on a break ${BREAK_SPAN_LABEL}: first delivery ${DELIVERY_RESUMES_LABEL}. Closed Sundays.`
    : `We're on a break ${BREAK_SPAN_LABEL}: deliveries restart ${DELIVERY_RESUMES_LABEL}. Closed Sundays.`;
}

/** Why a typed date inside the break is refused; null when the break isn't why. */
export function breakDateRejection(
  ymd: string,
  now: Date,
  allowSameDay: boolean,
): string | null {
  if (!breakBlocksDate(ymd, now, allowSameDay)) return null;
  return allowSameDay
    ? `We're on a break: pick-up reopens ${PICKUP_RESUMES_LABEL}.`
    : `We're on a break ${BREAK_SPAN_LABEL}: the first delivery date is ${DELIVERY_RESUMES_LABEL}.`;
}

export const VAT_RATE_PERCENT = 15;

export function computeVatAmount(totalMur: number): number {
  return Math.round((totalMur * VAT_RATE_PERCENT) / (100 + VAT_RATE_PERCENT));
}

export function computeDeliveryCost(
  method: DmDeliveryMethod,
  subtotalMur: number,
): number {
  switch (method) {
    case "Pick Up":
      return 0;
    case "Home Delivery":
      return subtotalMur >= HOME_DELIVERY_FREE_THRESHOLD_MUR ? 0 : 150;
    case "Postage":
      return 70;
    case "Express Postage":
      return 110;
    case "Rodrigues Postage":
      return 100;
  }
}

export const MU_DISTRICTS = [
  "Port Louis",
  "Pamplemousses",
  "Rivière du Rempart",
  "Flacq",
  "Grand Port",
  "Savanne",
  "Plaines Wilhems",
  "Moka",
  "Black River",
  "Rodrigues",
] as const;

export type MUDistrict = (typeof MU_DISTRICTS)[number];

export type CheckoutFormState = {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  address1: string;
  address2: string;
  city: string;
  province: string; // MU district
  postalCode: string;
  billingSameAsShipping: boolean;
  billing: {
    firstName: string;
    lastName: string;
    address1: string;
    address2: string;
    city: string;
    province: string;
    postalCode: string;
  };
  shippingOptionId: string | null;
  // yyyy-mm-dd. Optional. Only collected when the selected shipping option is
  // Home Delivery or Pick Up; cleared on switch to a Postage method.
  deliveryDate: string;
  // Customer's stated payment-method intent. Defaults to "Cash" but resets to
  // account transfer if the chosen delivery method disallows Cash (Postage etc.).
  paymentMethod: PaymentMethod;
  notes: string;
  createAccount: boolean;
  password: string;
};

export const EMPTY_CHECKOUT_STATE: CheckoutFormState = {
  email: "",
  phone: "",
  firstName: "",
  lastName: "",
  address1: "",
  address2: "",
  city: "",
  province: "",
  postalCode: "",
  billingSameAsShipping: true,
  billing: {
    firstName: "",
    lastName: "",
    address1: "",
    address2: "",
    city: "",
    province: "",
    postalCode: "",
  },
  shippingOptionId: null,
  deliveryDate: "",
  paymentMethod: "Cash",
  notes: "",
  createAccount: false,
  password: "",
};

export type FieldErrors = Partial<Record<string, string>>;

// Pickup orders skip address collection on the form. Used by toMedusaAddress
// to substitute a real address so Medusa cart-complete (which requires
// address_1 + city + country_code) doesn't reject the order.
export const PICKUP_ADDRESS = {
  address_1: "Royal Road, Pereybere",
  city: "Pereybere",
  country_code: "mu",
} as const;

export function validateCheckout(
  state: CheckoutFormState,
  deliveryMethod: DmDeliveryMethod | null = null,
): FieldErrors {
  const errors: FieldErrors = {};
  const isPickup = deliveryMethod === "Pick Up";
  const required: [keyof CheckoutFormState, string][] = [
    ["email", "Email is required"],
    ["phone", "Phone is required"],
    ["firstName", "First name is required"],
    ["lastName", "Last name is required"],
    // Pickup customers don't need to give us a delivery address — they
    // come to the Pereybere shop. We substitute a placeholder server-side.
    ...((isPickup
      ? []
      : [
          ["address1", "Address is required"],
          ["city", "City is required"],
        ]) as [keyof CheckoutFormState, string][]),
  ];
  for (const [key, msg] of required) {
    if (!String(state[key] ?? "").trim()) errors[key as string] = msg;
  }
  if (state.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
    errors.email = "Enter a valid email";
  }
  if (state.phone && state.phone.replace(/\D/g, "").length < 7) {
    errors.phone = "Enter a valid phone number";
  }
  if (!state.shippingOptionId) {
    errors.shippingOptionId = "Choose a shipping method";
  }
  if (state.createAccount && state.password.length < 8) {
    errors.password = "Password must be at least 8 characters";
  }
  if (!state.billingSameAsShipping) {
    const b = state.billing;
    const billingRequired: [keyof typeof b, string][] = [
      ["firstName", "First name is required"],
      ["lastName", "Last name is required"],
      ["address1", "Address is required"],
      ["city", "City is required"],
    ];
    for (const [key, msg] of billingRequired) {
      if (!String(b[key] ?? "").trim()) errors[`billing.${key}`] = msg;
    }
  }
  return errors;
}

export function pickShippingOption(
  options: HttpTypes.StoreCartShippingOption[] | undefined,
  preferredId: string | null,
): HttpTypes.StoreCartShippingOption | null {
  if (!options || options.length === 0) return null;
  if (preferredId) {
    const found = options.find((o) => o.id === preferredId);
    if (found) return found;
  }
  return options[0];
}

export function toMedusaAddress(
  state: CheckoutFormState,
  kind: "shipping" | "billing",
  deliveryMethod: DmDeliveryMethod | null = null,
): HttpTypes.StoreAddAddress {
  const useBilling = kind === "billing" && !state.billingSameAsShipping;
  const src = useBilling ? state.billing : state;
  // Pickup orders: customer skipped the address fields, but Medusa requires
  // a real address. Substitute the Pereybere shop address. Billing falls
  // back to it too unless the customer explicitly entered a different one
  // (i.e. unchecked "billing same as shipping").
  const isPickup = deliveryMethod === "Pick Up" && !useBilling;
  return {
    first_name: src.firstName,
    last_name: src.lastName,
    address_1: isPickup ? PICKUP_ADDRESS.address_1 : src.address1,
    address_2: isPickup ? undefined : (src.address2 || undefined),
    city: isPickup ? PICKUP_ADDRESS.city : src.city,
    // District field removed from checkout UI; send "N/A" so any backend
    // workflow that still reads `province` gets a non-empty value.
    province: isPickup ? "N/A" : (src.province || "N/A"),
    postal_code: isPickup ? undefined : (src.postalCode || undefined),
    country_code: "mu",
    phone: kind === "shipping" ? state.phone : undefined,
  };
}
