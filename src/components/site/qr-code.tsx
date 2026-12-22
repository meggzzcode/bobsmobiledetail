import { useMemo } from "react";
import { qrMatrix } from "@/features/toolkit/promo/qr";

/** The link as a scannable code. Never shown for a link that is not final. */
export function QrCode({
  url,
  label,
  className = "size-44",
}: {
  url: string;
  label: string;
  className?: string;
}) {
  const m = useMemo(() => qrMatrix(url), [url]);
  const quiet = 4;
  const n = m.length + quiet * 2;
  let d = "";
  m.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${n} ${n}`}
      className={`${className} rounded-md border border-line-light bg-white`}
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
