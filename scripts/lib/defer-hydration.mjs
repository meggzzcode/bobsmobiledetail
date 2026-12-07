/**
 * Post-build HTML transform: start the page's JavaScript AFTER the hero photograph has painted.
 *
 * Why: the prerendered pages are complete HTML. The photograph (the largest contentful element), the
 * stylesheet and two fonts are all a visitor needs to see the page; the ~85 KB (brotli) React/router
 * bundle only adds interactivity (menus, the contact dialog). Left alone, the browser fetches that
 * bundle and its ~25 modulepreloaded chunks in parallel with the photograph, and on a slow phone
 * connection they share the same bandwidth, so the photograph (LCP) arrives later.
 *
 * What it does, per public page:
 *  - removes the `<link rel="modulepreload">` tags from the head,
 *  - replaces the entry `<script type="module" async src=...>` with a tiny inline loader that, once the
 *    high-priority image has loaded and painted (or `load` fires when the page has none), adds the same
 *    modulepreload links in one parallel batch and then the same entry script.
 *  - starts early (no waiting for the photograph) on first input (pointer, key, touch, scroll) and
 *    after a 4 s failsafe, so a slow or failed image never leaves the page without scripts.
 *
 * Nothing else changes: same files, same order of execution inside the app, no content differences. Without
 * JavaScript the page is identical. Pages with no entry script (the static 404) are returned unchanged.
 * docs/PERFORMANCE.md explains the trade-off (hydration starts a little later) and how to turn it off
 * (`DEFER_HYDRATION=0` at build time).
 */
const ENTRY = /<script type="module" async="" src="([^"]+)"><\/script>/;
const PRELOAD = /<link rel="modulepreload" href="([^"]+)"\/>/g;

export function deferHydration(html) {
  const m = ENTRY.exec(html);
  if (!m) return html;
  const entry = m[1];
  const preloads = [...html.matchAll(PRELOAD)].map((x) => x[1]).filter((h) => h !== entry);
  const loader =
    "<script>(function(){var E=" +
    JSON.stringify(entry) +
    ",M=" +
    JSON.stringify(preloads) +
    ",s=0;function go(){if(s)return;s=1;" +
    'M.forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.href=h;document.head.appendChild(l)});' +
    'var c=document.createElement("script");c.type="module";c.src=E;document.head.appendChild(c)}' +
    // After the frame that painted the photograph, not before it.
    "function later(){requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(go,0)})})}" +
    "var i=document.querySelector('img[fetchpriority=\"high\"]');" +
    'if(i&&!i.complete){i.addEventListener("load",later,{once:true});i.addEventListener("error",later,{once:true})}' +
    'else if(i||document.readyState==="complete"){later()}' +
    'else{addEventListener("load",later,{once:true})}' +
    "setTimeout(go,4000);" +
    '["pointerdown","keydown","touchstart","scroll"].forEach(function(t){addEventListener(t,go,{once:true,passive:true})})' +
    "})()</script>";
  return html.replace(PRELOAD, "").replace(ENTRY, () => loader);
}
