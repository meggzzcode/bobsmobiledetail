import { CATEGORY_META } from "./meta";
import type { OpportunityCategory } from "@/features/opportunities/types";

export function CategoryTag({ category }: { category: OpportunityCategory }) {
  const { label, Icon } = CATEGORY_META[category];
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-ink/30 bg-white px-2 py-0.5 text-xs font-semibold text-ink">
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
