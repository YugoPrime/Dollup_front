// prioritizeCategories (products-order.ts): the festive collection page puts
// dresses first. Plain script: `npx tsx src/lib/products-order-lead.test.ts`.
import { deprioritizeCategories, prioritizeCategories } from "./products-order"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}
const p = (id: string, ...cats: string[]) => ({ id, categories: cats.map((c) => ({ id: c })) })
const ids = (xs: { id: string }[]) => xs.map((x) => x.id)

const list = [p("l1", "lingerie"), p("d1", "dress"), p("b1", "bikini"), p("l2", "lingerie"), p("d2", "dress")]
check("dresses to the front, order kept", ids(prioritizeCategories(list, ["dress"])), ["d1", "d2", "l1", "b1", "l2"])
check("no match = same array", prioritizeCategories(list, ["shoes"]) === list, true)
check("no ids = same array", prioritizeCategories(list, []) === list, true)
check("null categories never lead", ids(prioritizeCategories([{ id: "x", categories: null }, p("d", "dress")], ["dress"])), ["d", "x"])
// Festive page: dresses first, lingerie last, everything kept.
check("bands", ids(deprioritizeCategories(prioritizeCategories(list, ["dress"]), ["lingerie"])), ["d1", "d2", "b1", "l1", "l2"])
check("in both = last", ids(deprioritizeCategories(prioritizeCategories([p("x", "dress", "lingerie"), p("b", "bikini")], ["dress"]), ["lingerie"])), ["b", "x"])

console.log(ok ? "ALL PASS" : "FAILURES ABOVE")
if (!ok) process.exit(1)
