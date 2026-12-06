import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Bell,
  Briefcase,
  CalendarClock,
  Globe,
  Inbox,
  LifeBuoy,
  Search,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { useInquiries } from "@/features/manager/source";
import { matchesFilter } from "@/features/manager/types";
import { InquiryRow, LoadGate, Panel, managerHead } from "@/components/manager/ui";
import { FollowUpsDue } from "@/components/manager/FollowUpsDue";
import { managerBrand } from "@/config/brand";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";

export const Route = createFileRoute("/manager/")({
  head: () => managerHead("Home"),
  component: ManagerHome,
});

/** Secondary destinations, below the daily work. */
const TOOLS = [
  {
    to: "/manager/website",
    label: "Edit my website",
    note: "Update what customers see on your site",
    icon: Globe,
  },
  {
    to: "/manager/growth",
    label: "Grow my business",
    note: "Growth Toolkit: prices, messages, prospects",
    icon: TrendingUp,
  },
] as const;

function ManagerHome() {
  const list = useInquiries();
  const inquiries = list.inquiries;
  const newCount = inquiries.filter((i) => matchesFilter(i.status, "new")).length;
  const followUp = inquiries.filter((i) => matchesFilter(i.status, "follow-up")).length;
  const newQuotes = inquiries.filter(
    (i) => i.kind === "quote" && matchesFilter(i.status, "new"),
  ).length;
  const newPartners = newCount - newQuotes;
  const recent = inquiries.filter((i) => !matchesFilter(i.status, "finished")).slice(0, 3);
  // Phone order is the owner's daily order: new work, follow-ups, find someone, add someone, recent
  // activity, then the website and Growth Toolkit. From lg the same blocks sit in two columns.
  return (
    <div className="space-y-7 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10 lg:gap-y-8 lg:space-y-0">
      <div className="lg:col-span-2">
        <p className="eyebrow text-teal-deep">Good to see you, {managerBrand.ownerName}</p>
        <h1 className="h-section mt-1 text-ink">Here's what needs you today.</h1>
      </div>

      <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-2">
        <LoadGate list={list}>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/manager/inquiries"
              search={{ filter: "new" }}
              className="on-dark group rounded-md bg-ink p-4 text-white transition-colors duration-(--motion-fast) hover:bg-surface"
            >
              <span className="flex items-start justify-between gap-2">
                <span
                  className="block font-display text-5xl leading-none font-bold text-teal"
                  data-testid="new-count"
                >
                  {newCount}
                </span>
                <Inbox className="size-5 text-mist" aria-hidden="true" />
              </span>
              <span className="mt-2 block font-semibold">New inquiries</span>
              {newPartners > 0 && (
                <span className="mt-0.5 block text-xs text-mist">
                  {newQuotes} quote · {newPartners} partnership
                </span>
              )}
            </Link>
            <Link
              to="/manager/inquiries"
              search={{ filter: "follow-up" }}
              className="rounded-md border border-line-light bg-white p-4 transition-colors duration-(--motion-fast) hover:border-ink/40"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="block font-display text-5xl leading-none font-bold text-ink">
                  {followUp}
                </span>
                <CalendarClock className="size-5 text-muted-ink" aria-hidden="true" />
              </span>
              <span className="mt-2 block font-semibold text-ink">Awaiting follow-up</span>
            </Link>
          </div>

          <FollowUpsDue />
        </LoadGate>
      </div>

      <section
        aria-labelledby="find-add"
        className="space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-2"
      >
        <h2 id="find-add" className="h-sub text-ink">
          Find or add
        </h2>
        <Link
          to="/manager/inquiries"
          hash="search"
          className="flex min-h-14 items-center gap-3 rounded-md border border-input bg-white px-3.5 text-muted-ink transition-colors duration-(--motion-fast) hover:border-ink"
        >
          <Search className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
          <span className="min-w-0 text-[0.95rem] leading-tight">
            <span className="block font-semibold text-ink">Search customers</span>
            <span className="block truncate">Name, organization, phone or email</span>
          </span>
        </Link>
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/manager/inquiries/new"
            className="flex min-h-14 items-center gap-2.5 rounded-md border border-line-light bg-white px-3.5 text-[0.95rem] leading-tight font-semibold text-ink transition-colors duration-(--motion-fast) hover:border-ink/40"
          >
            <UserPlus className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
            Add customer
          </Link>
          <Link
            to="/manager/inquiries/new"
            search={{ kind: "partnership" }}
            className="flex min-h-14 items-center gap-2.5 rounded-md border border-line-light bg-white px-3.5 text-[0.95rem] leading-tight font-semibold text-ink transition-colors duration-(--motion-fast) hover:border-ink/40"
          >
            <Briefcase className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
            Add partner
          </Link>
        </div>
        <p className="text-sm text-muted-ink">
          For someone who called, texted or walked up. They join your inquiries list.
        </p>
      </section>

      <div className="min-w-0 space-y-7 lg:col-start-1 lg:row-start-3">
        {list.state === "ready" && (
          <Panel title="Recent activity">
            {recent.length ? (
              <ul className="space-y-2">
                {recent.map((i) => (
                  <li key={i.id}>
                    <InquiryRow i={i} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed border-input bg-white p-6 text-center text-slate">
                You're all caught up. New requests will show here.
              </p>
            )}
            <Link to="/manager/inquiries" className={btn({ variant: "ink", className: "w-full" })}>
              View all inquiries <Arrow />
            </Link>
          </Panel>
        )}
      </div>

      <section
        aria-labelledby="tools"
        className="space-y-3 border-t border-line-light pt-6 lg:col-start-2 lg:row-start-3 lg:border-t-0 lg:pt-0"
      >
        <h2 id="tools" className="h-sub text-ink">
          Your business
        </h2>
        <ul className="space-y-2">
          {TOOLS.map((s) => (
            <li key={s.label}>
              <Link
                to={s.to}
                className="flex min-h-14 items-center gap-3 rounded-md border border-line-light bg-white px-3.5 py-2.5 transition-colors duration-(--motion-fast) hover:border-ink/40"
              >
                <s.icon className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block font-semibold text-ink">{s.label}</span>
                  <span className="block text-sm text-muted-ink">{s.note}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <li>
            <Link
              to="/manager/more"
              hash="notifications"
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-deep underline underline-offset-4"
            >
              <Bell className="size-4" aria-hidden="true" /> Notifications
            </Link>
          </li>
          <li>
            <Link
              to="/manager/more"
              hash="help"
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-deep underline underline-offset-4"
            >
              <LifeBuoy className="size-4" aria-hidden="true" /> Settings & help
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
