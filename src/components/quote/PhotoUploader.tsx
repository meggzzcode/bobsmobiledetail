import { useEffect, useState } from "react";
import { Camera, Smartphone, X } from "lucide-react";
import { btn } from "@/components/site/btn";
import { QrCode } from "@/components/site/qr-code";
import type { PhotoState } from "@/features/photos/use-photos";
import { MAX_PHOTOS } from "@/shared/photo";
import { Tag } from "./ui";

const POLL_MS = 5000;

/** The phone page for a session. The token sits after "#", so it is never sent to a server log. */
export const phoneUploadUrl = (token: string) => `${window.location.origin}/add-photos/#${token}`;

/** Optional photos. On a computer a QR code lets the phone's camera add them to this same request. */
export function PhotoUploader({ state, desktop }: { state: PhotoState; desktop: boolean }) {
  const { photos, token, busy, message, add, remove, start, sync, phoneHandoff } = state;
  const [showQr, setShowQr] = useState(false);
  const full = photos.length >= MAX_PHOTOS;
  const qr = desktop && phoneHandoff && showQr && !!token;
  useEffect(() => {
    if (!qr) return;
    void sync();
    const t = window.setInterval(() => void sync(), POLL_MS);
    return () => window.clearInterval(t);
  }, [qr, sync]);

  return (
    <section aria-labelledby="photos-h" className="space-y-3" data-testid="photos">
      <h3 id="photos-h" className="font-display text-xl font-bold text-ink">
        Photos of your car
        <Tag kind="Optional" />
      </h3>
      <p className="text-sm text-muted-ink">
        Up to {MAX_PHOTOS}. They help Bob price it accurately. Location data is removed.
      </p>
      {photos.length > 0 && (
        <ul className="grid grid-cols-4 gap-2">
          {photos.map((p, i) => (
            <li key={p.id} className="pop-in relative">
              <img
                src={p.src}
                alt={`Your photo ${i + 1}`}
                className="aspect-square w-full rounded-2xl object-cover"
              />
              <button
                type="button"
                onClick={() => void remove(p.id)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute top-0 right-0 grid size-11 place-items-center"
              >
                <span className="grid size-7 place-items-center rounded-full bg-ink text-white">
                  <X className="size-4" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        {!full && (
          <label
            className={btn({
              variant: "outlineLight",
              className:
                "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-deep",
            })}
          >
            <Camera className="size-4" aria-hidden="true" /> {busy ? "Adding…" : "Add photos"}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={busy}
              className="sr-only"
              data-testid="photo-input"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void add(files);
              }}
            />
          </label>
        )}
        {desktop && phoneHandoff && !full && !qr && (
          <button
            type="button"
            onClick={() => {
              setShowQr(true);
              void start();
            }}
            className={btn({ variant: "outlineLight" })}
          >
            <Smartphone className="size-4" aria-hidden="true" /> Use my phone (QR code)
          </button>
        )}
      </div>
      {qr && (
        <div
          className="step-in flex items-center gap-4 rounded-2xl border border-line-light bg-white p-3"
          data-testid="photo-qr"
        >
          <QrCode
            url={phoneUploadUrl(token)}
            label="QR code: scan with your phone to add photos to this request"
            className="size-36 shrink-0"
          />
          <p className="text-sm text-slate">
            Scan with your phone's camera, then take or choose photos there. They appear here. Keep
            this page open and book when you're ready.
          </p>
        </div>
      )}
      <p role="status" className="text-sm font-semibold text-ink">
        {message || (photos.length ? `${photos.length} of ${MAX_PHOTOS} photos added.` : "")}
      </p>
    </section>
  );
}
