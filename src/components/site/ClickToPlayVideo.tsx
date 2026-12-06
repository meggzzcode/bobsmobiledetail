import { useState } from "react";
import { Play } from "lucide-react";
import { isApprovedImage } from "@/content";
import {
  rejectedMedia,
  videoManifest,
  type RejectedMedia,
  type VideoEntry,
  type VideoManifest,
} from "@/lib/media";

/**
 * The poster of a clip that may be shown: the clip is in the video manifest (the processing step has
 * seen it and made a poster), the owner has confirmed it (same rule as photos), and it was not rejected.
 */
export function usableVideo(
  src: string | undefined,
  manifest: VideoManifest = videoManifest,
  rejected: RejectedMedia[] = rejectedMedia,
  approved: (s: string) => boolean = (s) => isApprovedImage(s),
): VideoEntry | undefined {
  const s = src?.trim();
  if (!s) return undefined;
  const e = manifest[s];
  if (!e || !e.poster) return undefined;
  if (rejected.some((r) => r.path === s)) return undefined;
  return approved(s) ? e : undefined;
}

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
 * when the clip is unknown, unconfirmed or rejected, so the page just shows its still photo.
 */
export function ClickToPlayVideo({ src, label, className = "", manifest, rejected }: Props) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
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
          autoPlay
          aria-label={label}
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full bg-ink object-contain"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play video: ${label}`}
          className="group absolute inset-0 block size-full"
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
