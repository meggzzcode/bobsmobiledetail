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

export default defineConfig({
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
      { path: "/partnerships" },
      { path: "/request-quote" },
      { path: "/privacy" },
      // Owner Business Manager demo (sample data only; not linked from public navigation).
      { path: "/manager" },
      { path: "/manager/inquiries" },
      { path: "/manager/website" },
      { path: "/manager/more" },
      ...["q-1042", "q-1041", "p-207", "q-1039", "q-1033"].map((id) => ({
        path: `/manager/inquiries/${id}`,
      })),
    ],
    prerender: { enabled: true, autoStaticPathsDiscovery: false, crawlLinks: false },
  },
});
