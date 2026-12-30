# Homepage "Babe essentials": video + question list

Approved by Rahvi on 30 Dec 2026 ("go with the video + question list"), option B of three previews
(canvas `D5eu67t8tf9bJLBbqft2yU`, boards `EssVideo-*`). Goes live only after a separate OK.

**Why:** the four under-dress essentials have a video made for Meta. On the homepage it shows what each one is for,
and the list beside it repeats the same four words, so a shopper taps the problem she just saw.

## Approaches
- A: the video as the big tile, four product tiles beside it. Turned down.
- **B (picked): the video, then a list: Backless? Strapless? Plunging? Slipping?, each opening its product.**
- C: today's tiles stay, a small card opens the video full screen. Turned down.

## What it does
- Same header as today. Phone: video 4:5 full width, list under it. From 768 px: video 333 x 592 on the left, list right.
- Rows: photo, question, product name, live price. The whole row is the link.
- Row products: Rabbit Bra IS520 (then IS2499, same shape, when IS520 sells out), Lace-Up Bra IS2500, Boob Tape
  IS1361, Body Glue IS2382. A row with nothing in stock is left out; no rows at all = no section.
- The video plays by itself with no sound while at least 35% of it is on screen, loops, and stops when it leaves.
  Pause/Play button, 44 px. Her choice wins over autoplay.
- Reduced motion or data saver on: no autoplay, the still picture and a Play button.
- Nothing is downloaded until it plays. If it can't load, the still picture stays and the button goes.

## The video
- A website version of the ad, 17 s, 720x1280, no sound track: no prices (the page shows the live ones), no
  "DM us to order" ending. Source: `campaigns/2026-12-essentials-ad/website-cut/`.
- Hosted on `cdn.dollupboutique.com/homepage/essentials-video/v1/`. Not in `public/`: dollupboutique.com answers a
  partial download with the whole file, and iPhones refuse to play video from such a server. The CDN answers 206.
- Files there are cached for a year: a new version gets a new folder (`v2`), never the same name.

## Tasks
1. `src/lib/essentials-video.ts` + test: `ESSENTIALS_QUESTIONS`, `ESSENTIALS_HANDLES`, `essentialsRows()`, `shouldPlay()`.
2. `EssentialsVideo.tsx` (client), `BabeEssentials.tsx`, `EssentialsSkeleton`, `listEssentials` handles, CSP `media-src`.
3. Check: tests, `tsc`, lint, build, then a real browser at 390 and 1440 (plays, pauses off screen, button, reduced
   motion, broken video, links, no console errors).
4. After Rahvi's OK: upload the two files, check 206 on the video, merge, deploy, check the live page.
