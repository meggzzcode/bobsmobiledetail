import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import CommunityAppEager from "@/components/community/CommunityApp";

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
const CommunityAppLazy = lazy(() => import("@/components/community/CommunityApp"));
/**
 * At prerender time the app is rendered eagerly, so the shell HTML already holds its first screen (Bob's name, call and
 * text, a plain message) and works with scripts blocked; a lazy component would be streamed in by an inline script that
 * needs JavaScript. In the browser the app stays lazy (the dead branch is removed from the client bundle).
 */
const CommunityApp = import.meta.env.SSR ? CommunityAppEager : CommunityAppLazy;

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
