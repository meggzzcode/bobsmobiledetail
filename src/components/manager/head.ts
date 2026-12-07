import { DEMO_MODE } from "@/config/demo";
import { managerBrand } from "@/config/brand";

/**
 * Owner pages are never indexed, whatever the site's demo setting.
 *
 * Kept in its own small module: every manager route calls this from `head()`, which the router
 * keeps in the main route chunk, so importing it from `ui.tsx` would pull the whole manager UI
 * into the public pages' first load.
 */
export function managerHead(title: string) {
  const t = `${title} — ${managerBrand.titleOwner} ${managerBrand.productName}${DEMO_MODE ? " (demo)" : ""}`;
  return {
    meta: [
      { title: t },
      {
        name: "description",
        content: DEMO_MODE
          ? `Demonstration of the owner ${managerBrand.productName} for ${managerBrand.businessName}.`
          : "Private owner app.",
      },
      { property: "og:title", content: t },
      {
        property: "og:description",
        content: DEMO_MODE ? "Demonstration of the owner Business Manager." : "Private owner app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}
