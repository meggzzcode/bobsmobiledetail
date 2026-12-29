import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { visitSource } from "@/shared/source";

import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import barlow800 from "@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2?url";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { ContactProvider } from "@/components/site/contact";
import { DemoNotice, Footer, Header, MobileBar } from "@/components/site/Shell";
import { btn } from "@/components/site/btn";
import { PRIVATE_PREVIEW } from "@/config/demo";
import { business } from "@/content";
import { homeTitle } from "@/components/site/seo";

function NotFoundComponent() {
  return (
    <section className="on-dark relative overflow-hidden bg-ink section-y text-white">
      <div className="wrap relative max-w-3xl py-10 text-center">
        <p className="eyebrow text-teal">Page not found</p>
        <h1 className="h-display mt-4">Looks like we missed a spot.</h1>
        <p className="mt-4 text-lg text-mist">The page you're looking for isn't here.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className={btn({ variant: "teal" })}>
            Return home
          </Link>
          <Link to="/book/" className={btn({ variant: "outlineDark" })}>
            Book your detail
          </Link>
        </div>
      </div>
    </section>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: homeTitle() },
      {
        name: "description",
        content: business.seo.homeDescription,
      },
      { property: "og:title", content: business.name },
      {
        property: "og:description",
        content: business.seo.homeDescription,
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: business.name },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#0F1719" },
      ...(PRIVATE_PREVIEW ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Body and headline faces start downloading with the stylesheet instead of after it, so text
      // swaps to the real font sooner and headings do not re-wrap late.
      ...[inter400, barlow800].map((href) => ({
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href,
        crossOrigin: "anonymous" as const,
      })),
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Noted on arrival, so a later enquiry can say where the visit came from.
  useEffect(() => {
    visitSource();
  }, []);
  // "Remember me" was removed: clear the customer details an earlier version saved on this device.
  useEffect(() => {
    try {
      localStorage.removeItem("bmd-returning");
    } catch {
      /* storage blocked: nothing was saved either */
    }
  }, []);
  // The owner Business Manager has its own app frame, without the public header, footer or contact bar.
  const isManager = useRouterState({ select: (s) => s.location.pathname.startsWith("/manager") });
  const isQuote = useRouterState({
    select: (s) =>
      /^\/(book|request-quote|returning-customer|my-plan|my-visit|partnerships|community)(\/|$)/.test(
        s.location.pathname,
      ),
  });

  // Private status pages (a resident's or member's own link) keep sentence-case headings.
  const isStatus = useRouterState({
    select: (s) => /^\/(community|my-plan|my-visit|add-photos)(\/|$)/.test(s.location.pathname),
  });

  // The private quote route gets a compact, task-focused footer instead of the full marketing footer.
  const isQuoteRoute = useRouterState({
    select: (s) => /^\/book(\/|$)/.test(s.location.pathname),
  });

  if (isManager) {
    return (
      <QueryClientProvider client={queryClient}>
        <ContactProvider>
          <Outlet />
        </ContactProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ContactProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-teal focus:px-4 focus:py-3 focus:font-semibold focus:text-ink"
        >
          Skip to content
        </a>
        <DemoNotice />
        <Header />
        <main id="main" className={isStatus ? "public calm" : "public"}>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
        </main>
        <Footer compact={isQuoteRoute} />
        {!isQuote && (
          <div
            className="h-[calc(4.25rem+env(safe-area-inset-bottom))] bg-ink-2 lg:hidden"
            aria-hidden="true"
          />
        )}
        <MobileBar />
      </ContactProvider>
    </QueryClientProvider>
  );
}
