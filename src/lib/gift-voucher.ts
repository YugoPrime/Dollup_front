// Gift vouchers on the storefront: the same limits as the backend
// (src/lib/gift-voucher.ts there), and the readers the checkout, the
// confirmation page and the order pages share. Pure and client-safe.
//
// A voucher PAYS for an order, it never discounts one: the order total stays
// whole and only "left to pay" goes down. The backend decides every amount;
// nothing here is trusted by it.

export const GIFT_VOUCHER_PATH = "/gift-voucher"
export const GIFT_VOUCHER_PRESETS_MUR = [500, 1000, 1500, 2000, 3000] as const
export const GIFT_VOUCHER_MIN_MUR = 500
export const GIFT_VOUCHER_MAX_MUR = 10_000
export const GIFT_VOUCHER_MESSAGE_MAX = 200
export const GIFT_VOUCHER_NAME_MAX = 60

export type VoucherStatus = "pending" | "active" | "used" | "expired" | "cancelled"

/** GET /store/gift-vouchers/:token */
export type PublicVoucher = {
  reference: string
  status: VoucherStatus
  amount_mur: number
  balance_mur: number
  recipient_name: string
  sender_name: string
  message: string
  expires_at: string | null
  /** Only while the voucher can be used. */
  code: string | null
}

export function formatRs(amount: number): string {
  return `Rs ${Math.round(amount).toLocaleString("en-US")}`
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

/** "29 December 2027", Mauritius date. No toLocaleString: the server and the phone must agree. */
export function voucherDateLabel(iso: string | null): string {
  if (!iso) return ""
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ""
  const mu = new Date(t + 4 * 60 * 60 * 1000)
  return `${mu.getUTCDate()} ${MONTHS[mu.getUTCMonth()]} ${mu.getUTCFullYear()}`
}

/**
 * Does this look like a voucher rather than a promo code? One box takes both.
 * "gift 8KQ2 …" pasted with spaces or without dashes counts; so does the code
 * without its GIFT, but only with its dashes, so a 12-letter promo code is
 * never mistaken for one.
 */
export function looksLikeVoucherCode(raw: string): boolean {
  const typed = raw.trim().toUpperCase()
  const chars = typed.replace(/[^A-Z0-9]/g, "")
  if (chars.startsWith("GIFT") && chars.length === 16) return true
  return /^[A-Z0-9]{4}[-\s][A-Z0-9]{4}[-\s][A-Z0-9]{4}$/.test(typed)
}

type Meta = Record<string, unknown> | null | undefined

function rupees(value: unknown): number {
  const n = typeof value === "number" || typeof value === "string" ? Number(value) : NaN
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

export type CartVoucher = { last4: string; balance_mur: number }

/** The voucher on a bag, or null. (Medusa removes a metadata key by setting ""). */
export function readCartVoucher(metadata: Meta): CartVoucher | null {
  const code = metadata?.gift_voucher_code
  const balance = rupees(metadata?.gift_voucher_balance_mur)
  if (typeof code !== "string" || !code || balance <= 0) return null
  const last4 = metadata?.gift_voucher_last4
  return { last4: typeof last4 === "string" ? last4 : code.slice(-4), balance_mur: balance }
}

/** What the bag's voucher pays, what is then left to pay, and what stays on it. */
export function settleVoucher(
  voucher: CartVoucher | null,
  total: number,
): { used: number; due: number; left: number } {
  if (!voucher) return { used: 0, due: total, left: 0 }
  const whole = Math.max(0, Math.round(total))
  const used = Math.min(voucher.balance_mur, whole)
  return { used, due: whole - used, left: voucher.balance_mur - used }
}

/** What a voucher paid on a placed order. */
export function orderVoucherMur(metadata: Meta): number {
  return rupees(metadata?.gift_voucher_mur)
}

/** What is left to pay on a placed order. Untouched when no voucher was used. */
export function orderDue(total: number, metadata: Meta): number {
  const paid = orderVoucherMur(metadata)
  return paid > 0 ? Math.max(0, Math.round(total) - paid) : total
}

export type VoucherForm = {
  amount: number | null
  recipient_name: string
  sender_name: string
  message: string
  buyer_name: string
  buyer_phone: string
  buyer_email: string
}

export type VoucherFormErrors = Partial<Record<keyof VoucherForm, string>>

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/

/** Same rules as the backend's parseVoucherRequest, so its answer is never a surprise. */
export function validateVoucherForm(f: VoucherForm): VoucherFormErrors {
  const errors: VoucherFormErrors = {}
  if (
    f.amount === null ||
    !Number.isInteger(f.amount) ||
    f.amount < GIFT_VOUCHER_MIN_MUR ||
    f.amount > GIFT_VOUCHER_MAX_MUR
  ) {
    errors.amount = `Choose an amount between ${formatRs(GIFT_VOUCHER_MIN_MUR)} and ${formatRs(GIFT_VOUCHER_MAX_MUR)}, in whole rupees.`
  }
  if (!f.recipient_name.trim()) errors.recipient_name = "Who is the voucher for?"
  if (!f.sender_name.trim()) errors.sender_name = "Who is it from?"
  if (!f.buyer_name.trim()) errors.buyer_name = "Please add your name."
  for (const key of ["recipient_name", "sender_name", "buyer_name"] as const) {
    if (f[key].trim().length > GIFT_VOUCHER_NAME_MAX) {
      errors[key] = `Please keep the name under ${GIFT_VOUCHER_NAME_MAX} characters.`
    }
  }
  if (f.message.trim().length > GIFT_VOUCHER_MESSAGE_MAX) {
    errors.message = `Please keep the message under ${GIFT_VOUCHER_MESSAGE_MAX} characters.`
  }
  const digits = f.buyer_phone.replace(/\D/g, "").length
  if (digits < 7 || digits > 15) errors.buyer_phone = "Please check the phone number."
  if (!EMAIL_RE.test(f.buyer_email.trim())) {
    errors.buyer_email = "Please check the email address: the voucher is sent there."
  }
  return errors
}

/** "1,500" or "Rs 1500" → 1500; anything that isn't a whole number → null. */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/rs\.?/i, "").replace(/[\s,]/g, "")
  return /^\d{1,6}$/.test(cleaned) ? Number(cleaned) : null
}

/** The message that carries the link to the friend. */
export function voucherShareText(v: { recipient_name: string; amount_mur: number; url: string }): string {
  const hello = v.recipient_name ? `Hi ${v.recipient_name}! ` : ""
  return `${hello}I got you a ${formatRs(v.amount_mur)} Doll Up Boutique gift voucher 🎁 Open it here: ${v.url}`
}

/** api.whatsapp.com, not wa.me: wa.me breaks the emoji. */
export function voucherShareUrl(v: Parameters<typeof voucherShareText>[0]): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(voucherShareText(v))}`
}
