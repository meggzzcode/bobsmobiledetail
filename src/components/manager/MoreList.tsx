import { Link } from "@tanstack/react-router";
import {
  BellRing,
  ChevronRight,
  Download,
  Globe,
  LifeBuoy,
  HeartPulse,
  Settings,
  Timer,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

type MoreItem = {
  label: string;
  note: string;
  icon: LucideIcon;
  to: "/manager/growth" | "/manager/website" | "/manager/more" | "/manager/help";
  hash?: string;
  testId?: string;
};
/** Everything that is not daily work, in one place. */
const MORE_ITEMS: MoreItem[] = [
  {
    label: "Help & Support",
    note: "Short answers for running your business and website",
    icon: LifeBuoy,
    to: "/manager/help",
    testId: "help-link",
  },
  {
    label: "Grow My Business",
    note: "Find local partners and copy ready-to-use messages",
    icon: TrendingUp,
    to: "/manager/growth",
    testId: "growth-link",
  },
  {
    label: "Website",
    note: "Update the photos, prices and details customers see",
    icon: Globe,
    to: "/manager/website",
    testId: "website-photos-link",
  },
  {
    label: "Business settings",
    note: "Sign out and add this app to your phone",
    icon: Settings,
    to: "/manager/more",
    hash: "help",
  },
  {
    label: "Notifications",
    note: "Tell this phone when a new inquiry arrives",
    icon: BellRing,
    to: "/manager/more",
    hash: "notifications",
  },
  {
    label: "Data export",
    note: "Download a copy of your customer records",
    icon: Download,
    to: "/manager/more",
    hash: "records",
  },
  {
    label: "Retention",
    note: "How long finished inquiries are kept",
    icon: Timer,
    to: "/manager/more",
    hash: "retention",
  },
  {
    label: "System health",
    note: "Check that everything is connected",
    icon: HeartPulse,
    to: "/manager/more",
    hash: "health",
  },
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
              {...(m.hash ? { hash: m.hash } : {})}
              data-testid={m.testId}
              className="flex min-h-16 items-center gap-3 rounded-lg border border-line-light bg-white px-3.5 py-2.5 hover:border-ink/40"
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
