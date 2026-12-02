import { business, isApprovedImage } from "@/content";

/** Uses the logo image from business.json when set; otherwise the text wordmark. */
export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  if (business.logo && isApprovedImage(business.logo)) {
    return (
      <img
        src={business.logo}
        alt={business.logoAlt}
        className={
          size === "lg"
            ? "h-20 w-auto max-w-[260px] object-contain"
            : "h-11 w-auto max-w-[150px] object-contain sm:h-12 sm:max-w-[170px]"
        }
      />
    );
  }
  return (
    <span className="inline-flex flex-col leading-none" aria-label={business.logoWording}>
      <span
        aria-hidden="true"
        className={`font-display font-extrabold tracking-wide text-teal ${size === "lg" ? "text-5xl" : "text-[1.9rem]"}`}
      >
        BOB'S
      </span>
      <span
        aria-hidden="true"
        className={`font-display font-bold tracking-[0.18em] text-pink ${size === "lg" ? "text-base" : "text-[0.7rem]"}`}
      >
        MOBILE DETAIL
      </span>
    </span>
  );
}
