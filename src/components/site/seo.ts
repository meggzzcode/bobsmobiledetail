import { DEMO_MODE } from "@/config/demo";
import { business } from "@/content";

export function pageHead(title: string, description: string, path: string) {
  const full =
    path === "/"
      ? `${business.name} — Mobile Car Detailing in Paulding & Cobb County, GA`
      : `${title} — ${business.name}`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: path },
      { name: "twitter:card", content: "summary_large_image" },
      ...(DEMO_MODE ? [{ name: "robots", content: "noindex, nofollow" }] : []),
    ],
    links: [{ rel: "canonical", href: path }],
  };
}
