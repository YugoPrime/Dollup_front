# Homepage "Babe essentials": the Babe Trio, three for Rs 1,000

Approved by Rahvi on 31 Dec 2026 ("Trio items get no Sunday 10% at all. Go"). Plan:
`docs/superpowers/plans/2026-12-31-babe-trio.md`.

Rahvi, 30 Dec 2026: "Improve UI/UX, need to be amazing experience and sell more, also put a bundle offer in place:
1 butterfly bra, 1 rabbit bra, 1 tape for Rs.1000". On 31 Dec, after three previews (canvas `D5eu67t8tf9bJLBbqft2yU`,
boards `EssTrio-*`): "I like the A", "Website sunday no stack", "Yes ok for glue". Board `EssTrio-A-Glue` shows the
look to build. Nothing goes live without a separate OK.

**Why:** the section shows four products and sells them one at a time, with no button and no reason to take more than
one. The trio gives one clear offer (save Rs 375) and one button.

## Approaches
Look:
- **A (picked): today's video + list stay, a trio card joins under the list.**
- B: one big card, the offer first, the list gone. Turned down.
- C: a tick on every row, the price follows. Turned down.

Price:
- **Automatic discounts in the shop (picked):** no new product, stock stays on the three real products, and the price
  applies however she adds them (the card's button or one by one). September's essentials bundle worked this way.
- A separate "trio" product with its own code: a second stock count to keep right, and 8 shade/size mixes. Not chosen.
- A price shown by the website only: the bag would charge full price. Not possible.

## The trio
| Slot | Row | Products that count | Off | In the bag |
|---|---|---|---|---|
| rabbit | Backless? | Rabbit Bra IS520, then Adhesive Breast Lift Pads IS2499 (same shape) | Rs 100 | Rs 275 |
| bra | Strapless? | Lace-Up Adhesive Bra IS2500 (the butterfly bra under its new code); IS522 also counts (1 left) | Rs 125 | Rs 325 |
| tape | Plunging? | Boob Tape IS1361 | Rs 150 | Rs 400 |

Rs 1,375 → Rs 1,000, she saves Rs 375. Any shade, any size, shades can be mixed. One trio price per order. No end date.
Delivery rules don't change (free home delivery from Rs 1,500 of items after discounts).

Product ids: IS520 `prod_01KQPNEG4HP2VQ6AGSTZ10ZBKM`, IS2499 `prod_01M87DYN36ZYYK9A0TZQFSARNM`,
IS2500 `prod_01M87DYN9B475NAZ5SBB35NPT9`, IS522 `prod_01KQPNEH5137C34ZT819XTW7WD`,
IS1361 `prod_01KQPN0YQFEWSA0WXYAQX0N4YF`. Body Glue IS2382 `prod_01KQPNE5R0A8JWM6HEEC2CJ2NP` is not part of the trio.

## What she sees (homepage section)
- Header, video and the four rows as today. The three trio rows carry a small "In the trio" tag. The video keeps
  its size and shape (a taller frame would crop the words in it) and sits centred beside the list and card, as on
  the board.
- Under the rows, a champagne card:
  - three round photos, "The Babe Trio", "All three for Rs 1,000", struck "Rs 1,375", "you save Rs 375";
  - **Shade**: Nude or Black. One pick for all three; the row photos and the card photos follow it. Starts on Nude;
  - **Bra size**: S/M or L/XL. Nothing is picked at the start (my call: a pre-picked size sends wrong sizes). Pressing
    the button without a size shows "Pick your bra size" in the card's message line (under the button on a phone)
    and puts the focus on the first size;
  - a tick, off at the start: "Slipping? Add the Body Glue Roll-On", "+ Rs 650", and "delivery becomes free" only
    when trio price + glue price reaches the free-delivery amount (true from 1 Jan, when the glue is Rs 650 again);
  - the site's Add to Bag pill: "Rs 1,000 · Add the trio"; with the tick "Rs 1,650 · Add all four". While adding:
    "Adding…", then "Added" and the bag opens;
  - the trio price counts once per order. With a trio already in the bag the pill reads "Rs 1,375 · Add another
    trio" and the message line says "The trio price counts once per order. Another trio is Rs 1,375." (added after
    the review, 31 Dec: the pill must not promise Rs 1,000 for a second trio. Whether a second trio should also be
    Rs 1,000 is Rahvi's call and would need other price rules.)
- Photos per shade come from the product's own photos: the one whose file name contains `-nude` or `-black`, else
  the thumbnail. The Body Glue keeps its one photo. The preview that made the board is the visual reference, not code
  to merge: branch `spike/essentials-trio-previews` (worktree `.worktrees/essentials-bundle`, uncommitted),
  `src/components/home/essentials-preview/EssentialsPreview.tsx` (`VariantA`) and `src/app/preview-essentials/page.tsx`
  (photo pick, crops).
- All numbers come from the live prices: struck price = the three live prices added up, trio price = that sum less
  Rs 375. A shade or size with no stock can't be picked. If a slot has nothing to sell, or no shade and size can
  be had in all three slots, the card is not shown and the rows stay. If the glue is sold out, the tick is not shown.
- A piece that has sizes (the bra, the pads) is only ever added in the size she picked. A size the shop spells
  another way than S/M or L/XL counts as not available (upper or lower case doesn't matter); it is never swapped
  for another size.
- The rabbit slot adds IS520 in the picked shade; if that shade is sold out it adds IS2499 in the picked shade and
  bra size.
- If one of the adds fails, the bag closes and the card says which piece ("Could not add the Boob Tape. The rest
  is in your bag: try again, or change your picks."). What was added stays in the bag. Pressing again adds only what
  is missing. If she changed shade, size or the tick in between, the pieces from the failed press that she no longer
  asks for are taken back out (after the new ones are in), so the bag ends with the trio she picked, once. What she
  put in the bag herself is never removed.

## The bag and checkout
- The bag already shows each line at what she pays: Rs 275, Rs 325, Rs 400.
- New row "Babe Trio −Rs 375" in the bag and in the checkout summary, taken out of "Offers & gifts" / "Bundle &
  offers", the way "Website Sunday" has its own row.

## The price in Medusa
Campaign `babe-trio` (no end date) with three automatic promotions, one per slot: `BABE-TRIO-RABBIT`,
`BABE-TRIO-BRA`, `BABE-TRIO-TAPE`.
- Rules, the same on all three (all must hold): website carts only (`metadata.cart_type eq instock`), and one rule
  per slot `items.product.id in [that slot's products]`, so all three slots must be in the bag.
- Discount: `fixed`, `target_type: items`, `allocation: across`, value = the slot's amount, target rule
  `items.product.id in [that slot's products]`.
- Why three and not one: one Rs 375 discount spread over the lines gives Rs 327.27 / 272.73 / 400.00 in the bag. Three
  give whole rupees on every line and the same total. Known rare case: two lines in one slot (two sizes of the bra)
  split that slot's amount by line value, with cents on the lines (62.50 + 62.50, or 83.33 + 41.67 for 2 + 1). The
  order total stays whole, and the order-completion alert only looks at Sunday discounts, so it stays quiet.
- Other discounts on these products: none is active (live shop read on 30 Dec: the tape and glue buy-one-get-one, the
  cuff gift and September's bundle all ended). At checkout a promo code or reward points still come off on top, as
  on any product (my call); a gift voucher pays for an order without discounting it. A later automatic promotion
  that includes these products would also come off on top of the trio:
  `--verify` lists every active automatic promotion that can touch the five products.
- **Website Sunday, no stacking:** the Sunday promotion gets a second target rule `items.product.id ne [the five
  trio products]`. On Sundays the trio stays Rs 1,000 and the rest of the bag still gets its 10%.
  **Consequence (confirmed by Rahvi, 31 Dec):** those products also get no Sunday 10% when bought alone. Medusa can't tell
  "in a trio" from "alone" on one promotion. The other way (10% stays on singles) needs three more Sunday promotions
  and changes to the rounding code; not built unless asked.
  This needs the backend: `desiredApplicationMethod` in `src/lib/website-sunday.ts` of `dollup-medusa`, its unit
  test, a backend deploy, and the live promotion's target rules patched to match. The hourly job (minute 20) never
  rewrites target rules: it only reports a difference between code and live promotion, and on a Saturday it adds
  "tomorrow the 10% is NOT set". So deploy and patch between two :20 runs, on a day that is not Saturday or Sunday.
  The file is on `origin/master` (`e14183a`) but not in the local backend checkout: cut the backend branch from
  `origin/master` in `Backend/dollup-medusa/.worktrees/`, after checking which commit is live.
  The Sunday bar's small print (`websiteSundayBarCopy` in `src/lib/website-sunday.ts`, today "Website orders only ·
  toys not included") names the trio too (my call): "toys and Babe Trio items not included", if it fits the bar at
  390 px; same for any other place on the site that lists what Sunday leaves out.
- **DM orders (my call, to confirm):** not automatic. Orders keyed in dollup-admin never carry `cart_type`, same as
  Website Sunday. The team gives the price by hand if they want to.
- Free delivery (`FREE`, item total from Rs 1,500) is untouched: the trio alone pays delivery, trio + glue at Rs 650
  does not.

## Not in this build
No trio page, no trio in the ad or stories, no "add one more for the trio" line in the bag, no change to the video,
no clean-up of September's bundle code (`essentials-bundle.ts`, off since 20 Sep).

## Tasks
Storefront (`DUB-front`, branch `feat/babe-trio` off `origin/master`):
1. `src/lib/babe-trio.ts` + `babe-trio.test.ts` (plain `tsx` script, like `essentials-video.test.ts`): slots, amounts,
   what is offered (shades, sizes, prices, photos per shade), which variant each slot adds, the glue add-on and its
   free-delivery line, `trioSavings(cart)`.
2. `BabeEssentials.tsx` (server) hands trimmed data to a new client part holding the rows and the card (shade is
   shared); `EssentialsSkeleton` gets the card's space.
3. Bag and checkout: the "Babe Trio" row. Sunday bar small print.
4. `src/lib/babe-trio-promotion.ts` (pure) + `scripts/babe-trio-promotion.ts`, same shape as
   `scripts/advent-promotions.ts`: dry run by default, `--verify`, `--apply` (campaign, three promotions, the Sunday
   target rule), `--test --tester-email` (copies limited to a tester group), `--cleanup-test`, `--delete`.
Backend (`Backend/dollup-medusa`, own branch): 5. the Sunday target rule + unit test.

## Checks
- Tests, `tsc --noEmit`, lint, build; no regex lookbehind in client chunks.
- Browser at 390 and 1440 on a local copy behind the read-only proxy: card, shade swap, size prompt, tick, sold-out
  cases, keyboard, reduced motion, no console errors. The add itself is checked with the request answered locally
  (nothing reaches the shop).
- Before public: tester-group copies on the live shop. Three products in a real bag = Rs 275 + 325 + 400 = Rs 1,000;
  with the Sunday test copy on, still Rs 1,000 and a dress gets its 10%; with the glue, delivery is free.

## Going live (only on Rahvi's "put it live", not on a Saturday or Sunday)
1. Backend deploy (Sunday rule in code), right after a :20 run. 2. Before the next :20: `--apply` (campaign, three
promotions, Sunday target rule), then `--verify`.
3. A real bag on the live site with the three products = Rs 1,000. 4. Merge + deploy the storefront. 5. Live checks
(every script and style file 200, the card works at 390 and 1440).
The promotions come before the storefront: the other way round, the card would promise a price the bag doesn't give.
To stop the offer: take the card off first (revert + deploy, then up to 5 minutes of page cache), then `--delete`.
The other order leaves the card promising Rs 1,000 while the bag charges Rs 1,375. Only when the price itself is
wrong and must stop at once: `--delete` first, the card straight after.
