import { Link } from "@tanstack/react-router";
import { MoreHorizontal } from "lucide-react";
import { btn } from "@/components/site/btn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCustomerContact } from "@/features/opportunities/hooks";
import { lastServiceLine, quoteLine, secondaryLine } from "@/features/opportunities/format";
import { opportunitiesLink } from "@/features/opportunities/links";
import type { OpportunityCard } from "@/features/opportunities/types";
import type { ActionKind } from "./ActionSheet";
import { ContactButtons } from "./ContactButtons";
import { CategoryTag } from "./CategoryTag";

const ITEM = "min-h-11 cursor-pointer px-3 text-sm font-semibold text-ink";

export function OpportunityRow({
  card,
  onAction,
  onArrange,
}: {
  card: OpportunityCard;
  onAction: (c: OpportunityCard, k: ActionKind) => void;
  onArrange: (c: OpportunityCard, phone: string) => void;
}) {
  const contact = useCustomerContact(card.inquiryId);
  const line =
    card.primary.category === "quote"
      ? quoteLine(card)
      : lastServiceLine(card).replace(/^Last service: /, "Last job: ");
  const more = secondaryLine(card);
  return (
    <li
      data-testid="opportunity-card"
      className="space-y-3 rounded-lg border border-line-light bg-white p-4"
    >
      <div className="space-y-1">
        <h2 className="font-display text-[1.35rem] font-bold leading-tight text-ink">
          {card.name}
        </h2>
        {card.vehicle && <p className="text-sm text-slate">{card.vehicle}</p>}
      </div>
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
          <CategoryTag category={card.primary.category} />
          <span>{card.primary.label}</span>
        </p>
        {line && <p className="text-sm text-slate">{line}</p>}
        {more && <p className="text-sm text-slate">Also: {more}</p>}
        {card.possibleRelated > 0 && (
          <p className="text-sm text-slate">
            {card.possibleRelated} other{" "}
            {card.possibleRelated === 1 ? "record may be" : "records may be"} the same person.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ContactButtons
          inquiryId={card.inquiryId}
          name={card.name}
          methods={card.methods}
          first
          variant="primary"
        />
        <Link
          {...opportunitiesLink({ id: card.cardId })}
          data-return={`view-${card.cardId}`}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          View customer
          <span className="sr-only">: {card.name}</span>
        </Link>
        {/* Modal (default): a non-modal menu was closed by list refreshes after a snooze (e2e opportunities). axe aria-hidden-focus while the menu is open is a known menu-library artefact, documented in the report. */}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`More actions for ${card.name}`}
            data-return={`menu-${card.cardId}`}
            className="ml-auto grid size-11 place-items-center rounded-md border border-ink/30 text-ink hover:border-ink"
          >
            <MoreHorizontal className="size-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {card.primary.category !== "partner" && (
              <DropdownMenuItem className={ITEM} onSelect={() => onArrange(card, contact.phone)}>
                Arrange appointment
              </DropdownMenuItem>
            )}
            <DropdownMenuItem className={ITEM} onSelect={() => onAction(card, "snooze")}>
              Remind me later
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onSelect={() => onAction(card, "reached")}>
              Mark as reached out
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onSelect={() => onAction(card, "dismiss")}>
              Dismiss
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
