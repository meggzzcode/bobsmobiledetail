import { useEffect, useState } from "react";

/**
 * False during server render and the first client render, true afterwards. Use for UI driven by the
 * query string: static prerendered HTML cannot know it, so the first render must match the static
 * markup and the query-specific view is applied right after hydration (avoids hydration mismatches).
 */
export function useHydrated(): boolean {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}
