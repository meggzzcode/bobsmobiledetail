import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Menu, Phone, MessageSquare, X, Instagram, Facebook, Mail } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from "@/components/ui/sheet";
import { DEMO_MODE, DEMO_NOTICE, PRIVATE_PREVIEW, STAGING_NOTICE } from "@/config/demo";
import { useHydrated } from "@/hooks/use-hydrated";
import { useTyping } from "@/hooks/use-typing";
import { business, activeAnnouncement } from "@/content";
import { Logo } from "./Logo";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";

const NAV = [
  { to: "/services", label: "Services" },
  { to: "/our-work", label: "Our Work" },
  { to: "/about", label: "About & Areas" },
  { to: "/partnerships", label: "Partnerships" },
] as const;
/** The menu sheet also lists Home (the logo is the desktop home link). */
const MENU_NAV = [{ to: "/", label: "Home" }, ...NAV] as const;

export function DemoNotice() {
  // First render uses the BUILD date so it matches the prerendered HTML; after hydration the visitor's
  // current Georgia date applies, so an expired announcement disappears without a rebuild.
  const hydrated = useHydrated();
  const built = typeof __BUILD_DATE__ === "string" ? new Date(__BUILD_DATE__) : new Date();
  const ann = activeAnnouncement(hydrated ? new Date() : built);
  return (
    <aside aria-label="Site notices" className="empty:hidden">
      {PRIVATE_PREVIEW && (
        <div className="bg-pink-deep px-4 py-1 text-center text-xs font-semibold max-sm:leading-snug text-white sm:py-1.5 sm:text-xs">
          {DEMO_MODE ? DEMO_NOTICE : STAGING_NOTICE}
        </div>
      )}
      {ann && (
        <div className="bg-teal-deep px-4 py-1.5 text-center text-xs font-semibold text-white sm:py-2 sm:text-sm">
          {ann.title}
          {ann.description && <span className="font-normal"> — {ann.description}</span>}
        </div>
      )}
    </aside>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line-light bg-paper">
      <div className="wrap flex h-[4.25rem] items-center justify-between gap-4 lg:h-[5rem]">
        <Link to="/" className="shrink-0 rounded-sm" aria-label={`${business.name} — home`}>
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1 xl:gap-3">
            {NAV.map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className="relative block rounded-sm px-3 py-2 text-[0.95rem] font-semibold text-ink transition-colors duration-(--motion-fast) hover:text-teal-deep data-[status=active]:text-teal-deep data-[status=active]:after:absolute data-[status=active]:after:inset-x-3 data-[status=active]:after:-bottom-0.5 data-[status=active]:after:h-0.5 data-[status=active]:after:bg-teal-deep"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-3">
          <ContactAction
            kind="call"
            className="hidden items-center gap-2 rounded-sm px-2 py-2 text-sm font-semibold text-ink hover:text-teal-deep xl:inline-flex"
          >
            <Phone className="size-4 text-teal-deep" aria-hidden="true" />
            {business.phoneDisplay}
          </ContactAction>
          <Link
            to="/request-quote"
            className={btn({ variant: "primary", size: "sm", className: "hidden sm:inline-flex" })}
          >
            Request a quote <Arrow />
          </Link>
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/25 pr-4 pl-3.5 text-sm font-semibold text-ink transition-colors duration-(--motion-fast) hover:border-ink lg:hidden"
            aria-label="Open menu"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5 text-teal-deep" aria-hidden="true" />
            Menu
          </button>
        </div>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="on-dark w-full max-w-sm border-line-dark bg-ink p-0 text-white [&>button]:hidden"
        >
          <div className="flex h-[4.25rem] items-center justify-between border-b border-line-dark px-4">
            <Logo tone="dark" />
            <SheetClose
              className="grid size-11 place-items-center rounded-full border border-line-dark"
              aria-label="Close menu"
            >
              <X className="size-5" aria-hidden="true" />
            </SheetClose>
          </div>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
          <nav
            aria-label="Mobile"
            className="flex h-[calc(100%-4.25rem)] flex-col overflow-y-auto px-5 pt-2"
            style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
          >
            <ul>
              {MENU_NAV.map((n) => (
                <li key={n.to} className="border-b border-line-dark">
                  <Link
                    to={n.to}
                    activeOptions={{ exact: n.to === "/" }}
                    onClick={() => setOpen(false)}
                    className="flex min-h-14 items-center justify-between font-display text-[1.7rem] font-bold text-white data-[status=active]:text-teal"
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-6">
              <p className="mb-3 text-sm text-mist">{business.serviceAreaText}</p>
              <div className="grid grid-cols-2 gap-2">
                <ContactAction
                  kind="call"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-line-dark font-semibold text-white"
                >
                  <Phone className="size-4 text-teal" aria-hidden="true" /> Call
                </ContactAction>
                <ContactAction
                  kind="text"
                  className="flex min-h-12 items-center justify-center gap-2 rounded-md border border-line-dark font-semibold text-white"
                >
                  <MessageSquare className="size-4 text-teal" aria-hidden="true" /> Text
                </ContactAction>
              </div>
              <Link
                to="/request-quote"
                onClick={() => setOpen(false)}
                className={btn({ variant: "teal", size: "lg", className: "mt-2 w-full" })}
              >
                Request a quote <Arrow />
              </Link>
            </div>
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}

/** On Home the hero already shows the one primary quote action: the bar waits until it scrolls away. */
function useHeroCtaVisible(enabled: boolean): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") {
      setVisible(false);
      return;
    }
    const el = document.querySelector("[data-hero-cta]");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [enabled]);
  return visible;
}

export function MobileBar() {
  // The quote form is the destination of this bar; hide it there so it never covers form controls.
  const path = useRouterState({ select: (st) => st.location.pathname });
  // While a text field has focus the on-screen keyboard is up: hide the bar so it never sits over the
  // field being edited or the submit button.
  const typing = useTyping();
  const heroCtaVisible = useHeroCtaVisible(path === "/");
  // Pages with a form of their own (quote, partnership inquiry, community request) never get the bar,
  // so it can not sit over an input, a validation message or a submit button.
  if (/^\/(request-quote|partnerships|community)(\/|$)/.test(path)) return null;
  return (
    <aside
      aria-label="Contact Bob"
      data-mobilebar
      hidden={typing || heroCtaVisible}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line-light bg-paper lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-[auto_auto_1fr] gap-2 px-3 py-2">
        <ContactAction
          kind="call"
          className="flex min-h-12 min-w-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-md border border-ink/25 text-xs font-semibold text-ink"
        >
          <Phone className="size-[1.15rem] text-teal-deep" aria-hidden="true" /> Call
        </ContactAction>
        <ContactAction
          kind="text"
          className="flex min-h-12 min-w-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-md border border-ink/25 text-xs font-semibold text-ink"
        >
          <MessageSquare className="size-[1.15rem] text-teal-deep" aria-hidden="true" /> Text
        </ContactAction>
        <Link
          to="/request-quote"
          className={btn({
            variant: "primary",
            size: "lg",
            className: "min-h-12 px-3 text-base font-bold",
          })}
        >
          Request a quote <Arrow className="max-[379px]:hidden" />
        </Link>
      </div>
    </aside>
  );
}

/** Task-focused footer for the private quote route: identity, a quick way to reach Bob, the way back
 * to the website and the legal link. No marketing navigation. */
function CompactFooter() {
  return (
    <footer className="on-dark bg-ink-2 text-mist">
      <div className="wrap flex flex-col gap-5 py-7 sm:flex-row sm:items-center sm:justify-between">
        <Link
          to="/"
          className="shrink-0 self-start rounded-sm"
          aria-label={`${business.name} — home`}
        >
          <Logo tone="dark" />
        </Link>
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <li>
            <ContactAction
              kind="call"
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-white hover:text-teal"
            >
              <Phone className="size-4 text-teal" aria-hidden="true" /> Call Bob
            </ContactAction>
          </li>
          <li>
            <ContactAction
              kind="text"
              className="inline-flex min-h-11 items-center gap-2 font-semibold text-white hover:text-teal"
            >
              <MessageSquare className="size-4 text-teal" aria-hidden="true" /> Text Bob
            </ContactAction>
          </li>
          <li>
            <Link to="/" className="inline-flex min-h-11 items-center hover:text-white">
              Back to the website
            </Link>
          </li>
        </ul>
      </div>
      <div className="border-t border-line-dark">
        <div className="wrap flex flex-col gap-1 py-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {business.name}
          </p>
          {PRIVATE_PREVIEW && <p>{DEMO_MODE ? DEMO_NOTICE : STAGING_NOTICE}</p>}
          <Link to="/privacy" className="inline-flex min-h-11 items-center hover:text-white">
            Privacy
          </Link>
        </div>
      </div>
    </footer>
  );
}

export function Footer({ compact = false }: { compact?: boolean }) {
  if (compact) return <CompactFooter />;
  return (
    <footer className="on-dark bg-ink-2 text-mist">
      <div className="wrap grid gap-8 py-10 md:grid-cols-[1.3fr_1fr_1.1fr] md:gap-12 md:py-16">
        <div>
          <Logo size="lg" tone="dark" />
          <p className="mt-4 max-w-sm text-[0.95rem]">{business.description}</p>
          <p className="mt-3 text-sm max-md:hidden">{business.appointmentText}</p>
        </div>
        <nav aria-label="Footer">
          <p className="eyebrow mb-3 text-white md:mb-4">Explore</p>
          <ul className="grid grid-cols-2 gap-x-4 md:block md:space-y-1">
            {[...NAV, { to: "/request-quote", label: "Request a quote" } as const].map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className="inline-block py-1 transition-colors duration-(--motion-fast) hover:text-white"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="eyebrow mb-3 text-white md:mb-4">Contact</p>
          <ul className="space-y-2">
            <li>
              <ContactAction
                kind="call"
                className="inline-flex items-center gap-2 py-1 text-left font-semibold text-white hover:text-teal"
              >
                <Phone className="size-4 text-teal" aria-hidden="true" /> {business.phoneDisplay}
              </ContactAction>
            </li>
            {business.email && (
              <li>
                <ContactAction
                  kind="email"
                  className="inline-flex items-center gap-2 py-1 text-left break-all hover:text-white"
                >
                  <Mail className="size-4 shrink-0 text-teal" aria-hidden="true" /> {business.email}
                </ContactAction>
              </li>
            )}
            {(business.instagram || business.facebook) && (
              <li className="flex gap-3 pt-1">
                {business.instagram && (
                  <a
                    href={business.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="grid size-11 place-items-center rounded-md border border-line-dark transition-colors duration-(--motion-fast) hover:border-teal hover:text-teal"
                    aria-label="Bob's on Instagram (opens in a new tab)"
                  >
                    <Instagram className="size-5" aria-hidden="true" />
                  </a>
                )}
                {business.facebook && (
                  <a
                    href={business.facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="grid size-11 place-items-center rounded-md border border-line-dark transition-colors duration-(--motion-fast) hover:border-teal hover:text-teal"
                    aria-label="Bob's on Facebook (opens in a new tab)"
                  >
                    <Facebook className="size-5" aria-hidden="true" />
                  </a>
                )}
              </li>
            )}
          </ul>
          <p className="mt-4 text-sm max-md:hidden">{business.serviceAreaText}</p>
        </div>
      </div>
      <div className="border-t border-line-dark">
        <div className="wrap flex flex-col gap-2 py-5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {business.name}
          </p>
          {PRIVATE_PREVIEW && <p>{DEMO_MODE ? DEMO_NOTICE : STAGING_NOTICE}</p>}
          <Link to="/privacy" className="inline-block py-1 hover:text-white">
            Privacy
          </Link>
        </div>
      </div>
    </footer>
  );
}
