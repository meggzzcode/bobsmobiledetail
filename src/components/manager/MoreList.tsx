import { Link } from "@tanstack/react-router";
import { ChevronRight, LifeBuoy, Star, TrendingUp, type LucideIcon } from "lucide-react";
import { SHOW_GROWTH } from "@/config/manager";

type MoreItem = {
  label: string;
  note: string;
  icon: LucideIcon;
  to: "/manager/growth" | "/manager/help";
  testId: string;
};
/** Links out of this page. Notifications, sign-in and records are the panels below, so they are not repeated here. */
const MORE_ITEMS: MoreItem[] = [
  {
    label: "Help & Support",
    note: "Short answers",
    icon: LifeBuoy,
    to: "/manager/help",
    testId: "help-link",
  },
  ...(SHOW_GROWTH
    ? [
        {
          label: "Grow My Business",
          note: "Find local partners and copy ready-to-use messages",
          icon: TrendingUp,
          to: "/manager/growth" as const,
          testId: "growth-link",
        },
      ]
    : [
        {
          label: "Reviews and referrals",
          note: "Short messages you can send",
          icon: Star,
          to: "/manager/growth" as const,
          testId: "reviews-link",
        },
      ]),
];

/** More: every occasional destination, in plain words. */
export function MoreList() {
  return (
    <nav aria-label="More of your business">
      <ul data-testid="more-list" className="grid gap-2 lg:grid-cols-2">
        {MORE_ITEMS.map((m) => (
          <li key={m.label}>
            <Link
              to={m.to}
              data-testid={m.testId}
              className="flex min-h-14 items-center gap-3 rounded-lg border border-line-light bg-white px-3.5 py-2 hover:border-ink/40"
            >
              <m.icon className="size-6 shrink-0 text-teal-deep" aria-hidden="true" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block font-semibold text-ink">{m.label}</span>
                <span className="block text-sm text-muted-ink">{m.note}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
