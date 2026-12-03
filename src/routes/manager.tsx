import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { Bell, Home, Inbox, Globe, Menu, X } from "lucide-react";
import { dismissToast, markRead, useManager } from "@/features/manager/store";
import { useInquiries } from "@/features/manager/source";
import { managerHead } from "@/components/manager/ui";
import { DEMO_MODE, STAGING } from "@/config/demo";
import { registerManagerSw } from "@/features/manager/pwa";
import { useEffect, useState } from "react";
import { approvedUploads, business } from "@/content";

export const Route = createFileRoute("/manager")({
  head: () => {
    const h = managerHead("Business Manager");
    return {
      ...h,
      meta: [
        ...h.meta,
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-title", content: "Business Manager" },
        { name: "theme-color", content: "#0B0F14" },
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
  { to: "/manager/inquiries", label: "Inquiries", icon: Inbox, exact: false },
  { to: "/manager/website", label: "Website", icon: Globe, exact: false },
  { to: "/manager/more", label: "More", icon: Menu, exact: false },
] as const;

function ManagerLayout() {
  const unread = useManager((s) => s.notifications.filter((n) => !n.read).length);
  const toast = useManager((s) => s.toast);
  const newCount = useInquiries().inquiries.filter((i) => i.status === "new").length;
  const [online, setOnline] = useState(true);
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
    <div className="min-h-dvh bg-paper">
      {DEMO_MODE && (
        <aside
          aria-label="Demonstration notice"
          className="bg-pink-deep px-4 py-1 text-center text-[11px] font-medium max-sm:leading-snug text-white"
        >
          Business Manager demonstration — sample data only. This page is not protected and nothing
          is saved.
        </aside>
      )}
      {STAGING && (
        <aside
          aria-label="Staging notice"
          className="bg-pink-deep px-4 py-1 text-center text-[11px] font-medium max-sm:leading-snug text-white"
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
          You're offline. Customer inquiries need an internet connection and are not stored on this
          phone.
        </div>
      )}
      <header className="sticky top-0 z-30 bg-ink text-white">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link
            to="/manager"
            className="flex min-w-0 items-center gap-2 leading-none"
            aria-label="Business Manager home"
          >
            {business.logo && approvedUploads.includes(business.logo) ? (
              <>
                <img
                  src={business.logo}
                  alt={business.logoAlt}
                  className="h-9 w-auto max-w-[110px] object-contain"
                />
                <span className="truncate font-display text-[0.7rem] font-bold uppercase tracking-[0.14em] text-teal">
                  Business Manager
                </span>
              </>
            ) : (
              <span className="block">
                <span className="block font-display text-2xl font-extrabold tracking-wide text-teal">
                  BOB'S
                </span>
                <span className="block font-display text-[0.7rem] font-bold tracking-[0.2em] text-pink">
                  BUSINESS MANAGER
                </span>
              </span>
            )}
          </Link>
          <Link
            to="/manager/more"
            hash="notifications"
            className="relative grid size-11 place-items-center rounded-full border border-line-dark"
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
      </header>

      {toast && (
        <div role="status" className="mx-auto max-w-3xl px-4 pt-4">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-lg border-l-4 border-teal bg-ink p-4 text-white shadow-lg">
            <Bell className="mt-0.5 size-5 text-teal" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{toast.title}</p>
              <p className="text-sm text-mist">{toast.body}</p>
              <Link
                to="/manager/inquiries/$id"
                params={{ id: toast.inquiryId }}
                onClick={() => markRead(toast.inquiryId)}
                className="mt-2 inline-flex min-h-10 items-center font-semibold text-teal underline underline-offset-4"
              >
                Review the details
              </Link>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              className="grid size-10 place-items-center rounded-md text-mist hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <main
        id="main"
        className="mx-auto max-w-3xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5"
      >
        <Outlet />
      </main>

      <nav
        aria-label="Business Manager"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line-dark bg-ink"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto grid max-w-3xl grid-cols-4">
          {TABS.map((t) => (
            <li key={t.to}>
              <Link
                to={t.to}
                activeOptions={{ exact: t.exact }}
                className="group relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold text-mist data-[status=active]:text-teal"
              >
                <span className="relative grid h-8 w-14 place-items-center rounded-full transition-colors group-data-[status=active]:bg-teal/15">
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
