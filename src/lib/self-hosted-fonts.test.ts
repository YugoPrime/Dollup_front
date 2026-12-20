// The storefront's fonts are self-hosted (src/app/fonts). next/font/google
// fetches from Google during `next build`, and Google sometimes answers with
// /l/font?kit=… URLs that Turbopack can't read (vercel/next.js#99114): the
// Coolify deploy then fails at random. Keep Google out of the build.
// Plain script, run from the repo root: `npx tsx src/lib/self-hosted-fonts.test.ts`.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const src = join(process.cwd(), "src")
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [path] : []
  })
}

const imports = /from\s+["']next\/font\/google["']|import\(\s*["']next\/font\/google["']/
const offenders = sourceFiles(src)
  .filter((f) => imports.test(readFileSync(f, "utf8")))
  .map((f) => f.slice(src.length + 1).replace(/\\/g, "/"))
check("nothing imports next/font/google", offenders, [])

const appDir = join(src, "app")
const layout = readFileSync(join(appDir, "layout.tsx"), "utf8")
const paths = [...layout.matchAll(/path:\s*"(\.\/fonts\/[^"]+)"/g)].map((m) => m[1]).sort()
check("layout.tsx font files", paths, [
  "./fonts/dm-sans-latin.woff2",
  "./fonts/playfair-display-latin-400-italic.woff2",
  "./fonts/playfair-display-latin-400.woff2",
])
check("every font file exists", paths.filter((p) => !existsSync(join(appDir, p))), [])

if (ok) console.log("ALL PASS")
else process.exit(1)
