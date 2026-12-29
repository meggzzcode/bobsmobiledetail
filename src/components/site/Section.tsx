import type { ReactNode } from "react";

/** Eyebrow + sentence-case heading + optional intro. `rule` adds the thin teal-to-magenta accent
 * line (use on at most one or two headings per page). */
export function SectionHead({
  eyebrow,
  title,
  children,
  tone = "light",
  align = "left",
  id,
  rule = false,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  tone?: "light" | "dark";
  align?: "left" | "center";
  id?: string;
  rule?: boolean;
  className?: string;
}) {
  return (
    <div className={`max-w-2xl ${align === "center" ? "mx-auto text-center" : ""} ${className}`}>
      {eyebrow && (
        <p className={`eyebrow mb-3 ${tone === "dark" ? "text-teal" : "text-teal-deep"}`}>
          {eyebrow}
        </p>
      )}
      <h2 id={id} className={`h-section ${tone === "dark" ? "text-white" : "text-ink"}`}>
        {title}
      </h2>
      {rule && <span aria-hidden="true" className="accent-rule mt-4 sm:mt-5" />}
      {children && (
        <div
          className={`text-lead mt-3 sm:mt-4 ${tone === "dark" ? "text-mist" : "text-muted-ink"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** The dark top of an inner page: label, big headline and, beside it on wide screens, the intro. */
export function PageHero({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section className="on-dark under-header ink-glow text-white">
      <div className="wrap grid gap-x-16 gap-y-4 pt-8 pb-9 sm:pt-14 sm:pb-14 lg:grid-cols-[7fr_5fr] lg:items-end lg:pt-20 lg:pb-20">
        <div className="min-w-0">
          <p className="eyebrow text-teal">{eyebrow}</p>
          <h1 className="h-display mt-3">{title}</h1>
        </div>
        {children && <div className="min-w-0 text-mist">{children}</div>}
      </div>
    </section>
  );
}
