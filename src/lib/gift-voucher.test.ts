// Gift voucher rules on the storefront. Plain script: `npx tsx src/lib/gift-voucher.test.ts`.
import {
  looksLikeVoucherCode,
  orderDue,
  orderVoucherMur,
  parseAmount,
  readCartVoucher,
  settleVoucher,
  validateVoucherForm,
  voucherDateLabel,
  voucherShareText,
  voucherShareUrl,
  type VoucherForm,
} from "./gift-voucher"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// One box takes promo codes and vouchers
check("voucher code", looksLikeVoucherCode("GIFT-8KQ2-MXRT-4WPA"), true)
check("lower case, spaces", looksLikeVoucherCode("  gift 8kq2 mxrt 4wpa "), true)
check("no dashes", looksLikeVoucherCode("GIFT8KQ2MXRT4WPA"), true)
check("without GIFT", looksLikeVoucherCode("8KQ2-MXRT-4WPA"), true)
check("promo code", looksLikeVoucherCode("WELCOME10"), false)
check("promo code starting with GIFT", looksLikeVoucherCode("GIFT10"), false)
check("12-letter promo code", looksLikeVoucherCode("SUMMERSALE26"), false)
check("empty", looksLikeVoucherCode(""), false)

// The voucher on a bag
const meta = { gift_voucher_code: "GIFT-8KQ2-MXRT-4WPA", gift_voucher_last4: "4WPA", gift_voucher_balance_mur: 1000 }
check("reads the bag", readCartVoucher(meta), { last4: "4WPA", balance_mur: 1000 })
check("none", readCartVoucher({ notes: "x" }), null)
check("null metadata", readCartVoucher(null), null)
check("removed ('' keys)", readCartVoucher({ gift_voucher_code: "", gift_voucher_last4: "", gift_voucher_balance_mur: "" }), null)
check("nothing on it", readCartVoucher({ ...meta, gift_voucher_balance_mur: 0 }), null)

const v = readCartVoucher(meta)
check("pays part", settleVoucher(v, 1475), { used: 1000, due: 475, left: 0 })
check("pays all, keeps the rest", settleVoucher(v, 650), { used: 650, due: 0, left: 350 })
check("exact", settleVoucher(v, 1000), { used: 1000, due: 0, left: 0 })
check("half rupees round like the backend", settleVoucher(v, 877.5), { used: 878, due: 0, left: 122 })
check("no voucher: total untouched", settleVoucher(null, 877.5), { used: 0, due: 877.5, left: 0 })

// A placed order
check("order paid part", [orderVoucherMur({ gift_voucher_mur: 1000 }), orderDue(1475, { gift_voucher_mur: 1000 })], [1000, 475])
check("order fully paid", orderDue(650, { gift_voucher_mur: 650 }), 0)
check("order without one", [orderVoucherMur({}), orderDue(877.5, {})], [0, 877.5])
check("junk is ignored", orderVoucherMur({ gift_voucher_mur: -5 }), 0)

// The form
const good: VoucherForm = {
  amount: 1500, recipient_name: "Priya", sender_name: "Sarah", message: "Happy birthday",
  buyer_name: "Sarah L", buyer_phone: "5712 3456", buyer_email: "sarah@example.com",
}
check("good form", validateVoucherForm(good), {})
check("empty form names every needed field", Object.keys(validateVoucherForm({
  amount: null, recipient_name: "", sender_name: " ", message: "", buyer_name: "", buyer_phone: "", buyer_email: "",
})).sort(), ["amount", "buyer_email", "buyer_name", "buyer_phone", "recipient_name", "sender_name"])
check("below the minimum", Object.keys(validateVoucherForm({ ...good, amount: 499 })), ["amount"])
check("above the maximum", Object.keys(validateVoucherForm({ ...good, amount: 10_001 })), ["amount"])
check("long message", Object.keys(validateVoucherForm({ ...good, message: "x".repeat(201) })), ["message"])
check("long name", Object.keys(validateVoucherForm({ ...good, recipient_name: "x".repeat(61) })), ["recipient_name"])
check("bad email", Object.keys(validateVoucherForm({ ...good, buyer_email: "sarah@example" })), ["buyer_email"])
check("short phone", Object.keys(validateVoucherForm({ ...good, buyer_phone: "571" })), ["buyer_phone"])

check("amounts", ["1,500", "Rs 750", "rs. 900", " 2000 ", "12.5", "abc", "", "-500"].map(parseAmount), [1500, 750, 900, 2000, null, null, null, null])

// Dates: the voucher stops at the end of the Mauritius day
check("last second of the day", voucherDateLabel("2027-12-29T19:59:59.999Z"), "29 December 2027")
check("just after midnight in Mauritius", voucherDateLabel("2027-12-29T20:00:00.000Z"), "30 December 2027")
check("no date", voucherDateLabel(null), "")

const share = { recipient_name: "Priya", amount_mur: 1500, url: "https://dollupboutique.com/gift-voucher/abc" }
check("share text", voucherShareText(share), "Hi Priya! I got you a Rs 1,500 Doll Up Boutique gift voucher 🎁 Open it here: https://dollupboutique.com/gift-voucher/abc")
check("share link keeps the emoji", decodeURIComponent(voucherShareUrl(share).split("text=")[1]), voucherShareText(share))

console.log(ok ? "ALL PASS" : "SOME FAILED")
if (!ok) process.exit(1)
