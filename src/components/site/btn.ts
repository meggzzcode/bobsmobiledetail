import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const base = cva(
  "group inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-5 text-[0.95rem] font-semibold whitespace-nowrap transition-[background-color,color,border-color,transform] duration-200 active:translate-y-px disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        teal: "bg-teal text-ink hover:bg-[color-mix(in_oklab,var(--teal)_85%,white)]",
        ink: "bg-ink text-white hover:bg-surface",
        outlineDark: "border border-white/35 text-white hover:border-teal hover:text-teal",
        outlineLight: "border border-ink/25 text-ink hover:border-ink hover:bg-ink/5",
        link: "min-h-0 px-0 text-ink underline-offset-4 hover:underline",
      },
      size: { md: "", lg: "min-h-14 px-7 text-base", sm: "min-h-11 px-4 text-sm" },
    },
    defaultVariants: { variant: "teal", size: "md" },
  },
);
export type BtnProps = VariantProps<typeof base>;

export const btn = (o?: Parameters<typeof base>[0]) => cn(base(o));
