import { useCallback, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { cleanPartnerRef } from "@/shared/partner-code";
import { pageHead } from "@/components/site/seo";
import { QuoteFlow } from "@/components/quote/QuoteFlow";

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
      "Request a Quote",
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
      <section className="border-b border-line-light bg-paper">
        <div className={compact ? "wrap py-3 sm:py-4" : "wrap py-5 sm:py-10 lg:py-14"}>
          <p className="eyebrow text-teal-deep">Request a quote</p>
          {compact ? (
            <h1 className="mt-1 font-display text-lg font-bold text-ink">
              Get your personalized quote.
            </h1>
          ) : (
            <>
              <h1 className="h-display mt-2 max-w-3xl text-ink max-sm:text-[2.1rem] sm:mt-3">
                Get your personalized quote.
              </h1>
              <Link
                to="/returning-customer"
                className="mt-2 inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
              >
                Returning customer?
              </Link>
              <p className="text-lead mt-3 hidden max-w-xl text-slate sm:block">
                Tell Bob about your vehicle and what you need. He'll help you find the right detail.
              </p>
            </>
          )}
        </div>
      </section>
      <section className="bg-paper pb-10 pt-5 sm:pt-8 lg:pb-20 lg:pt-10">
        <div className="wrap">
          <QuoteFlow
            initialService={search.service}
            initialConcern={search.concern}
            partnerRef={search.ref}
            onStepChange={onStepChange}
          />
        </div>
      </section>
    </>
  );
}
