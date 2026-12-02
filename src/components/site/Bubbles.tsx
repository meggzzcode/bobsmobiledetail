/**
 * Signature motif: an understated cluster of four thin teal rings drawn from Bob's logo.
 * Decorative only — absolutely positioned, never interactive, never animated.
 * Callers place it at a section edge (inside an overflow-hidden parent) and hide it
 * at widths where there is no free negative space.
 */
export function Bubbles({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 120 120"
      fill="none"
      className={`pointer-events-none absolute select-none ${className}`}
    >
      <g stroke="var(--teal)" strokeWidth="1.25" vectorEffect="non-scaling-stroke">
        <circle cx="44" cy="70" r="28" strokeOpacity="0.22" />
        <circle cx="88" cy="38" r="14" strokeOpacity="0.18" />
        <circle cx="94" cy="86" r="7" strokeOpacity="0.14" />
        <circle cx="62" cy="22" r="4" strokeOpacity="0.12" />
      </g>
    </svg>
  );
}
