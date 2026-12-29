import type { EstimateDisplay } from "@/features/quote/flow";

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
              key={`${r.key}:${r.value}`}
              className={`settle-tint shrink-0 px-1 text-right font-semibold text-ink ${r.total ? "text-xl" : ""}`}
              data-testid={`est-${r.key}`}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-slate" data-testid="estimate-note">
        {display.note}
      </p>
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
      className={`on-dark estimate-dark ink-glow rounded-2xl p-5 shadow-lift ${className}`}
    >
      <h3 id="estimate-heading" className="font-display text-2xl font-extrabold uppercase">
        Your estimate
      </h3>
      <div className="mt-0.5">
        <EstimateLines display={display} />
      </div>
    </section>
  );
}
