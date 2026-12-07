import { ContactAction } from "@/components/site/contact";
import type { EstimateDisplay } from "@/features/quote/flow";

export const ESTIMATE_COPY =
  "This is a website estimate. Bob will confirm the final price and any applicable travel charge.";

/** The estimate breakdown. Unknown parts are labelled, never shown as zero; a subtotal is never called a total. */
export function EstimateLines({ display }: { display: EstimateDisplay }) {
  return (
    <>
      <dl className="divide-y divide-line-light text-[0.95rem]" data-testid="estimate-lines">
        {display.rows.map((r) => (
          <div
            key={r.key}
            className={`flex items-baseline justify-between gap-4 py-1.5 ${r.total ? "pt-2.5 font-semibold text-ink" : ""}`}
          >
            <dt className={r.total ? "text-ink" : "text-slate"}>{r.label}</dt>
            <dd
              className={`shrink-0 text-right font-semibold text-ink ${r.total ? "text-xl" : ""}`}
              data-testid={`est-${r.key}`}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      {display.totalKind === "subtotal" && (
        <p className="mt-1 text-sm font-semibold text-ink" data-testid="estimate-not-final">
          Not a final total: some charges are still to be confirmed.
        </p>
      )}
      {!display.priced && (
        <p className="mt-2 text-sm text-slate" data-testid="estimate-personalized">
          This will be a personalized quote. No price is estimated here.
        </p>
      )}
      <p className="mt-2 text-sm text-muted-ink">{ESTIMATE_COPY}</p>
    </>
  );
}

/** Compact estimate card used inline on phones and in the side column on desktop. */
export function EstimatePanel({
  display,
  className = "",
}: {
  display: EstimateDisplay;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="estimate-heading"
      data-testid="estimate-panel"
      className={`rounded-md border-2 border-teal-deep bg-white p-4 ${className}`}
    >
      <h3 id="estimate-heading" className="font-display text-xl font-bold text-ink">
        Your estimate
      </h3>
      <div className="mt-0.5">
        <EstimateLines display={display} />
      </div>
    </section>
  );
}

/** Restrained "talk to Bob" line. Honors demonstration mode through ContactAction. */
export function SpeakToBob({ className = "" }: { className?: string }) {
  const link =
    "font-semibold text-teal-deep underline underline-offset-4 inline-flex min-h-11 items-center";
  return (
    <p className={`flex flex-wrap items-center gap-x-3 text-sm text-muted-ink ${className}`}>
      <span>Prefer to speak directly with Bob?</span>
      <ContactAction kind="call" className={link}>
        Call Bob
      </ContactAction>
      <ContactAction kind="text" className={link}>
        Text Bob
      </ContactAction>
    </p>
  );
}
