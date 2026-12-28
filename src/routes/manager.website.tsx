import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  ExternalLink,
  Image,
  Info,
  Megaphone,
  PenLine,
  Route as RouteIcon,
  Sparkles,
  Store,
  Tag,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { managerHead } from "@/components/manager/head";
import { DemoPill, Panel } from "@/components/manager/ui";
import { GalleryCapacity, MediaNotices } from "@/components/manager/MediaNotices";
import { StartingPrices, TravelNow } from "@/components/manager/WebsitePricing";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { CMS_URL } from "@/config/runtime";
import { pendingItems, pricingConfig, pricingIssues } from "@/content";

export const Route = createFileRoute("/manager/website")({
  head: () => managerHead("My website"),
  component: WebsitePage,
});

/**
 * The areas of the website editor, in the order the owner thinks about them; each title is the exact name of the
 * entry in the editor's list (`label` in .pages.yml, enforced by a test). `links` open that entry directly at
 * <editor>/file/<entry name> (the address pattern in the Pages CMS source; names are checked against .pages.yml).
 * They show only when the editor is connected; the main button still opens the whole list.
 */
const AREAS: {
  icon: LucideIcon;
  title: string;
  body: string;
  links: { label: string; entry: string }[];
}[] = [
  {
    icon: Image,
    title: "Photos & Logo",
    body: "The logo, the homepage photo, your work gallery and before-and-after pictures.",
    links: [
      { label: "Change homepage photo or logo", entry: "photos-logo" },
      { label: "Add work photos", entry: "gallery" },
      { label: "Before & after", entry: "comparisons" },
    ],
  },
  {
    icon: Tag,
    title: "Services & Prices",
    body: "Service names, descriptions and a price for each vehicle type. You can hide a service for now.",
    links: [
      { label: "Change prices", entry: "services" },
      { label: "Maintenance plans", entry: "maintenance-plans" },
    ],
  },
  {
    icon: Sparkles,
    title: "Optional Extras",
    body: "Add-ons a customer can pick, and which services each one goes with.",
    links: [{ label: "Change extras", entry: "extras" }],
  },
  {
    icon: RouteIcon,
    title: "Travel Charges",
    body: "How travel is handled: confirmed with each customer, included, or a fee.",
    links: [{ label: "Change travel charges", entry: "travel" }],
  },
  {
    icon: Store,
    title: "Business Information",
    body: "Phone, email, hours, service areas and social links.",
    links: [{ label: "Change phone or hours", entry: "business-info" }],
  },
  {
    icon: Megaphone,
    title: "Special Offers",
    body: "Turn the announcement at the top of your website on or off.",
    links: [{ label: "Change the offer", entry: "offers" }],
  },
];

/** Extras whose settings the website could not use (a service name that no longer matches, a price that is not dollars). */
function ExtrasAttention() {
  const names = new Map(pricingConfig.extras.map((e) => [e.id, e.name]));
  const lines = pricingIssues
    .filter((i) => i.where.startsWith("extras."))
    .map((i) => `${names.get(i.where.split(".")[1] ?? "") ?? "An extra"}: ${i.message}`);
  if (lines.length === 0) return null;
  return (
    <ul
      data-testid="extras-attention"
      className="mt-2 space-y-1 rounded-md border-l-4 border-pink-deep bg-white p-3 text-sm text-ink"
    >
      {lines.slice(0, 3).map((l) => (
        <li key={l}>{l}</li>
      ))}
      {lines.length > 3 && <li>…and {lines.length - 3} more.</li>}
    </ul>
  );
}

function Pending() {
  const { services, extras } = pendingItems;
  if (services.length + extras.length === 0) return null;
  const all = [...services, ...extras.map((e) => `${e} (extra)`)];
  return (
    <div
      role="status"
      data-testid="pending-items"
      className="flex gap-3 rounded-md border-l-4 border-pink-deep bg-white p-4 text-sm text-ink"
    >
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-pink-deep" aria-hidden="true" />
      <p>
        Finishing your new {all.length === 1 ? "service" : "services"}:{" "}
        <strong>{all.join(", ")}</strong>. {all.length === 1 ? "It" : "They"} can’t be priced or
        requested until that finishes. If this is still here after an hour, ask your website helper.
      </p>
    </div>
  );
}

function WebsitePage() {
  const [dialog, setDialog] = useState(false);
  // The dialog has no Radix trigger, so without this focus would fall back to the page (BODY) on Escape.
  const editorButton = useRef<HTMLButtonElement>(null);
  const live = !DEMO_MODE && !!CMS_URL;
  return (
    <div className="space-y-6 lg:max-w-4xl">
      <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">My website</h1>
      <div className="grid gap-2 sm:grid-cols-2">
        {live ? (
          <a
            href={CMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <PenLine className="size-5" aria-hidden="true" /> Open my website editor
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <button
            ref={editorButton}
            type="button"
            onClick={() => setDialog(true)}
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <PenLine className="size-5" aria-hidden="true" /> Open my website editor
          </button>
        )}
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}
        >
          <ExternalLink className="size-5" aria-hidden="true" /> View my website
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>

      <Pending />

      <Panel
        title="What you can change"
        action={DEMO_MODE ? <DemoPill>Preview</DemoPill> : undefined}
      >
        <p className="mb-3 text-sm text-slate">
          {live
            ? "Tap a button to open that page in your website editor."
            : "This list is for information. To change any of it, tap “Open my website editor” above and choose the entry with the same name."}
        </p>
        <ul className="grid gap-2 sm:grid-cols-2" data-testid="website-areas">
          {AREAS.map((a) => (
            <li
              key={a.title}
              className="grid grid-cols-[auto_minmax(0,1fr)] content-start items-start gap-x-3 border-t border-line-light py-3"
            >
              <a.icon className="mt-1 size-6 text-teal-deep" aria-hidden="true" />
              <h3 className="text-base leading-tight font-semibold text-ink">{a.title}</h3>
              {!live && <p className="col-start-2 mt-0.5 text-sm text-slate">{a.body}</p>}
              {live && (
                <div className="col-start-2 mt-2 flex flex-wrap gap-2">
                  {a.links.map((l) => (
                    <a
                      key={l.entry}
                      href={`${CMS_URL.replace(/\/$/, "")}/file/${l.entry}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center rounded-md border border-input px-3 text-sm font-semibold text-ink"
                    >
                      {l.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ))}
                </div>
              )}
              {a.title === "Photos & Logo" && (
                <div className="col-start-2 mt-2 space-y-2">
                  <GalleryCapacity />
                  <MediaNotices />
                </div>
              )}
              {a.title === "Services & Prices" && (
                <div className="col-start-2 mt-2 space-y-2">
                  <p className="text-sm text-slate">
                    Customers see prices only after you tick “I have confirmed these prices”.
                  </p>
                  <details className="text-sm">
                    <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-teal-deep">
                      See the “Starting at” prices
                    </summary>
                    <div className="mt-2">
                      <StartingPrices />
                    </div>
                  </details>
                </div>
              )}
              {a.title === "Optional Extras" && (
                <div className="col-start-2">
                  <ExtrasAttention />
                </div>
              )}
              {a.title === "Travel Charges" && (
                <div className="col-start-2 mt-2">
                  <TravelNow />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <details className="rounded-lg border border-line-light bg-white p-4 text-sm text-ink">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
          If a page in the editor will not open
        </summary>
        <p className="mt-2">
          The editor remembers an unsaved draft in your browser, and an old draft can stop a page
          from opening.
        </p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Open the page and look for the draft notice or the history menu.</li>
          <li>
            Choose <strong>Discard changes</strong> (or <strong>Reset</strong>). This removes only
            the unsaved draft in this browser; everything already saved stays.
          </li>
          <li>
            Reload and make your change again. If it still will not open, ask your website helper;
            do not restore the old draft.
          </li>
        </ol>
        <p className="mt-2 text-slate">
          Prices stay hidden from customers until you confirm them yourself, even after a discard.
        </p>
      </details>

      <p className="flex gap-3 rounded-md border-l-4 border-teal-deep bg-white p-4 text-sm text-ink">
        <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
        <span>
          Saving in the editor saves your change; your website is then rebuilt before the public
          page shows it, and this app cannot tell you when that has finished. To check, tap “View my
          website” and refresh the page you changed. If it still shows the old version after an
          hour, ask your website helper. You never need to touch any code.
        </span>
      </p>

      <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent
          className="max-w-md border-line-light bg-white"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            editorButton.current?.focus();
          }}
        >
          {DEMO_MODE && <p className="eyebrow text-teal-deep">Demonstration preview</p>}
          <DialogTitle className="font-display text-3xl font-bold text-ink">
            Open my website editor
          </DialogTitle>
          <DialogDescription className="text-slate">
            {DEMO_MODE
              ? "On the finished app, this button opens your website editor, where you make changes and save. It isn't connected in this demonstration, so nothing opens."
              : "The website editor link has not been set up yet. Ask your website helper to finish setup."}
          </DialogDescription>
        </DialogContent>
      </Dialog>
    </div>
  );
}
