import { useCallback, useState } from "react";
import { business } from "@/content";
import { createFileRoute } from "@tanstack/react-router";
import { cleanPartnerRef } from "@/shared/partner-code";
import { pageHead } from "@/components/site/seo";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import { SEARCH_TOWN } from "@/content/search-town";

type Search = { service?: string; concern?: string; focus?: string; ref?: string };

export const Route = createFileRoute("/request-quote")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["service"] === "string") out.service = s["service"];
    if (typeof s["concern"] === "string") out.concern = s["concern"];
    if (typeof s["focus"] === "string") out.focus = s["focus"];
    // Partner quote-link code: kept only if well-formed; anything else is silently dropped.
    const ref = cleanPartnerRef(s["ref"]);
    if (ref) out.ref = ref;
    return out;
  },
  head: () =>
    pageHead(
      `Book a Mobile Detail in ${SEARCH_TOWN}`,
      "Tell Bob about your vehicle and what you need. He'll help you find the right detail and follow up with pricing.",
      "/request-quote",
    ),
  component: QuotePage,
});

function QuotePage() {
  const search = Route.useSearch();
  // Step 1 shows the full heading and supporting copy; later steps keep the same section but compact, so the
  // active step heading is the principal one and the page does not jump.
  const [compact, setCompact] = useState(false);
  const onStepChange = useCallback((s: number) => setCompact(s > 1), []);
  return (
    <>
      <section className="on-dark under-header ink-glow text-white">
        <div
          className={
            compact
              ? "wrap pt-2 pb-10 sm:pt-4 sm:pb-14"
              : "wrap pt-4 pb-11 sm:pt-10 sm:pb-20 lg:pt-14 lg:pb-24"
          }
        >
          <div className="mx-auto max-w-3xl text-center [&>p]:justify-center">
            {compact ? (
              <h1 className="font-display text-xl font-extrabold uppercase">Book your detail.</h1>
            ) : (
              <>
                <p className="eyebrow text-teal">Book your detail</p>
                <h1 className="h-display mt-2 max-sm:text-[2.4rem] sm:mt-3">Book your detail.</h1>
                <p className="text-lead mx-auto mt-3 hidden max-w-xl text-mist sm:block">
                  Tell Bob about your vehicle and where it is. Nothing is booked until he confirms.
                </p>
              </>
            )}
          </div>
        </div>
      </section>
      <section className="bg-paper pb-10 lg:pb-20">
        <div className="wrap max-sm:px-2.5">
          <QuoteFlow
            initialService={search.service}
            partnerRef={search.ref}
            onStepChange={onStepChange}
          />
        </div>
      </section>
    </>
  );
}
