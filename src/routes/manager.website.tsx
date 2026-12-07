import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ExternalLink, Image, Info, Megaphone, PenLine, Store, Tag } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { managerHead } from "@/components/manager/head";
import { DemoPill, Panel } from "@/components/manager/ui";
import { GalleryCapacity, MediaNotices } from "@/components/manager/MediaNotices";
import { WebsitePricing } from "@/components/manager/WebsitePricing";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { CMS_URL } from "@/config/runtime";

export const Route = createFileRoute("/manager/website")({
  head: () => managerHead("My website"),
  component: WebsitePage,
});

/** The four Pages CMS areas the owner will reach from here (mirrors .pages.yml). */
const AREAS = [
  {
    icon: Image,
    title: "Photos & Logo",
    body: "Edit my website photos: the homepage photo, the gallery, before-and-after pictures and the logo.",
  },
  {
    icon: Tag,
    title: "Services & Prices",
    body: "Change service names, descriptions and prices, or hide a service for now.",
  },
  {
    icon: Store,
    title: "Business Information",
    body: "Update hours, phone number, email, service areas and social links.",
  },
  {
    icon: Megaphone,
    title: "Special Offers",
    body: "Turn a promotional announcement on or off at the top of the website.",
  },
];

function WebsitePage() {
  const [area, setArea] = useState<string | null>(null);
  return (
    <div className="space-y-6 lg:max-w-4xl">
      <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">My website</h1>
      <div className="grid gap-2 sm:grid-cols-2">
        {!DEMO_MODE && CMS_URL ? (
          <a
            href={CMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <PenLine className="size-5" aria-hidden="true" /> Edit my website
          </a>
        ) : (
          <button
            type="button"
            onClick={() => setArea("Edit my website")}
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <PenLine className="size-5" aria-hidden="true" /> Edit my website
          </button>
        )}
        <Link to="/" className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}>
          <ExternalLink className="size-5" aria-hidden="true" /> View my website
        </Link>
      </div>

      <Panel title="What you can change" action={<DemoPill>Preview</DemoPill>}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {AREAS.map((a) => (
            <li key={a.title}>
              <button
                type="button"
                onClick={() => setArea(a.title)}
                className="grid h-full w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 rounded-lg border border-line-light bg-white p-4 text-left hover:border-ink/40"
              >
                <a.icon className="mt-1 size-6 text-teal-deep" aria-hidden="true" />
                <span className="font-display text-[1.35rem] leading-tight font-bold text-ink">
                  {a.title}
                </span>
                <span className="col-start-2 mt-0.5 text-sm text-slate">{a.body}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      <WebsitePricing openDemo={setArea} />

      <Panel title="Photos on my website">
        <div className="space-y-3">
          <GalleryCapacity />
          <MediaNotices />
        </div>
      </Panel>

      <Panel title="If a page in the editor will not open">
        <p className="text-sm text-ink">
          The editor remembers an unsaved draft in your browser. After the website is updated, an
          old draft can stop a page (for example Services &amp; Prices) from opening.
        </p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
          <li>Open the page in the editor and look for the draft notice or the history menu.</li>
          <li>
            Choose <strong>Discard changes</strong> (or <strong>Reset</strong>) for that page. This
            only removes the unsaved draft in this browser. Everything already saved stays.
          </li>
          <li>
            Reload the page and make your change again. If it still will not open, ask your website
            helper; do not try to restore the old draft.
          </li>
        </ol>
        <p className="mt-2 text-sm text-slate">
          Prices stay hidden from customers until you confirm them yourself, even after a discard.
        </p>
      </Panel>

      <p className="flex gap-3 rounded-md border-l-4 border-teal-deep bg-white p-4 text-sm text-ink">
        <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
        Changes you save in the editor update the website automatically. You never need to touch any
        code.
      </p>

      <Dialog open={area !== null} onOpenChange={(o) => !o && setArea(null)}>
        <DialogContent className="max-w-md border-line-light bg-white">
          <p className="eyebrow text-teal-deep">Demonstration preview</p>
          <DialogTitle className="font-display text-3xl font-bold text-ink">{area}</DialogTitle>
          <DialogDescription className="text-slate">
            {DEMO_MODE
              ? "On the finished app, this opens your website editor"
              : "The website editor link has not been set up yet. Ask your website helper to finish setup. This would open your website editor"}
            {area && area !== "Edit my website" ? ` at ${area}` : ""}, where you can make changes
            and save. The editor isn't connected in this demonstration, so nothing opens.
          </DialogDescription>
        </DialogContent>
      </Dialog>
    </div>
  );
}
