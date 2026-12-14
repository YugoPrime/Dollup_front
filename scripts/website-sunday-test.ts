// Owner-run: a tester-only copy of the Website Sunday 10% for a live check on
// a weekday (spec docs/superpowers/specs/2026-12-14-website-sunday-design.md).
//   npx tsx scripts/website-sunday-test.ts                                   dry run (read-only)
//   npx tsx scripts/website-sunday-test.ts --apply --tester-email <email> [--minutes 90]
//                                                                            WRITES: tester group + WEBSITE-SUNDAY-TEST-1 now→now+minutes
//   npx tsx scripts/website-sunday-test.ts --cleanup                         WRITES: delete the test promotion, campaign and group
// Writes happen only when their flag is passed. Credentials are never printed.
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import {
  SUNDAY_TEST_CAMPAIGN,
  SUNDAY_TEST_CODE,
  SUNDAY_TEST_GROUP,
  buildSundayTestCopy,
} from "../src/lib/website-sunday-promotion"

type Json = Record<string, unknown>
const UA = "curl/8.5.0" // Cloudflare blocks default client user agents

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
if (flag("apply") && flag("cleanup")) {
  console.error("Pick one: --apply or --cleanup")
  process.exit(2)
}
const mode = flag("apply") ? "apply" : flag("cleanup") ? "cleanup" : "dry"
const env = loadEnv()

const asObj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {})
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

async function http(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<Json> {
  const isLogin = method === "POST" && path === "/auth/user/emailpass"
  if (method !== "GET" && !isLogin && mode === "dry") throw new Error(`Refusing ${method} ${path}: dry run is read-only`)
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

async function findTestCopies(token: string) {
  const promos = asArr((await http("GET", `/admin/promotions?code=${SUNDAY_TEST_CODE}&fields=id,code`, { token })).promotions).map(asObj)
  const camps = asArr((await http("GET", `/admin/campaigns?limit=100&fields=id,campaign_identifier`, { token })).campaigns)
    .map(asObj)
    .filter((c) => c.campaign_identifier === SUNDAY_TEST_CAMPAIGN)
  const groups = asArr((await http("GET", `/admin/customer-groups?name=${SUNDAY_TEST_GROUP}&fields=id,name`, { token })).customer_groups)
    .map(asObj)
    .filter((g) => g.name === SUNDAY_TEST_GROUP)
  return { promos, camps, groups }
}

async function toysCategoryId(token: string): Promise<string> {
  const rows = asArr((await http("GET", `/admin/product-categories?handle=toys&fields=id,handle`, { token })).product_categories).map(asObj)
  const toys = rows.find((r) => r.handle === "toys")
  if (!toys) throw new Error('Category "toys" not found')
  return String(toys.id)
}

const muIso = (ms: number) => new Date(ms + 4 * 3600_000).toISOString().replace(/\.\d{3}Z$/, "+04:00")

async function main(): Promise<void> {
  const token = await login()
  const found = await findTestCopies(token)

  if (mode === "cleanup") {
    for (const p of found.promos) { await http("DELETE", `/admin/promotions/${String(p.id)}`, { token }); console.log(`  deleted promotion ${String(p.code)}`) }
    for (const c of found.camps) { await http("DELETE", `/admin/campaigns/${String(c.id)}`, { token }); console.log(`  deleted campaign ${SUNDAY_TEST_CAMPAIGN}`) }
    for (const g of found.groups) { await http("DELETE", `/admin/customer-groups/${String(g.id)}`, { token }); console.log(`  deleted customer group ${SUNDAY_TEST_GROUP}`) }
    console.log("Cleanup done. Cancel any test orders in dollup-admin.")
    return
  }

  const toys = await toysCategoryId(token)
  const minutes = Number(opt("minutes") ?? 90)
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error("--minutes must be a positive number")
  const now = Date.now()
  const window = { startsAt: muIso(now), endsAt: muIso(now + minutes * 60_000) }

  if (mode === "dry") {
    const copy = buildSundayTestCopy({ toysCategoryId: toys, testerGroupId: "<tester group>", ...window })
    console.log("== Website Sunday tester copy: DRY RUN, nothing is written ==\n")
    console.log(JSON.stringify(copy, null, 2))
    console.log(`\nExisting test copies: ${found.promos.length} promotion(s), ${found.camps.length} campaign(s), ${found.groups.length} group(s).`)
    console.log("Re-run with --apply --tester-email <email> to create, --cleanup to remove.")
    return
  }

  // apply
  if (found.promos.length || found.camps.length) {
    console.error("Test copies already exist. Run --cleanup first.")
    process.exit(1)
  }
  const email = opt("tester-email")
  if (!email) throw new Error("--apply needs --tester-email <email>")
  const customers = asArr((await http("GET", `/admin/customers?email=${encodeURIComponent(email)}&fields=id,email`, { token })).customers).map(asObj)
  const customer = customers.find((c) => String(c.email).toLowerCase() === email.toLowerCase())
  if (!customer) throw new Error(`No customer with email ${email}`)
  let groupId = String(found.groups[0]?.id ?? "")
  if (!groupId) groupId = String(asObj((await http("POST", "/admin/customer-groups", { token, body: { name: SUNDAY_TEST_GROUP } })).customer_group).id)
  await http("POST", `/admin/customer-groups/${groupId}/customers`, { token, body: { add: [String(customer.id)] } })
  const copy = buildSundayTestCopy({ toysCategoryId: toys, testerGroupId: groupId, ...window })
  const campaign = asObj((await http("POST", "/admin/campaigns", { token, body: copy.campaign })).campaign)
  const promo = asObj((await http("POST", "/admin/promotions", { token, body: { ...copy.promotion, campaign_id: String(campaign.id) } })).promotion)
  console.log(`CREATED ${SUNDAY_TEST_CODE} promo=${String(promo.id)} campaign=${String(campaign.id)} group=${groupId}`)
  console.log(`Window ${window.startsAt} -> ${window.endsAt}. The tester must be signed in on the website. Clean up with --cleanup.`)
}

main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1) })
