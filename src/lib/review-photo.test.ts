// Covers the review photo size maths. Run with `npx tsx src/lib/review-photo.test.ts`.
// resizeToJpeg itself needs a browser canvas, so the smoke test covers it.
import { dataUrlToBase64, fitWithin } from "./review-photo"

let ok = true
function check(label: string, got: unknown, exp: unknown): void {
  const pass = JSON.stringify(got) === JSON.stringify(exp)
  if (!pass) { ok = false; console.error("FAIL", { label, got, exp }) }
}

// fitWithin: longest side down to max, aspect kept, never upscaled
check("iPhone landscape 4032x3024", fitWithin(4032, 3024, 1600), { w: 1600, h: 1200 })
check("iPhone portrait 3024x4032", fitWithin(3024, 4032, 1600), { w: 1200, h: 1600 })
check("small photo unchanged", fitWithin(800, 600, 1600), { w: 800, h: 600 })
check("exactly max unchanged", fitWithin(1600, 1600, 1600), { w: 1600, h: 1600 })
check("odd ratio rounds", fitWithin(3000, 1999, 1600), { w: 1600, h: 1066 })

// dataUrlToBase64: the upload body takes the bytes without the data: prefix
check("strips the prefix", dataUrlToBase64("data:image/jpeg;base64,/9j/4AAQ"), "/9j/4AAQ")
check("no prefix -> as is", dataUrlToBase64("/9j/4AAQ"), "/9j/4AAQ")

if (!ok) process.exit(1)
console.log("review-photo: all checks passed")
