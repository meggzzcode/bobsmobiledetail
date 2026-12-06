import { CheckCircle2, TriangleAlert } from "lucide-react";
import { Panel } from "@/components/manager/ui";
import { Photo } from "@/components/site/Photo";
import { gallerySummary, photoChecks, type PlacementStatus } from "@/content";
import { rejectedMedia, type RejectedMedia } from "@/lib/media";

interface Props {
  checks?: PlacementStatus[];
  summary?: { published: number; waiting: number };
  rejected?: RejectedMedia[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Owner-facing "Photo check" (Manager > My website). Uses only what is bundled in the site: the
 * chosen photos, the media manifests and the processing report. No storage, no network.
 */
export function PhotoCheck({
  checks = photoChecks,
  summary = gallerySummary(),
  rejected = rejectedMedia,
}: Props) {
  return (
    <Panel title="Photo check">
      <div className="space-y-3 rounded-lg border border-line-light bg-white p-4">
        <ul className="divide-y divide-line-light">
          {checks.map((c) => (
            <li key={c.field} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              {c.shown ? (
                <Photo
                  src={c.shown}
                  alt=""
                  ratio="4 / 3"
                  sample={false}
                  className="w-20 shrink-0 rounded-sm"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid aspect-[4/3] w-20 shrink-0 place-items-center rounded-sm bg-stone text-xs text-muted-ink"
                >
                  None
                </span>
              )}
              <div className="min-w-0">
                <p className="font-semibold text-ink">{c.label}</p>
                {c.tooSmall ? (
                  <p className="mt-0.5 flex gap-1.5 text-sm text-ink">
                    <TriangleAlert
                      className="mt-0.5 size-4 shrink-0 text-pink-deep"
                      aria-hidden="true"
                    />
                    <span>
                      This photo is too small for this spot, so your previous photo is showing. Pick
                      a larger one in Edit my website.
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 flex gap-1.5 text-sm text-ink">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-teal-deep"
                      aria-hidden="true"
                    />
                    <span>{c.chosen ? "Looking good" : "Not in use"}</span>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>

        <div className="border-t border-line-light pt-3 text-sm text-ink">
          <p className="font-semibold">Gallery</p>
          <p className="mt-0.5">
            {plural(summary.published, "photo is", "photos are")} showing on your website.
          </p>
          {summary.waiting > 0 && (
            <p className="mt-0.5">
              {plural(summary.waiting, "photo", "photos")} waiting for your OK (tick the permission
              box).
            </p>
          )}
        </div>

        {rejected.length > 0 && (
          <div className="border-t border-line-light pt-3 text-sm text-ink">
            <p className="font-semibold">Photos and videos we could not use</p>
            <ul className="mt-1 space-y-2">
              {rejected.map((r) => (
                <li key={r.path}>
                  <span className="break-all font-medium">{r.path.replace(/^.*\//, "")}</span>
                  <span className="block text-muted-ink">{r.reason}</span>
                  <span className="block text-muted-ink">Pick a different photo or video.</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
