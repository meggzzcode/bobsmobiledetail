import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { usableVideo } from "@/content";
import type { RejectedMedia, VideoManifest } from "@/lib/media";

export { usableVideo };

interface Props {
  src: string;
  /** What the clip shows, for the play button's name. */
  label: string;
  className?: string;
  manifest?: VideoManifest;
  rejected?: RejectedMedia[];
}

/**
 * Tap-to-play clip. Before the tap there is only the poster picture and a button: no <video>, no
 * download. After the tap a normal video with controls starts (plays inline on phones, preload
 * none). Never autoplays, never loops in the background, never reacts to scrolling. Renders nothing
 * when the clip is unknown, has no poster, is not publishable or was rejected, so the page just shows its still photo.
 */
export function ClickToPlayVideo({ src, label, className = "", manifest, rejected }: Props) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Playback starts only because the visitor tapped the poster button (no autoplay attribute anywhere).
  useEffect(() => {
    if (playing) void videoRef.current?.play?.()?.catch?.(() => undefined);
  }, [playing]);
  const entry = usableVideo(src, manifest, rejected);
  if (!entry || failed) return null;
  const ratio = entry.w && entry.h ? `${entry.w} / ${entry.h}` : "16 / 9";
  return (
    <div
      className={`relative overflow-hidden bg-ink ${className}`}
      style={{ aspectRatio: ratio }}
      data-video-state={playing ? "playing" : "poster"}
    >
      {playing ? (
        <video
          src={src}
          poster={entry.poster}
          controls
          playsInline
          preload="none"
          ref={videoRef}
          aria-label={label}
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full bg-ink object-contain"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play video: ${label}`}
          className="group absolute inset-0 block size-full focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
        >
          <img
            src={entry.poster}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
          <PlayBadge className="absolute top-1/2 left-1/2 size-16 -translate-x-1/2 -translate-y-1/2" />
        </button>
      )}
    </div>
  );
}

/** Still, decorative play symbol (no animation, so nothing to switch off for reduced motion). */
export function PlayBadge({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid place-items-center rounded-full bg-ink/75 text-white ring-1 ring-white/70 ${className}`}
    >
      <Play className="size-1/2 translate-x-[6%] fill-current" />
    </span>
  );
}
