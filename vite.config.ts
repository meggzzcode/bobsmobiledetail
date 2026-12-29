// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { resolveAppEnv } from "./scripts/app-env.mjs";

// Demonstration stays ON unless the build explicitly sets VITE_DEMO_MODE=false (see src/config/demo.ts).
const ENV = resolveAppEnv(process.env["VITE_APP_ENV"], process.env["VITE_DEMO_MODE"]);
const DEMO = ENV === "demo";

export default defineConfig({
  vite: {
    // Build time, so the first client render of date-dependent UI matches the prerendered HTML.
    define: {
      __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
      // Lets a production build drop review-only content (src/content/example-inclusions.ts) altogether.
      __PRODUCTION__: JSON.stringify(ENV === "production"),
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    // Every customer-facing route is prerendered to static HTML (Cloudflare Pages-ready).
    pages: [
      { path: "/" },
      { path: "/services" },
      { path: "/our-work" },
      { path: "/about" },
      { path: "/areas" },
      { path: "/partnerships" },
      { path: "/book" },
      { path: "/add-photos" },
      { path: "/questions" },
      { path: "/returning-customer" },
      { path: "/my-plan" },
      { path: "/my-visit" },
      { path: "/privacy" },
      // ONE shell for every public community page (/community/{id}, /community/{id}/visit/{id},
      // /community/status/). The host rewrites /community/* to /community/ (status 200); the client routes.
      { path: "/community" },
      // Owner Business Manager. Demo: sample inquiry pages. Live: one static /manager/inquiry page;
      // the record is loaded from the protected API using ?id=.
      { path: "/manager" },
      { path: "/manager/schedule" },
      { path: "/manager/inquiries" },
      { path: "/manager/inquiries/new" },
      { path: "/manager/website" },
      { path: "/manager/more" },
      { path: "/manager/help" },
      { path: "/manager/growth" },
      { path: "/manager/opportunities" },
      // Growth detail pages: ONE static page each (demo and live), record id in ?id= / ?partnerId=
      // (hosting cannot prerender dynamic ids; see src/features/manager/links.ts).
      { path: "/manager/partner" },
      { path: "/manager/visit" },
      { path: "/manager/visit-new" },
      ...(DEMO
        ? [
            "q-1042",
            "q-1041",
            "q-1045",
            "q-1046",
            "q-1047",
            "q-1048",
            "p-207",
            "q-1039",
            "q-1033",
            "q-1030",
            "p-188",
          ]
        : []
      ).map((id) => ({
        path: `/manager/inquiries/${id}`,
      })),
      ...(DEMO ? [] : [{ path: "/manager/inquiry" }]),
    ],
    prerender: { enabled: true, autoStaticPathsDiscovery: false, crawlLinks: false },
  },
});
