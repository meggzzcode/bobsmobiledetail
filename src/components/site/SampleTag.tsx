import { ILLUSTRATIVE_LABEL, PRIVATE_PREVIEW, SAMPLE_LABEL } from "@/config/demo";

export function SampleTag({
  show = true,
  subtle = false,
  className = "",
}: {
  show?: boolean;
  subtle?: boolean;
  className?: string;
}) {
  if (!show) return null; // illustrative imagery is labelled in production too
  return (
    <span
      className={`pointer-events-none absolute z-10 rounded-sm px-1.5 py-px text-[0.62rem] font-medium ${subtle ? "bg-ink/40 text-white/80" : "bg-ink/65 text-white"} ${className || "bottom-2 left-2"}`}
    >
      {PRIVATE_PREVIEW ? SAMPLE_LABEL : ILLUSTRATIVE_LABEL}
    </span>
  );
}
