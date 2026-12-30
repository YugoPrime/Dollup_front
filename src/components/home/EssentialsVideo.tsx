"use client";

import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ESSENTIALS_VIDEO, shouldPlay } from "@/lib/essentials-video";

type Choice = "play" | "pause" | null;

function wantsCalm(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches || connection?.saveData === true;
}

/** Plays by itself, without sound, while it is on screen. Nothing downloads until it first plays (preload="none"). */
export function EssentialsVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const choiceRef = useRef<Choice>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  // A refused play() (iPhone Low Power Mode) leaves the still picture and the Play button.
  const start = (video: HTMLVideoElement) => {
    video.muted = true; // React does not write the muted attribute, and autoplay needs it
    video.play().catch(() => {});
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries[entries.length - 1].isIntersecting;
        if (shouldPlay({ visible, choice: choiceRef.current, calm: wantsCalm() })) start(video);
        else video.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    choiceRef.current = video.paused ? "play" : "pause";
    if (video.paused) start(video);
    else video.pause();
  };

  return (
    <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-champagne-50 shadow-[0_4px_10px_rgba(229,96,74,0.08)] md:aspect-auto md:h-[592px]">
      {/* The still picture sits under the video, so it can load lazily (a poster attribute can't). */}
      <Image
        src={ESSENTIALS_VIDEO.poster}
        alt="Four dresses, each with what goes under it: Rabbit Bra, Lace-Up Bra, Boob Tape and Body Glue"
        fill
        sizes="(max-width: 768px) 100vw, 333px"
        className="object-cover object-center"
      />
      {!failed && (
        <>
          <video
            ref={videoRef}
            src={ESSENTIALS_VIDEO.src}
            aria-label="Video without sound: a backless, a strapless, a plunging and an off-shoulder dress, and what to wear under each"
            muted
            loop
            playsInline
            disablePictureInPicture
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pause the video" : "Play the video"}
            className="absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full border border-champagne-200 bg-cream-50/95 text-ink transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-700"
          >
            {playing ? (
              <Pause aria-hidden="true" className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={0} />
            ) : (
              <Play aria-hidden="true" className="ml-0.5 h-[18px] w-[18px]" fill="currentColor" strokeWidth={0} />
            )}
          </button>
        </>
      )}
    </div>
  );
}
