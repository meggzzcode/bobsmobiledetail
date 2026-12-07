import { business, isApprovedImage } from "@/content";

/**
 * Uses the logo image from business.json when set and approved; otherwise a typographic wordmark.
 * `tone` is the surface it sits on: "light" (ivory header) or "dark" (charcoal footer / menu).
 */
export function Logo({
  size = "md",
  tone = "light",
}: {
  size?: "md" | "lg";
  tone?: "light" | "dark";
}) {
  if (business.logo && isApprovedImage(business.logo)) {
    return (
      <img
        src={business.logo}
        alt={business.logoAlt}
        width={391}
        height={200}
        className={
          size === "lg"
            ? "h-24 w-auto max-w-[300px] object-contain"
            : "h-14 w-auto max-w-[190px] object-contain lg:h-16 lg:max-w-[220px]"
        }
      />
    );
  }
  const dark = tone === "dark";
  // Wordmark: the owner's name large and tight, the trade set small and spaced beneath a short
  // magenta rule (the one place magenta appears in the interface chrome).
  return (
    <span className="inline-flex flex-col leading-none" aria-label={business.logoWording}>
      <span
        aria-hidden="true"
        className={`font-display font-bold tracking-[0.01em] ${dark ? "text-white" : "text-ink"} ${size === "lg" ? "text-[3.25rem]" : "text-[1.85rem] sm:text-[2.1rem]"}`}
      >
        Bob’s
      </span>
      <span
        aria-hidden="true"
        className={`mt-1 block h-[2px] bg-pink ${size === "lg" ? "w-10" : "w-6"}`}
      />
      <span
        aria-hidden="true"
        className={`mt-1.5 font-sans font-semibold tracking-[0.24em] uppercase ${dark ? "text-teal" : "text-teal-deep"} ${size === "lg" ? "text-xs" : "text-[0.62rem]"}`}
      >
        Mobile Detail
      </span>
    </span>
  );
}
