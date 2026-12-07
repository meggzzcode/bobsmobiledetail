import { createFileRoute } from "@tanstack/react-router";
import { GrowthHome } from "@/components/growth/GrowthHome";
import { managerHead } from "@/components/manager/ui";

export const Route = createFileRoute("/manager/growth")({
  head: () => managerHead("Growth"),
  component: GrowthHome,
});
