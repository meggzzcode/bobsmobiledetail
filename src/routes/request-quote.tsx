import { createFileRoute } from "@tanstack/react-router";
import { cleanPartnerRef } from "@/features/inquiry/submit";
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
  return (
    <>
      <section className="border-b border-line-light bg-paper">
        <div className="wrap py-8 sm:py-12 lg:py-14">
          <p className="eyebrow text-teal-deep">Request a quote</p>
          <h1 className="h-display mt-3 max-w-3xl text-ink">Get your personalized quote.</h1>
          <p className="text-lead mt-4 max-w-xl text-slate">
            Tell me a little about your vehicle and what you need. I'll help you find the right
            detail.
          </p>
        </div>
      </section>
      <section className="bg-paper pb-10 pt-8 sm:pt-10 lg:pb-20 lg:pt-12">
        <div className="wrap">
          <QuoteFlow
            initialService={search.service}
            initialConcern={search.concern}
            partnerRef={search.ref}
          />
        </div>
      </section>
    </>
  );
}
