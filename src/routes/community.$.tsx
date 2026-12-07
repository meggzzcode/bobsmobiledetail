import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

/**
 * ONE prerendered shell for the whole public community experience (`/community/`). The static host serves it
 * for every `/community/*` path (see docs); the client then routes by `location.pathname`. The pages and the
 * scheduling client are lazy-loaded so the rest of the site pays nothing for them.
 *
 * Privacy: all community pages are private and partner-specific, so they are noindex,nofollow in EVERY
 * environment (not only in demo/staging). The no-referrer policy keeps the private status link and any
 * community URL out of the Referer header of whatever a resident opens next. No analytics or third-party
 * resources are loaded here (the Turnstile helper only loads on submit, in live mode).
 */
const CommunityApp = lazy(() => import("@/components/community/CommunityApp"));

export const Route = createFileRoute("/community/$")({
  head: () => ({
    meta: [
      { title: "Community detailing — Bob's Mobile Detail" },
      { name: "description", content: "Private community detailing page." },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CommunityShell,
});

function CommunityShell() {
  return (
    <Suspense
      fallback={
        <p role="status" className="wrap py-16 text-lg text-muted-ink">
          Loading
        </p>
      }
    >
      <CommunityApp />
    </Suspense>
  );
}
