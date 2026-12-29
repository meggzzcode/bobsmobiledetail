import { Link, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, Phone, MessageSquare, X, Instagram, Facebook, Mail } from "lucide-react";
import { DEMO_MODE, DEMO_NOTICE, PRIVATE_PREVIEW, STAGING_NOTICE } from "@/config/demo";
import { useHydrated } from "@/hooks/use-hydrated";
import { useTyping } from "@/hooks/use-typing";
import { business, activeAnnouncement } from "@/content";
import { Logo } from "./Logo";
import { btn } from "./btn";
import { Arrow } from "./Arrow";
import { ContactAction } from "./contact";
import { QUOTE_TEXT } from "@/features/quote/message";

const NAV = [
  { to: "/services/", label: "Services" },
  { to: "/our-work/", label: "Our Work" },
  { to: "/about/", label: "About" },
  { to: "/partnerships/", label: "Partnerships" },
] as const;
/** The menu sheet also lists Home (the logo is the desktop home link). */
const MENU_NAV = [{ to: "/", label: "Home" }, ...NAV] as const;
/** Smaller links in the menu sheet and the footer. */
const MORE_NAV = [
  { to: "/areas/", label: "Service areas" },
  { to: "/questions/", label: "Questions" },
  { to: "/returning-customer/", label: "Returning customer" },
] as const;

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
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  const closeMenu = useCallback((returnFocus: boolean) => {
    const d = ref.current;
    if (!d?.open) return;
    d.open = false;
    if (returnFocus) d.querySelector<HTMLElement>("summary")?.focus();
  }, []);
  // Enhancement after hydration: Escape and a tap outside close the menu (focus returns to the trigger on
  // Escape), and following a link closes it. Opening needs no script at all (native <details>).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu(true);
    };
    const onPointer = (e: PointerEvent) => {
      const d = ref.current;
      if (d?.open && e.target instanceof Node && !d.contains(e.target)) closeMenu(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [closeMenu]);
  // Close only on a real route CHANGE. This effect also runs on mount, which would close a menu the
  // visitor opened natively before hydration finished (N-01).
  const prevPath = useRef(pathname);
  useEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    closeMenu(false);
  }, [pathname, closeMenu]);
  return (
    // A floating charcoal bar: the page scrolls behind it, and dark page tops run up underneath.
    <header className="on-dark pointer-events-none sticky top-0 z-40 px-2 py-1 text-white sm:px-4 lg:py-2">
      <div className="pointer-events-auto relative mx-auto flex min-h-[4.25rem] flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-[1.75rem] border border-white/10 bg-ink/92 py-1 pr-2 pl-3 shadow-lift backdrop-blur-md sm:gap-x-4 sm:pl-5 lg:min-h-[4.5rem] lg:pr-3 xl:max-w-[1320px]">
        <Link to="/" className="min-w-0 shrink rounded-sm">
          <Logo tone="dark" />
          <span className="sr-only"> — home</span>
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1 xl:gap-3">
            {NAV.map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className="block rounded-full px-3 py-2 text-[0.95rem] font-semibold text-white/85 transition-colors duration-(--motion-fast) hover:bg-white/10 hover:text-white data-[status=active]:bg-white/12 data-[status=active]:text-teal"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Bob's photos live on Instagram. Icon only until there is room for the word. */}
          {business.instagram && (
            <a
              href={business.instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram (opens in a new tab)"
              data-testid="header-instagram"
              className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/25 text-sm font-semibold text-white hover:border-teal hover:text-teal md:w-auto md:px-4 lg:w-11 lg:px-0 2xl:w-auto 2xl:px-4"
            >
              <Instagram className="size-5" aria-hidden="true" />
              <span className="hidden md:inline lg:hidden 2xl:inline">Instagram</span>
            </a>
          )}
          <Link
            to="/returning-customer/"
            className={btn({
              variant: "outlineDark",
              size: "sm",
              className:
                "max-w-[6.75rem] border-teal/60 px-2 text-center text-[0.8rem] leading-tight whitespace-normal max-[359px]:hidden 2xl:max-w-none 2xl:text-sm",
            })}
          >
            Returning customer?
          </Link>
          <ContactAction
            kind="call"
            className="hidden min-h-11 items-center gap-2 rounded-sm px-2 py-2 text-sm font-semibold text-white hover:text-teal xl:inline-flex"
          >
            <Phone className="size-4 text-teal" aria-hidden="true" />
            {business.phoneDisplay}
          </ContactAction>
          <Link
            to="/request-quote/"
            className={btn({ variant: "teal", size: "sm", className: "hidden sm:inline-flex" })}
          >
            Book your detail <Arrow />
          </Link>
          {/* Native disclosure: opens on the very first tap, before any script has loaded. */}
          <details ref={ref} data-menu className="group/menu lg:hidden">
            <summary className="inline-flex h-11 cursor-pointer list-none items-center gap-2 rounded-full bg-white px-3 text-sm sm:pr-4 sm:pl-3.5 font-semibold text-ink transition-colors duration-(--motion-fast) hover:bg-paper [&::-webkit-details-marker]:hidden">
              <Menu className="size-5 text-teal-deep group-open/menu:hidden" aria-hidden="true" />
              <X
                className="hidden size-5 text-teal-deep group-open/menu:block"
                aria-hidden="true"
              />
              <span className="group-open/menu:hidden max-sm:sr-only">Menu</span>
              <span className="hidden group-open/menu:inline max-sm:group-open/menu:sr-only">
                Close
              </span>
            </summary>
            <div
              className="on-dark absolute inset-x-0 top-full mt-2 max-h-[calc(100dvh-var(--header-h)-0.5rem)] overflow-y-auto rounded-3xl border border-white/10 bg-ink px-5 pt-2 text-white shadow-lift"
              style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
            >
              <nav aria-label="Mobile">
                <ul>
                  {MENU_NAV.map((n) => (
                    <li key={n.to} className="border-b border-line-dark">
                      <Link
                        to={n.to}
                        activeOptions={{ exact: n.to === "/" }}
                        onClick={() => closeMenu(false)}
                        className="flex min-h-14 items-center justify-between font-display text-[1.7rem] font-bold text-white data-[status=active]:text-teal"
                      >
                        {n.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <ul className="flex flex-wrap gap-x-6 pt-2">
                {MORE_NAV.map((n) => (
                  <li key={n.to} className={n.to === "/returning-customer/" ? "w-full pt-2" : ""}>
                    <Link
                      to={n.to}
                      onClick={() => closeMenu(false)}
                      className={
                        n.to === "/returning-customer/"
                          ? btn({ variant: "outlineDark", className: "w-full border-teal" })
                          : "inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 data-[status=active]:text-teal"
                      }
                    >
                      {n.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="pt-4">
                <Link
                  to="/request-quote/"
                  onClick={() => closeMenu(false)}
                  className={btn({ variant: "teal", size: "lg", className: "w-full" })}
                >
                  Book your detail <Arrow />
                </Link>
                <p className="mt-4 mb-2 text-sm text-mist">
                  Prefer to call or text Bob? {business.serviceAreaText}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <ContactAction
                    kind="call"
                    className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-line-dark font-semibold text-white"
                  >
                    <Phone className="size-4 text-teal" aria-hidden="true" /> Call
                  </ContactAction>
                  <ContactAction
                    kind="text"
                    className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-line-dark font-semibold text-white"
                  >
                    <MessageSquare className="size-4 text-teal" aria-hidden="true" /> Text
                  </ContactAction>
                </div>
              </div>
            </div>
          </details>
        </div>
      </div>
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
  if (/^\/(request-quote|returning-customer|my-plan|partnerships|community)(\/|$)/.test(path))
    return null;
  return (
    <aside
      aria-label="Contact Bob"
      data-mobilebar
      hidden={typing || heroCtaVisible}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line-light bg-paper shadow-lift lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-[auto_auto_1fr] gap-2 px-3 py-2">
        <ContactAction
          kind="call"
          className="flex min-h-12 min-w-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-full border border-ink/25 text-xs font-semibold text-ink"
        >
          <Phone className="size-[1.15rem] text-teal-deep" aria-hidden="true" /> Call
        </ContactAction>
        <ContactAction
          kind="text"
          body={QUOTE_TEXT}
          ariaLabel="Text Bob a photo of your vehicle"
          className="flex min-h-12 min-w-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-full border border-ink/25 text-xs font-semibold text-ink"
        >
          <MessageSquare className="size-[1.15rem] text-teal-deep" aria-hidden="true" /> Text
        </ContactAction>
        <Link
          to="/request-quote/"
          className={btn({
            variant: "primary",
            size: "lg",
            className: "min-h-12 px-3 text-base font-bold",
          })}
        >
          Book your detail <Arrow className="max-[379px]:hidden" />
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
        <Link to="/" className="shrink-0 self-start rounded-sm">
          <Logo tone="dark" />
          <span className="sr-only"> — home</span>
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
          <Link to="/privacy/" className="inline-flex min-h-11 items-center hover:text-white">
            Privacy
          </Link>
        </div>
      </div>
    </footer>
  );
}

export function Footer({ compact = false }: { compact?: boolean }) {
  if (compact) return <CompactFooter />;
  const link =
    "inline-flex min-h-11 items-center transition-colors duration-(--motion-fast) hover:text-white";
  return (
    <footer className="on-dark bg-ink-2 text-mist">
      <div className="wrap grid gap-6 py-8 md:grid-cols-[1.2fr_1fr_1fr] md:gap-12 md:py-16">
        <div>
          <Logo size="lg" tone="dark" />
          <p className="mt-3 max-w-sm text-[0.95rem]">{business.serviceAreaText}</p>
          <p className="mt-1 text-sm">{business.appointmentText}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-4 md:block">
            {[
              ...NAV,
              { to: "/request-quote/", label: "Book your detail" } as const,
              ...MORE_NAV,
            ].map((n) => (
              <li key={n.to}>
                <Link to={n.to} className={link}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ul>
          <li>
            <ContactAction
              kind="call"
              className="inline-flex min-h-11 items-center gap-2 text-left font-semibold text-white hover:text-teal"
            >
              <Phone className="size-4 text-teal" aria-hidden="true" /> {business.phoneDisplay}
            </ContactAction>
          </li>
          {business.email && (
            <li>
              <ContactAction
                kind="email"
                className="inline-flex min-h-11 items-center gap-2 text-left text-[0.95rem] [overflow-wrap:anywhere] hover:text-white xl:whitespace-nowrap"
              >
                <Mail className="size-4 shrink-0 text-teal" aria-hidden="true" /> {business.email}
              </ContactAction>
            </li>
          )}
          {(business.instagram || business.facebook) && (
            <li className="flex gap-3 pt-2">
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
      </div>
      <div className="border-t border-line-dark">
        <div className="wrap flex flex-col gap-1 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {business.name}
          </p>
          {PRIVATE_PREVIEW && <p>{DEMO_MODE ? DEMO_NOTICE : STAGING_NOTICE}</p>}
          <Link to="/privacy/" className={link}>
            Privacy
          </Link>
        </div>
      </div>
    </footer>
  );
}
