import { DEMO_MODE } from "./demo";

/**
 * Parts of the Business Manager that are built but hidden, to keep it simple for the owner. Nothing is deleted: the
 * pages and their data stay, and setting a value to true shows the entry points again.
 */

/** "Grow My Business": partners, outreach messages, flyers, QR codes and customer opportunities. */
// The one switch: build with VITE_SHOW_GROWTH=true (the browser tests do, so the hidden screens stay tested).
export const SHOW_GROWTH: boolean = import.meta.env["VITE_SHOW_GROWTH"] === "true";

/** Community visits on Home and Schedule. A real booked visit is never hidden; only the demo's samples are. */
export const SHOW_VISITS: boolean = SHOW_GROWTH || !DEMO_MODE;
