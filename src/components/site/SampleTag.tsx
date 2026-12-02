import { DEMO_MODE, SAMPLE_LABEL } from "@/config/demo";

export function SampleTag({ show = true, className = "" }: { show?: boolean; className?: string }) {
  if (!DEMO_MODE || !show) return null;
  return (
    <span
      className={`pointer-events-none absolute z-10 rounded-sm bg-ink/80 px-2 py-1 text-[0.68rem] font-medium tracking-wide text-white backdrop-blur-sm ${className || "bottom-2 left-2"}`}
    >
      {SAMPLE_LABEL}
    </span>
  );
}
