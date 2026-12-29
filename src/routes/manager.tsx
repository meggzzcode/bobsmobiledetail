import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import {
  Bell,
  CalendarDays,
  Globe,
  Home,
  Inbox,
  Plus,
  Settings,
  TrendingUp,
  X,
} from "lucide-react";
import { dismissToast, markRead, useManager } from "@/features/manager/store";
import { useInquiries } from "@/features/manager/source";
import { managerHead } from "@/components/manager/head";
import { DEMO_MODE, STAGING } from "@/config/demo";
import { registerManagerSw } from "@/features/manager/pwa";
import { useEffect, useState } from "react";
import { business, isApprovedImage } from "@/content";
import { managerBrand } from "@/config/brand";
import { SHOW_GROWTH } from "@/config/manager";

export const Route = createFileRoute("/manager")({
  head: () => {
    const h = managerHead(managerBrand.productName);
    return {
      ...h,
      meta: [
        ...h.meta,
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-title", content: managerBrand.productName },
        { name: "theme-color", content: "#172125" },
      ],
      links: [
        // credentials: the manifest sits behind Cloudflare Access with the rest of /manager/.
        {
          rel: "manifest",
          href: "/manager/manifest.webmanifest",
          crossOrigin: "use-credentials" as const,
        },
        { rel: "apple-touch-icon", href: "/manager/icons/apple-touch-icon.png" },
      ],
    };
  },
  component: ManagerLayout,
});

const TABS = [
  { to: "/manager", label: "Home", icon: Home, exact: true },
  { to: "/manager/schedule", label: "Schedule", icon: CalendarDays, exact: false },
  { to: "/manager/inquiries", label: "Inquiries", icon: Inbox, exact: false },
  { to: "/manager/website", label: "Website", icon: Globe, exact: false },
] as const;

function ManagerLayout() {
  const unread = useManager((s) => s.notifications.filter((n) => !n.read).length);
  const toast = useManager((s) => s.toast);
  const newCount = useInquiries().inquiries.filter((i) => i.status === "new").length;
  const [online, setOnline] = useState(true);
  useEffect(() => {
    // A focused field scrolls into view ABOVE the fixed bottom bar, not under it.
    const root = document.documentElement;
    const before = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = "calc(6rem + env(safe-area-inset-bottom))";
    return () => {
      root.style.scrollPaddingBottom = before;
    };
  }, []);
  useEffect(() => {
    registerManagerSw();
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener("online", up);
    window.addEventListener("offline", up);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", up);
    };
  }, []);
  return (
    <div className="manager min-h-dvh bg-paper">
      {DEMO_MODE && (
        <aside
          aria-label="Demonstration notice"
          className="bg-pink-deep px-4 py-1 text-center text-xs font-medium max-sm:leading-snug text-white"
        >
          Business Manager demonstration — sample data only. This page is not protected and nothing
          is saved.
        </aside>
      )}
      {STAGING && (
        <aside
          aria-label="Staging notice"
          className="bg-pink-deep px-4 py-1 text-center text-xs font-medium max-sm:leading-snug text-white"
        >
          Staging — restricted testers only. Use fictional customers; real notifications go only to
          test devices.
        </aside>
      )}
      {!online && (
        <div
          role="status"
          className="bg-ink-2 px-4 py-2 text-center text-sm font-medium text-white"
        >
          You're offline. Changes can't be saved until you're back online, and customer details are
          not stored on this phone.
        </div>
      )}
      <header className="pointer-events-none sticky top-0 z-30 px-2 py-1.5 text-white lg:px-6">
        <div className="on-dark pointer-events-auto mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 rounded-full border border-white/10 bg-ink pr-1.5 pl-3 shadow-lift min-[360px]:pl-5 lg:max-w-6xl">
          <Link
            to="/manager"
            className="flex min-w-0 items-center gap-2 leading-none"
            aria-label="Bob's Business Manager home"
          >
            {business.logo && isApprovedImage(business.logo) ? (
              <>
                <img
                  src={business.logo}
                  alt={business.logoAlt}
                  className="h-9 w-auto max-w-[110px] object-contain max-[359px]:max-w-[78px]"
                />
                <span className="truncate font-display text-[0.7rem] font-bold uppercase tracking-[0.14em] text-teal">
                  {managerBrand.productName}
                </span>
              </>
            ) : (
              <span className="flex items-center gap-3">
                <span className="block font-display text-[1.9rem] leading-none font-bold tracking-[0.01em] text-white">
                  {managerBrand.wordmark.top}
                </span>{" "}
                <span aria-hidden="true" className="h-7 w-px bg-pink" />
                <span className="block font-sans text-[0.62rem] leading-tight font-semibold tracking-[0.2em] text-teal uppercase">
                  {managerBrand.wordmark.bottom}
                </span>
              </span>
            )}
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/manager/more"
              aria-label="Settings and help"
              className="grid size-11 place-items-center rounded-full border border-line-dark transition-colors duration-(--motion-fast) hover:border-teal"
            >
              <Settings className="size-5" aria-hidden="true" />
            </Link>
            <Link
              to="/manager/more"
              hash="notifications"
              className="relative grid size-11 place-items-center rounded-full border border-line-dark transition-colors duration-(--motion-fast) hover:border-teal"
              aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
            >
              <Bell className="size-5" aria-hidden="true" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-teal px-1 text-xs font-bold text-ink">
                  {unread}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          className="sticky top-[4.25rem] z-20 mx-auto max-w-3xl px-4 pt-4 lg:max-w-6xl lg:px-8"
        >
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-3xl border border-teal/60 bg-ink p-4 text-white shadow-lift">
            <Bell className="mt-0.5 size-5 text-teal" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{toast.title}</p>
              <p className="text-sm text-mist">{toast.body}</p>
              <Link
                to="/manager/inquiries/$id"
                params={{ id: toast.inquiryId }}
                onClick={() => markRead(toast.inquiryId)}
                className="mt-2 inline-flex min-h-11 items-center font-semibold text-teal underline underline-offset-4"
              >
                Review the details
              </Link>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="grid size-11 place-items-center rounded-md text-mist hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Phones: one column with the bottom tab bar. Desktop (lg+): a left sidebar with the same four
          destinations and a wider content area. */}
      <div className="mx-auto max-w-3xl lg:grid lg:max-w-6xl lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-10 lg:px-8">
        <nav
          aria-label="Manager sections"
          className="sticky top-[4.25rem] hidden h-[calc(100dvh-4.25rem)] self-start py-6 lg:block"
        >
          <div className="on-dark rounded-3xl bg-ink p-2.5 shadow-lift">
            <ul className="space-y-1">
              {TABS.map((t) => (
                <li key={t.to}>
                  <Link
                    to={t.to}
                    activeOptions={{ exact: t.exact }}
                    className="group flex min-h-12 items-center gap-3 rounded-md px-4 font-semibold text-mist transition-colors duration-(--motion-fast) hover:bg-surface hover:text-white data-[status=active]:bg-surface data-[status=active]:text-white"
                  >
                    <t.icon
                      className="size-5 text-mist group-data-[status=active]:text-teal"
                      aria-hidden="true"
                    />
                    <span className="flex-1">{t.label}</span>
                    {t.label === "Inquiries" && newCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="grid min-w-5 place-items-center rounded-full bg-pink px-1.5 text-xs leading-5 font-bold text-white"
                      >
                        {newCount}
                      </span>
                    )}
                    {t.label === "Inquiries" && newCount > 0 && (
                      <span className="sr-only">, {newCount} new</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <p className="eyebrow mt-6 mb-1 px-3 text-muted-ink">Quick links</p>
          <ul className="space-y-1">
            <li>
              <Link
                to="/manager/inquiries/new"
                className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-slate transition-colors duration-(--motion-fast) hover:bg-stone"
              >
                <Plus className="size-4 text-teal-deep" aria-hidden="true" />{" "}
                {SHOW_GROWTH ? "Add a customer or partner" : "Add a customer"}
              </Link>
            </li>
            {SHOW_GROWTH && (
              <li>
                <Link
                  to="/manager/growth"
                  className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-slate transition-colors duration-(--motion-fast) hover:bg-stone"
                >
                  <TrendingUp className="size-4 text-teal-deep" aria-hidden="true" /> Grow My
                  Business
                </Link>
              </li>
            )}
          </ul>
        </nav>
        <main
          id="main"
          className="min-w-0 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 lg:px-0 lg:pb-12 lg:pt-8"
        >
          <Outlet />
        </main>
      </div>

      <nav
        aria-label="Business Manager"
        className="on-dark fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-ink shadow-lift lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto grid max-w-3xl grid-cols-4">
          {TABS.map((t) => (
            <li key={t.to}>
              <Link
                to={t.to}
                activeOptions={{ exact: t.exact }}
                className="group relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.72rem] font-semibold text-mist data-[status=active]:text-white"
              >
                <span className="relative grid h-8 w-14 place-items-center rounded-full transition-colors duration-(--motion-fast) group-data-[status=active]:bg-teal group-data-[status=active]:text-ink">
                  <t.icon className="size-[1.4rem]" aria-hidden="true" />
                  {t.label === "Inquiries" && newCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 right-1.5 grid min-w-[1.15rem] place-items-center rounded-full bg-pink px-1 text-[0.65rem] leading-[1.15rem] font-bold text-white"
                    >
                      {newCount}
                    </span>
                  )}
                </span>
                {t.label}
                {t.label === "Inquiries" && newCount > 0 && (
                  <span className="sr-only">, {newCount} new</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
