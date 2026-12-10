import { useEffect, useState } from "react";
import { Unavailable } from "./parts";
import ShellFallback from "./ShellFallback";
import { parseCommunityPath, type CommunityRoute } from "./lib";
import CommunityPage from "./CommunityPage";
import VisitPage from "./VisitPage";
import StatusPage from "./StatusPage";

const TITLES: Record<CommunityRoute["kind"], string> = {
  index: "Community detailing",
  community: "Community detailing visits",
  visit: "Request an appointment time",
  status: "Your appointment",
  "not-found": "Page not found",
};

/**
 * Client router for every `/community/*` path. The host serves ONE prerendered shell for all of them, so the
 * first render is a neutral placeholder (identical on the server and in the browser, so hydration always
 * matches); after mount the real `location.pathname` decides what to show. Plain links (full page loads)
 * connect these pages, which also keeps in-memory data and any private token from outliving the page.
 */
export default function CommunityApp() {
  const [route, setRoute] = useState<CommunityRoute | null>(null);

  useEffect(() => {
    const read = () => setRoute(parseCommunityPath(window.location.pathname));
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  useEffect(() => {
    if (route) document.title = `${TITLES[route.kind]} — Bob's Mobile Detail`;
  }, [route]);

  if (!route) return <ShellFallback heading />;
  switch (route.kind) {
    case "community":
      return <CommunityPage key={route.communityId} communityId={route.communityId} />;
    case "visit":
      return (
        <VisitPage
          key={`${route.communityId}/${route.visitId}`}
          communityId={route.communityId}
          visitId={route.visitId}
        />
      );
    case "status":
      return <StatusPage />;
    case "index":
      return (
        <Unavailable title="Community detailing" eyebrow="For partner communities">
          <p>
            Each partner community has its own private page with upcoming detailing visits. Use the
            link your community shared with you.
          </p>
          <p>Looking for a detail for your own vehicle? Request a private detail, or call Bob.</p>
        </Unavailable>
      );
    default:
      return (
        <Unavailable title="We couldn't find that page.">
          <p>
            Check the link you were given, or ask your community office for the right one. You can
            also request a private detail, or call Bob.
          </p>
        </Unavailable>
      );
  }
}
