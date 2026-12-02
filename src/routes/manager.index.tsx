import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, Globe, Inbox, LifeBuoy, TrendingUp } from "lucide-react";
import { useInquiries } from "@/features/manager/source";
import { matchesFilter } from "@/features/manager/types";
import { InquiryRow, LoadGate, Panel, managerHead } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";

export const Route = createFileRoute("/manager/")({
  head: () => managerHead("Home"),
  component: ManagerHome,
});

const SHORTCUTS = [
  { to: "/manager/inquiries", label: "Customer inquiries", icon: Inbox },
  { to: "/manager/website", label: "Edit my website", icon: Globe },
  { to: "/manager/more", hash: "grow", label: "Grow my business", icon: TrendingUp },
  { to: "/manager/more", hash: "notifications", label: "Notifications", icon: Bell },
  { to: "/manager/more", hash: "help", label: "Settings & help", icon: LifeBuoy },
] as const;

function ManagerHome() {
  const list = useInquiries();
  const inquiries = list.inquiries;
  const newCount = inquiries.filter((i) => matchesFilter(i.status, "new")).length;
  const followUp = inquiries.filter((i) => matchesFilter(i.status, "follow-up")).length;
  const recent = inquiries.filter((i) => !matchesFilter(i.status, "closed")).slice(0, 3);
  return (
    <div className="space-y-9">
      <div>
        <p className="eyebrow text-teal-deep">Good to see you, Bob</p>
        <h1 className="mt-1 font-display text-[2.4rem] font-extrabold leading-none text-ink">
          Here's what needs you today.
        </h1>
      </div>

      <LoadGate list={list}>
        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/manager/inquiries"
            search={{ filter: "new" }}
            className="rounded-lg bg-ink p-5 text-white"
          >
            <span
              className="block font-display text-5xl font-extrabold text-teal"
              data-testid="new-count"
            >
              {newCount}
            </span>
            <span className="mt-1 block font-semibold">New quote requests</span>
          </Link>
          <Link
            to="/manager/inquiries"
            search={{ filter: "follow-up" }}
            className="rounded-lg border border-line-light bg-white p-5"
          >
            <span className="block font-display text-5xl font-extrabold text-ink">{followUp}</span>
            <span className="mt-1 block font-semibold text-ink">Awaiting follow-up</span>
          </Link>
        </div>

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

      <Panel title="Shortcuts">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SHORTCUTS.map((s) => (
            <li key={s.label}>
              <Link
                to={s.to}
                {...("hash" in s ? { hash: s.hash } : {})}
                className="flex min-h-20 flex-col justify-center gap-2 rounded-lg border border-line-light bg-white p-4 font-semibold text-ink hover:border-ink/40"
              >
                <s.icon className="size-5 text-teal-deep" aria-hidden="true" />
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
