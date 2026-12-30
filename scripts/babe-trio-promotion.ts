// Owner-run: the Babe Trio's price in the live shop (spec docs/superpowers/specs/2026-12-31-babe-trio-design.md).
// Three automatic promotions (Rs 100 / 125 / 150 off, website carts with all three pieces) + one more target rule
// on WEBSITE-SUNDAY, so the Sunday 10% never lands on the trio's products.
//   node --import ./scripts/ts-resolve.mjs scripts/babe-trio-promotion.ts              dry run (read-only)
//   ... --verify                                                                     read-only: is the shop as wanted?
//   ... --apply [--any-day]        WRITES: Sunday rule, campaign babe-trio, BABE-TRIO-RABBIT / -BRA / -TAPE
//   ... --test --tester-email <email> [--minutes 90]
//                                  WRITES: tester group + BABE-TRIO-*-TEST copies, now → now+minutes
//   ... --cleanup-test             WRITES: delete the test copies, their campaign and the tester group
//   ... --delete                   WRITES: delete the three live promotions and the campaign (Sunday rule stays)
// Writes happen only with their flag. Credentials are never printed.
// --apply order of the day: backend deployed first (its code expects the Sunday rule), then this, between two runs
// of the hourly website-sunday job (minute 20), on a weekday.
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import {
  SUNDAY_TRIO_RULE,
  TRIO_CAMPAIGN,
  TRIO_TEST_CAMPAIGN,
  TRIO_TEST_GROUP,
  buildTrioPromotions,
  listAllPages,
  sundayRuleState,
  trioDrift,
} from "../src/lib/babe-trio-promotion"
import { TRIO_CODE_PREFIX } from "../src/lib/babe-trio"

type Json = Record<string, unknown>
const UA = "curl/8.5.0" // Cloudflare blocks default client user agents
const SUNDAY_CODE = "WEBSITE-SUNDAY"
const PROMO_FIELDS =
  "*rules,*rules.values,*application_method,*application_method.target_rules,*application_method.target_rules.values,*campaign"

function parseEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (!existsSync(path)) return out
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (line.trim().startsWith("#")) continue
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2")
  }
  return out
}

function loadEnv(): { base: string; email: string; password: string } {
  const local = parseEnvFile(resolve(process.cwd(), ".env.local"))
  let admin: Record<string, string> = {}
  if (!process.env.MEDUSA_ADMIN_EMAIL || !process.env.MEDUSA_ADMIN_PASSWORD) {
    for (let dir = resolve(process.cwd()); ; ) {
      const candidate = join(dir, "dollup-admin", ".env.local")
      if (existsSync(candidate)) { admin = parseEnvFile(candidate); break }
      const up = dirname(dir)
      if (up === dir) break
      dir = up
    }
  }
  const pick = (k: string, extra: Record<string, string> = {}) => process.env[k] ?? local[k] ?? extra[k]
  const base = pick("NEXT_PUBLIC_MEDUSA_BACKEND_URL")
  const email = pick("MEDUSA_ADMIN_EMAIL", admin)
  const password = pick("MEDUSA_ADMIN_PASSWORD", admin)
  if (!base) throw new Error("Missing NEXT_PUBLIC_MEDUSA_BACKEND_URL")
  if (!email || !password) throw new Error("Missing MEDUSA_ADMIN_EMAIL / MEDUSA_ADMIN_PASSWORD (env or dollup-admin/.env.local)")
  return { base: base.replace(/\/+$/, ""), email, password }
}

const argv = process.argv.slice(2)
const flag = (n: string) => argv.includes(`--${n}`)
const opt = (n: string) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 ? argv[i + 1] : undefined
}
const MODES = ["verify", "apply", "test", "cleanup-test", "delete"] as const
const picked = MODES.filter((m) => flag(m))
if (picked.length > 1) {
  console.error(`Pick one: ${MODES.map((m) => `--${m}`).join(", ")}`)
  process.exit(2)
}
type Mode = (typeof MODES)[number] | "dry"
const mode = (picked.length ? picked[0] : "dry") as Mode
const readOnly = mode === "dry" || mode === "verify"
const env = loadEnv()

const asObj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {})
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

async function http(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<Json> {
  const isLogin = method === "POST" && path === "/auth/user/emailpass"
  if (method !== "GET" && !isLogin && readOnly) throw new Error(`Refusing ${method} ${path}: this run is read-only`)
  const headers: Record<string, string> = { "User-Agent": UA, "Content-Type": "application/json" }
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  const res = await fetch(env.base + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} -> ${res.status} ${text.slice(0, 300)}`)
  return text ? (JSON.parse(text) as Json) : {}
}

async function login(): Promise<string> {
  const data = await http("POST", "/auth/user/emailpass", { body: { email: env.email, password: env.password } })
  if (typeof data.token !== "string") throw new Error("Login returned no token")
  return data.token
}

const isTestCode = (code: unknown) => typeof code === "string" && code.startsWith(TRIO_CODE_PREFIX) && code.endsWith("-TEST")
const isLiveCode = (code: unknown) => typeof code === "string" && code.startsWith(TRIO_CODE_PREFIX) && !code.endsWith("-TEST")

/** Every row, not the first page: the shop has more promotions than one page holds. */
const listAll = (token: string, path: string, key: string, fields: string): Promise<Json[]> =>
  listAllPages(async (offset, limit) =>
    asArr((await http("GET", `${path}?limit=${limit}&offset=${offset}&order=id&fields=${encodeURIComponent(fields)}`, { token }))[key]).map(asObj),
  )

async function readShop(token: string) {
  const promos = await listAll(token, "/admin/promotions", "promotions", "id,code,is_automatic,type,status,campaign_id,*campaign,*application_method")
  const camps = await listAll(token, "/admin/campaigns", "campaigns", "id,campaign_identifier")
  const groups = asArr((await http("GET", `/admin/customer-groups?name=${TRIO_TEST_GROUP}&fields=id,name`, { token })).customer_groups)
    .map(asObj)
    .filter((g) => g.name === TRIO_TEST_GROUP)
  return {
    promos,
    live: promos.filter((p) => isLiveCode(p.code)),
    tests: promos.filter((p) => isTestCode(p.code)),
    sunday: promos.find((p) => p.code === SUNDAY_CODE),
    liveCampaigns: camps.filter((c) => c.campaign_identifier === TRIO_CAMPAIGN),
    testCampaigns: camps.filter((c) => c.campaign_identifier === TRIO_TEST_CAMPAIGN),
    groups,
  }
}

const fullPromo = async (token: string, id: unknown) =>
  asObj((await http("GET", `/admin/promotions/${String(id)}?fields=${PROMO_FIELDS}`, { token })).promotion)

async function sundayState(token: string, sunday: Json | undefined): Promise<"ok" | "missing" | "different" | "no promotion"> {
  if (!sunday) return "no promotion"
  return sundayRuleState(asObj((await fullPromo(token, sunday.id)).application_method).target_rules)
}

const muIso = (ms: number) => new Date(ms + 4 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "+04:00")
/** 0 = Sunday … 6 = Saturday, in Mauritius (UTC+4). */
const muDay = (ms: number) => new Date(ms + 4 * 3600_000).getUTCDay()

function runsNow(p: Json, now: number): boolean {
  if (p.status !== "active") return false
  const c = asObj(p.campaign)
  const starts = typeof c.starts_at === "string" ? Date.parse(c.starts_at) : null
  const ends = typeof c.ends_at === "string" ? Date.parse(c.ends_at) : null
  return (starts == null || starts <= now) && (ends == null || ends > now)
}

/** Read-only report. Returns true when the shop is as wanted. */
async function verify(token: string): Promise<boolean> {
  const shop = await readShop(token)
  const want = buildTrioPromotions().promotions
  const full = await Promise.all(shop.live.map((p) => fullPromo(token, p.id)))
  const problems = trioDrift(full, want)
  if (!shop.liveCampaigns.length) problems.push(`campaign ${TRIO_CAMPAIGN}: not found`)
  const linked = full.filter((p) => asObj(p.campaign).campaign_identifier !== TRIO_CAMPAIGN).map((p) => `${String(p.code)}: not in campaign ${TRIO_CAMPAIGN}`)
  problems.push(...linked)
  const sunday = await sundayState(token, shop.sunday)
  if (sunday !== "ok") problems.push(`${SUNDAY_CODE}: trio rule ${sunday}`)

  console.log(problems.length ? "NOT as wanted:" : "Babe Trio: the shop is as wanted (three promotions, campaign, Sunday rule).")
  for (const p of problems) console.log(`  - ${p}`)
  if (shop.tests.length) console.log(`Test copies still there: ${shop.tests.map((p) => String(p.code)).join(", ")} (--cleanup-test)`)

  // Anything else automatic that is running comes off on top of the trio if it reaches these products.
  const now = Date.now()
  const others = shop.promos.filter((p) => p.is_automatic === true && !String(p.code).startsWith(TRIO_CODE_PREFIX) && runsNow(p, now))
  console.log(`\nOther automatic promotions running now (${others.length}):`)
  for (const p of others) {
    const am = asObj(p.application_method)
    console.log(`  ${String(p.code)}: ${String(am.type)} ${String(am.value)} on ${String(am.target_type)}`)
  }
  return problems.length === 0
}

async function main(): Promise<void> {
  const token = await login()

  if (mode === "verify") {
    if (!(await verify(token))) process.exit(1)
    return
  }

  const shop = await readShop(token)

  if (mode === "dry") {
    console.log("== Babe Trio: DRY RUN, nothing is written ==\n")
    console.log(JSON.stringify(buildTrioPromotions(), null, 2))
    console.log(`\nIn the shop now: ${shop.live.length} live promotion(s), ${shop.liveCampaigns.length} campaign(s), ${shop.tests.length} test copy(ies).`)
    console.log(`${SUNDAY_CODE} trio rule: ${await sundayState(token, shop.sunday)}`)
    console.log("Re-run with --verify, --apply, --test --tester-email <email>, --cleanup-test or --delete.")
    return
  }

  if (mode === "cleanup-test") {
    for (const p of shop.tests) { await http("DELETE", `/admin/promotions/${String(p.id)}`, { token }); console.log(`  deleted promotion ${String(p.code)}`) }
    for (const c of shop.testCampaigns) { await http("DELETE", `/admin/campaigns/${String(c.id)}`, { token }); console.log(`  deleted campaign ${TRIO_TEST_CAMPAIGN}`) }
    for (const g of shop.groups) { await http("DELETE", `/admin/customer-groups/${String(g.id)}`, { token }); console.log(`  deleted customer group ${TRIO_TEST_GROUP}`) }
    // Read the shop again: say "done" only when the copies are really gone.
    const after = await readShop(token)
    if (after.tests.length || after.testCampaigns.length || after.groups.length) {
      console.error(`NOT clean: ${after.tests.length} test promotion(s), ${after.testCampaigns.length} test campaign(s), ${after.groups.length} tester group(s) still in the shop.`)
      process.exit(1)
    }
    console.log(shop.tests.length || shop.testCampaigns.length || shop.groups.length ? "Cleanup done. Cancel any test orders in dollup-admin." : "Nothing to clean: no test copies in the shop.")
    return
  }

  if (mode === "delete") {
    for (const p of shop.live) { await http("DELETE", `/admin/promotions/${String(p.id)}`, { token }); console.log(`  deleted promotion ${String(p.code)}`) }
    for (const c of shop.liveCampaigns) { await http("DELETE", `/admin/campaigns/${String(c.id)}`, { token }); console.log(`  deleted campaign ${TRIO_CAMPAIGN}`) }
    // Read the shop again: "the price is off" is only true when no trio promotion is left.
    const after = await readShop(token)
    if (after.live.length || after.liveCampaigns.length) {
      console.error(`The trio price is STILL ON: ${after.live.map((p) => String(p.code)).join(", ") || "no promotion"}, ${after.liveCampaigns.length} campaign(s) left in the shop.`)
      process.exit(1)
    }
    if (!shop.live.length && !shop.liveCampaigns.length) console.log("Nothing to delete: the trio was not in the shop.")
    console.log(`The trio price is off. The trio rule on ${SUNDAY_CODE} stays (the backend's code expects it): those products still get no Sunday 10%.`)
    console.log("Take the card off the homepage too, or it promises a price the bag no longer gives.")
    return
  }

  if (mode === "test") {
    if (shop.tests.length || shop.testCampaigns.length) { console.error("Test copies already exist. Run --cleanup-test first."); process.exit(1) }
    const email = opt("tester-email")
    if (!email) throw new Error("--test needs --tester-email <email>")
    const minutes = Number(opt("minutes") ?? 90)
    if (!Number.isFinite(minutes) || minutes <= 0) throw new Error("--minutes must be a positive number")
    const customers = asArr((await http("GET", `/admin/customers?email=${encodeURIComponent(email)}&fields=id,email`, { token })).customers).map(asObj)
    const customer = customers.find((c) => String(c.email).toLowerCase() === email.toLowerCase())
    if (!customer) throw new Error(`No customer with email ${email}`)
    let groupId = String(shop.groups[0]?.id ?? "")
    if (!groupId) groupId = String(asObj((await http("POST", "/admin/customer-groups", { token, body: { name: TRIO_TEST_GROUP } })).customer_group).id)
    await http("POST", `/admin/customer-groups/${groupId}/customers`, { token, body: { add: [String(customer.id)] } })
    const now = Date.now()
    const copy = buildTrioPromotions({ testerGroupId: groupId, startsAt: muIso(now), endsAt: muIso(now + minutes * 60_000) })
    const campaign = asObj((await http("POST", "/admin/campaigns", { token, body: copy.campaign })).campaign)
    for (const p of copy.promotions) {
      await http("POST", "/admin/promotions", { token, body: { ...p, campaign_id: String(campaign.id) } })
      console.log(`  created ${p.code}`)
    }
    console.log(`Window ${copy.campaign.starts_at} -> ${copy.campaign.ends_at}. The tester must be signed in on the website. Clean up with --cleanup-test.`)
    console.log(`For the Sunday check, add the Sunday tester copy too: scripts/website-sunday-test.ts --apply --tester-email ${email}`)
    return
  }

  // apply
  if (shop.live.length || shop.liveCampaigns.length) {
    console.error("The trio is already in the shop. Run --verify to compare, or --delete first.")
    process.exit(1)
  }
  const day = muDay(Date.now())
  if ((day === 0 || day === 6) && !flag("any-day")) {
    console.error("Not on a Saturday or Sunday: a Sunday rule that differs from the backend's code alarms the hourly job, and the 10% is running. (--any-day to do it anyway.)")
    process.exit(1)
  }
  // The Sunday rule first: if anything below fails, the worst case is no Sunday 10% on five products.
  const sunday = await sundayState(token, shop.sunday)
  if (sunday === "missing" && shop.sunday) {
    await http("POST", `/admin/promotions/${String(shop.sunday.id)}/target-rules/batch`, { token, body: { create: [SUNDAY_TRIO_RULE] } })
    console.log(`  ${SUNDAY_CODE}: trio rule added`)
  } else if (sunday !== "ok") {
    console.error(`${SUNDAY_CODE}: trio rule is "${sunday}". Not touching it, and not creating the trio: fix that first.`)
    process.exit(1)
  }
  const want = buildTrioPromotions()
  const campaign = asObj((await http("POST", "/admin/campaigns", { token, body: want.campaign })).campaign)
  for (const p of want.promotions) {
    await http("POST", "/admin/promotions", { token, body: { ...p, campaign_id: String(campaign.id) } })
    console.log(`  created ${p.code}`)
  }
  console.log("")
  if (!(await verify(token))) process.exit(1)
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1) })
