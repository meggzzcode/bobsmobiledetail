/** Lightweight inline vehicle silhouettes (side view, 64x32). Decorative: the text label carries the meaning. */
const SVG = {
  viewBox: "0 0 64 32",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
  focusable: "false" as const,
  className: "h-9 w-[4.5rem]",
};

const Wheels = ({ a, b }: { a: number; b: number }) => (
  <>
    <circle cx={a} cy="23" r="4" />
    <circle cx={b} cy="23" r="4" />
  </>
);

/** Car / sedan / coupe: low roofline. */
export const CarIcon = () => (
  <svg {...SVG}>
    <path d="M8 23H5v-5l9-3 7-6h20l7 6 8 2v6h-3M16 23h28M21 9l-5 6h31" />
    <path d="M32 9v6" />
    <Wheels a={12} b={48} />
  </svg>
);
/** SUV / crossover: taller body, longer roof. */
export const SuvIcon = () => (
  <svg {...SVG}>
    <path d="M8 23H5v-7l8-3 4-6h30l5 7 6 2v7h-3M16 23h30M20 7l-3 7h40" />
    <path d="M32 7v7" />
    <Wheels a={12} b={50} />
  </svg>
);
/** Pickup truck: cab plus open bed. */
export const TruckIcon = () => (
  <svg {...SVG}>
    <path d="M8 23H4v-7l9-2 5-6h12v8h28v7h-3M16 23h30M30 8v8" />
    <path d="M30 16h27" />
    <Wheels a={12} b={50} />
  </svg>
);
/** Large SUV / van: tall, boxy. */
export const VanIcon = () => (
  <svg {...SVG}>
    <path d="M8 23H4V8c0-1 1-2 2-2h37l11 9 4 2v6h-3M16 23h30" />
    <path d="M10 10h8v5h-8zM22 10h8v5h-8zM34 10h6l6 5H34z" />
    <Wheels a={12} b={50} />
  </svg>
);
/** Other / not sure: a dashed car outline with a question mark. */
export const OtherIcon = () => (
  <svg {...SVG}>
    <path d="M8 23H5v-5l9-3 7-6h20l7 6 8 2v6h-3M16 23h28" strokeDasharray="3 3" />
    <path d="M29 12c0-1.700 1.300-2.700 3-2.700s3 1.100 3 2.500c0 2.300-3 2.100-3 4.500M32 19.500v.1" />
    <Wheels a={12} b={50} />
  </svg>
);

export const VEHICLE_ICONS = {
  car: CarIcon,
  suv: SuvIcon,
  truck: TruckIcon,
  "large-suv": VanIcon,
  other: OtherIcon,
} as const;
