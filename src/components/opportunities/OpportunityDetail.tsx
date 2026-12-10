import { Link } from "@tanstack/react-router";
import { InquiryLink } from "@/components/manager/ui";
import { Sheet } from "@/components/manager/schedule/Sheet";
import { btn } from "@/components/site/btn";
import { growthLink, partnerLink } from "@/features/manager/links";
import { useCustomerContact } from "@/features/opportunities/hooks";
import { lastServiceLine, quoteLine } from "@/features/opportunities/format";
import type { OpportunityCard } from "@/features/opportunities/types";
import type { ActionKind } from "./ActionSheet";
import { ContactButtons } from "./ContactButtons";
import { CategoryTag } from "./CategoryTag";

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="font-display text-[1.25rem] font-bold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Reasons whose label is already contained in a longer reason are not repeated. */
export function distinctReasons<T extends { label: string }>(reasons: T[]): T[] {
  return reasons.filter(
    (r, n) =>
      !reasons.some(
        (o, m) =>
          m !== n &&
          o.label.length > r.label.length &&
          o.label.toLowerCase().includes(r.label.toLowerCase()),
      ),
  );
}

/** One customer, one clear reason, nothing sent. Every action here is explicit. */
export function OpportunityDetail({
  card,
  onClose,
  onAction,
  onArrange,
}: {
  card: OpportunityCard;
  onClose: () => void;
  onAction: (c: OpportunityCard, k: ActionKind) => void;
  onArrange: (c: OpportunityCard, phone: string) => void;
}) {
  const contact = useCustomerContact(card.inquiryId);
  const reasons = [card.primary, ...card.secondary];
  // One line per reason, and never the same words twice: "Last service 94 days ago" alone is dropped when the
  // main reason already says it ("Last service 94 days ago; asked about regular care").
  const shownReasons = distinctReasons(reasons);
  const isPartner = card.primary.category === "partner";
  // The reason above already says how long ago; here only the job itself (what, when, amount recorded).
  const work = [
    lastServiceLine(card).replace(/^Last service: /, "Last job: "),
    quoteLine(card),
  ].filter(Boolean);
  const hasReview = card.reviewLinkConfigured && reasons.some((r) => r.category === "review");
  const hasReferral = reasons.some((r) => r.category === "referral");
  return (
    <Sheet open onClose={onClose} title={card.name} description={card.vehicle || undefined}>
      <div className="space-y-6" data-testid="opportunity-detail">
        <Block id="opp-customer" title="Customer">
          <p className="text-slate">
            {card.name}
            {card.vehicle ? ` · ${card.vehicle}` : ""}
          </p>
          {card.possibleRelated > 0 && (
            <p className="text-sm text-slate">
              {card.possibleRelated} other{" "}
              {card.possibleRelated === 1 ? "record may be" : "records may be"} the same person.
              They are never combined for you.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <ContactButtons
              inquiryId={card.inquiryId}
              name={card.name}
              methods={card.methods}
              variant="primary"
            />
          </div>
          <p className="text-sm text-muted-ink">
            Contact customer opens your own Phone, Messages or Mail app. It does not record
            anything.
          </p>
        </Block>

        <Block id="opp-why" title="Why this is an opportunity">
          <ul className="space-y-2">
            {shownReasons.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center gap-2">
                <CategoryTag category={r.category} />
                <span className="font-semibold text-ink">{r.label}</span>
              </li>
            ))}
          </ul>
        </Block>

        <Block id="opp-previous" title="Previous work">
          {work.length ? (
            work.map((w) => (
              <p key={w} className="text-slate">
                {w}
              </p>
            ))
          ) : (
            <p className="text-slate">No completed work is recorded for this customer.</p>
          )}
        </Block>

        <Block id="opp-topics" title="Things to discuss">
          <ul className="list-disc space-y-1 pl-5 text-slate">
            {reasons.map((r) => (
              <li key={r.key}>{r.topic}</li>
            ))}
          </ul>
        </Block>

        <Block id="opp-notes" title="Relevant notes">
          {contact.note.trim() ? (
            <p className="whitespace-pre-wrap rounded-md border border-line-light bg-white p-3 text-slate">
              {contact.note}
            </p>
          ) : (
            <p className="text-slate">
              {contact.loaded ? "Nothing written on the customer record." : "Loading notes…"}
            </p>
          )}
          {contact.note.trim() && (
            <p className="text-xs text-muted-ink">Your private note from the customer record.</p>
          )}
        </Block>

        <Block id="opp-actions" title="What would you like to do?">
          <div className="grid gap-2 sm:grid-cols-2">
            {isPartner ? (
              <Link
                {...partnerLink(card.partnerInquiryId ?? card.inquiryId)}
                className={btn({ variant: "outlineLight", size: "sm" })}
              >
                View existing record
              </Link>
            ) : (
              <InquiryLink
                id={card.inquiryId}
                className={btn({ variant: "outlineLight", size: "sm" })}
              >
                View existing record
              </InquiryLink>
            )}
            {!isPartner && (
              <button
                type="button"
                className={btn({ variant: "outlineLight", size: "sm" })}
                onClick={() => onArrange(card, contact.phone)}
              >
                Arrange appointment
              </button>
            )}
            {hasReview && (
              <Link
                {...growthLink("promote", { intent: "review" })}
                className={btn({ variant: "outlineLight", size: "sm" })}
              >
                Ask for a review
              </Link>
            )}
            {hasReferral && (
              <Link
                {...growthLink("promote", { intent: "referral" })}
                className={btn({ variant: "outlineLight", size: "sm" })}
              >
                Share a referral message
              </Link>
            )}
            <button
              type="button"
              className={btn({ variant: "primary", size: "sm" })}
              onClick={() => onAction(card, "reached")}
            >
              Mark as reached out
            </button>
            <button
              type="button"
              className={btn({ variant: "outlineLight", size: "sm" })}
              onClick={() => onAction(card, "snooze")}
            >
              Remind me later
            </button>
            <button
              type="button"
              className={btn({ variant: "outlineLight", size: "sm" })}
              onClick={() => onAction(card, "dismiss")}
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-muted-ink">These apply to the first reason listed above.</p>
        </Block>

        <details className="rounded-md border border-line-light bg-white">
          <summary className="min-h-12 cursor-pointer px-3 py-3 font-semibold text-ink">
            More options
          </summary>
          <div className="space-y-2 px-3 pb-3">
            <p className="text-sm text-slate">
              Keep this customer out of Customer opportunities. Their record, schedule and history
              are not changed.
            </p>
            <button
              type="button"
              className={btn({ variant: "outlineLight", size: "sm" })}
              onClick={() => onAction(card, "restrict")}
            >
              Do not suggest promotional contact
            </button>
          </div>
        </details>
      </div>
    </Sheet>
  );
}
