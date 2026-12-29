import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const base = cva(
  "group inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-[0.95rem] font-semibold whitespace-nowrap transition-[background-color,color,border-color,box-shadow,transform] duration-(--motion-fast) ease-(--ease-out) touch-manipulation active:translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        /* primary action on light backgrounds: deep teal, white text */
        primary:
          "bg-teal-deep text-white [&:not(:focus-visible)]:shadow-[var(--shadow-btn)] hover:bg-[color-mix(in_oklab,var(--teal-deep)_82%,black)]",
        /* primary action on dark backgrounds: bright teal, charcoal text */
        teal: "bg-teal text-ink [&:not(:focus-visible)]:shadow-[var(--shadow-btn)] hover:bg-[color-mix(in_oklab,var(--teal)_85%,white)]",
        ink: "bg-ink text-white [&:not(:focus-visible)]:shadow-[var(--shadow-btn)] hover:bg-surface",
        /* on deep-teal or charcoal bands: ivory fill */
        light:
          "bg-paper text-ink [&:not(:focus-visible)]:shadow-[var(--shadow-btn)] hover:bg-white",
        outlineDark: "border border-white/35 text-white hover:border-teal hover:text-teal",
        outlineLight: "border border-ink/30 bg-white/60 text-ink hover:border-ink hover:bg-white",
        link: "min-h-0 px-0 text-ink underline-offset-4 hover:underline",
      },
      size: { md: "", lg: "min-h-14 px-7 text-base", sm: "min-h-11 px-4 text-sm" },
    },
    defaultVariants: { variant: "teal", size: "md" },
  },
);
export type BtnProps = VariantProps<typeof base>;

export const btn = (o?: Parameters<typeof base>[0]) => cn(base(o));
