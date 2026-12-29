import { createFileRoute } from "@tanstack/react-router";
import { managerHead } from "@/components/manager/head";
import { HelpCenter } from "@/components/manager/HelpCenter";
import { SHOW_GROWTH } from "@/config/manager";
import { HELP_CATEGORIES } from "@/features/manager/help-content";

/** Help only covers what the owner can see. */
const CATEGORIES = HELP_CATEGORIES.map((c) =>
  SHOW_GROWTH || c.id !== "growth"
    ? c
    : {
        ...c,
        title: "Reviews and referrals",
        blurb: "Asking happy customers",
        topics: c.topics.filter((t) => t.id === "reviews"),
      },
);

/** Help & Support: private to the Manager like every /manager/* page (same shell, same sign-in, never indexed). */
export const Route = createFileRoute("/manager/help")({
  head: () => managerHead("Help & Support"),
  component: () => <HelpCenter categories={CATEGORIES} />,
});
