import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, Globe, Inbox, LifeBuoy, Plus, TrendingUp } from "lucide-react";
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

const SHORTCUTS = [
  { to: "/manager/inquiries", label: "Customer inquiries", icon: Inbox },
  { to: "/manager/inquiries/new", label: "Add a lead or partner", icon: Plus },
  { to: "/manager/website", label: "Edit my website", icon: Globe },
  { to: "/manager/growth", label: "Grow my business", icon: TrendingUp },
  { to: "/manager/more", hash: "notifications", label: "Notifications", icon: Bell },
  { to: "/manager/more", hash: "help", label: "Settings & help", icon: LifeBuoy },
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
  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-x-10 lg:gap-y-6 lg:space-y-0">
      <div className="lg:col-span-2">
        <p className="eyebrow text-teal-deep">Good to see you, {managerBrand.ownerName}</p>
        <h1 className="mt-1 font-display text-[2.1rem] font-extrabold leading-none text-ink">
          Here's what needs you today.
        </h1>
      </div>

      <div className="min-w-0 space-y-6">
        <LoadGate list={list}>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/manager/inquiries"
              search={{ filter: "new" }}
              className="rounded-lg bg-ink p-4 text-white"
            >
              <span
                className="block font-display text-5xl leading-none font-extrabold text-teal"
                data-testid="new-count"
              >
                {newCount}
              </span>
              <span className="mt-1.5 block font-semibold">New quote requests</span>
              {newPartners > 0 && (
                <span className="mt-0.5 block text-xs text-mist">
                  {newQuotes} quote · {newPartners} partnership
                </span>
              )}
            </Link>
            <Link
              to="/manager/inquiries"
              search={{ filter: "follow-up" }}
              className="rounded-lg border border-line-light bg-white p-4"
            >
              <span className="block font-display text-5xl leading-none font-extrabold text-ink">
                {followUp}
              </span>
              <span className="mt-1.5 block font-semibold text-ink">Awaiting follow-up</span>
            </Link>
          </div>

          <FollowUpsDue />

          <Panel title="Recent inquiries">
            {recent.length ? (
              <ul className="space-y-2">
                {recent.map((i) => (
                  <li key={i.id}>
                    <InquiryRow i={i} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed border-line-light bg-white p-6 text-center text-slate/80">
                You're all caught up. New requests will show here.
              </p>
            )}
            <Link to="/manager/inquiries" className={btn({ variant: "ink", className: "w-full" })}>
              View all inquiries <Arrow />
            </Link>
          </Panel>
        </LoadGate>
      </div>

      <Panel title="Shortcuts">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
          {SHORTCUTS.map((s) => (
            <li key={s.label}>
              <Link
                to={s.to}
                {...("hash" in s ? { hash: s.hash } : {})}
                className="flex min-h-14 items-center gap-3 rounded-lg border border-line-light bg-white px-3.5 py-2 text-[0.95rem] leading-tight font-semibold text-ink hover:border-ink/40"
              >
                <s.icon className="size-5 shrink-0 text-teal-deep" aria-hidden="true" />
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
