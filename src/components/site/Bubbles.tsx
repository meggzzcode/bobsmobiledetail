/** Signature motif: a small cluster of bubbles drawn from Bob's logo. Decorative only. */
export function Bubbles({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" className={`pointer-events-none ${className}`} fill="none">
      <circle cx="38" cy="70" r="30" stroke="var(--teal)" strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx="28" cy="60" r="6" fill="var(--teal)" fillOpacity="0.25" />
      <circle cx="84" cy="36" r="16" stroke="var(--teal)" strokeOpacity="0.45" strokeWidth="1.5" />
      <circle cx="96" cy="84" r="7" fill="var(--pink)" />
      <circle cx="72" cy="104" r="4" stroke="var(--pink)" strokeWidth="1.5" />
      <circle cx="62" cy="18" r="3.5" fill="var(--teal)" />
    </svg>
  );
}
