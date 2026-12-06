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
