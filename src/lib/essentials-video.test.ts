// The homepage essentials list (video + four questions). Plain script: `npx tsx src/lib/essentials-video.test.ts`.
import { ESSENTIALS_HANDLES, ESSENTIALS_VIDEO, essentialsRows, shouldPlay } from "./essentials-video"
import customImageLoader from "./image-loader"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

const product = (handle: string, stock: number) => ({ handle, variants: [{ manage_inventory: true, inventory_quantity: stock }] })
const rows = (list: ReturnType<typeof product>[]) => essentialsRows(list).map((r) => [r.ask, r.product.handle])
const all = [product("is520", 29), product("is2499", 190), product("is2500", 187), product("is1361", 183), product("is2382", 82)]

check("handles looked up", ESSENTIALS_HANDLES, ["is520", "is2499", "is2500", "is1361", "is2382"])

// Rows: the video's order, whatever order the products come in.
const full = [["Backless?", "is520"], ["Strapless?", "is2500"], ["Plunging?", "is1361"], ["Slipping?", "is2382"]]
check("four rows", rows(all), full)
check("order comes from the video", rows([...all].reverse()), full)
check("rabbit bra sold out: the same shape steps in", rows([product("is520", 0), ...all.slice(1)])[0], ["Backless?", "is2499"])
check("both sold out: no row", rows([product("is520", 0), product("is2499", 0), ...all.slice(2)]).map((r) => r[0]), ["Strapless?", "Plunging?", "Slipping?"])
check("a product that failed to load: no row", rows(all.filter((p) => p.handle !== "is2500")).map((r) => r[0]), ["Backless?", "Plunging?", "Slipping?"])
check("upper-case handle", rows([product("IS1361", 5)]), [["Plunging?", "IS1361"]])
check("nothing", rows([]), [])

// Playing: on screen, and either she asked for it or nothing says stay still.
const at = (visible: boolean, choice: "play" | "pause" | null, calm: boolean) => shouldPlay({ visible, choice, calm })
check("on screen", at(true, null, false), true)
check("off screen", [at(false, null, false), at(false, "play", false)], [false, false])
check("she paused it", at(true, "pause", false), false)
check("reduced motion or data saver", at(true, null, true), false)
check("reduced motion, but she pressed play", at(true, "play", true), true)

// The still picture must not match the image loader's "-800w.webp" rule: those files don't exist for it.
check("video is an mp4 on the CDN", /^https:\/\/cdn\.dollupboutique\.com\/homepage\/essentials-video\/v\d+\/video\.mp4$/.test(ESSENTIALS_VIDEO.src), true)
check("poster is resized by Cloudflare", customImageLoader({ src: ESSENTIALS_VIDEO.poster, width: 750 }).includes("/cdn-cgi/image/width=800,"), true)

console.log(ok ? "ALL PASS" : "SOME FAILED")
if (!ok) process.exit(1)
