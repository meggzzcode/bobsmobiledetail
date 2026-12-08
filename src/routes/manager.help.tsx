import { createFileRoute } from "@tanstack/react-router";
import { managerHead } from "@/components/manager/head";
import { HelpCenter } from "@/components/manager/HelpCenter";
import { HELP_CATEGORIES } from "@/features/manager/help-content";

/** Help & Support: private to the Manager like every /manager/* page (same shell, same sign-in, never indexed). */
export const Route = createFileRoute("/manager/help")({
  head: () => managerHead("Help & Support"),
  component: () => <HelpCenter categories={HELP_CATEGORIES} />,
});
