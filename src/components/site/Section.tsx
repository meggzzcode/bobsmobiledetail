import type { ReactNode } from "react";

export function SectionHead({
  eyebrow,
  title,
  children,
  tone = "light",
  align = "left",
  id,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  tone?: "light" | "dark";
  align?: "left" | "center";
  id?: string;
}) {
  return (
    <div className={`max-w-2xl ${align === "center" ? "mx-auto text-center" : ""}`}>
      {eyebrow && (
        <p className={`eyebrow mb-3 ${tone === "dark" ? "text-teal" : "text-teal-deep"}`}>
          {eyebrow}
        </p>
      )}
      <h2 id={id} className={`h-section ${tone === "dark" ? "text-white" : "text-ink"}`}>
        {title}
      </h2>
      {children && (
        <div
          className={`mt-3 text-base sm:mt-4 sm:text-lg ${tone === "dark" ? "text-mist" : "text-slate/80"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
