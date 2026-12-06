import { ILLUSTRATIVE_LABEL, PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";

export function SampleTag({ show = true, className = "" }: { show?: boolean; className?: string }) {
  if (!show) return null; // illustrative imagery is labelled in production too
  return (
    <span
      className={`pointer-events-none absolute z-10 rounded-sm bg-ink/80 px-2 py-1 text-[0.68rem] font-semibold tracking-wide text-white backdrop-blur-sm ${className || "bottom-2 left-2"}`}
    >
      {PRIVATE_PREVIEW ? SAMPLE_LABEL : ILLUSTRATIVE_LABEL}
    </span>
  );
}
