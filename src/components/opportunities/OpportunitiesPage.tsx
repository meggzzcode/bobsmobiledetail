import { Link, useNavigate } from "@tanstack/react-router";
import { Settings2 } from "lucide-react";
import { useRef, useState } from "react";
import { LoadGate } from "@/components/manager/ui";
import { useAppointmentFlow } from "@/components/manager/schedule/flow";
import { btn } from "@/components/site/btn";
import { growthLink } from "@/features/manager/links";
import { FILTER_LABELS } from "@/features/opportunities/format";
import { useOpportunities, useOpportunityActions } from "@/features/opportunities/hooks";
import { opportunitiesLink, type OpportunitySearch } from "@/features/opportunities/links";
import {
  OPPORTUNITY_FILTERS,
  type OpportunityCard,
  type OpportunityFilter,
} from "@/features/opportunities/types";
import { ActionSheet, type ActionDone, type ActionKind } from "./ActionSheet";
import { returnFocus, returnTargets } from "./focus";
import { OpportunityDetail } from "./OpportunityDetail";
import { OpportunityRow } from "./OpportunityRow";
import { SettingsPanel } from "./SettingsPanel";

const BACK =
  "inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4";
const LINK =
  "inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4";

function Empty() {
  return (
    <div
      data-testid="opportunities-empty"
      className="space-y-3 rounded-lg border border-dashed border-ink/30 bg-white p-5"
    >
      <p className="font-display text-[1.4rem] font-bold leading-tight text-ink">
        No customer opportunities right now.
      </p>
      <p className="text-slate">
        As you complete jobs and send quotes, relevant opportunities will appear here.
      </p>
      <div className="flex flex-wrap gap-x-5">
        <Link to="/manager/inquiries/new" className={LINK}>
          Add customer
        </Link>
        <Link to="/manager/inquiries" className={LINK}>
          View inquiries
        </Link>
        <Link {...growthLink("find")} className={LINK}>
          Find new partners
        </Link>
      </div>
    </div>
  );
}

function Chips({
  active,
  counts,
}: {
  active: OpportunityFilter;
  counts: Record<OpportunityFilter, number>;
}) {
  // Only meaningful counts: a chip with nothing in it is not offered (All and the open one stay).
  const shown = OPPORTUNITY_FILTERS.filter((f) => f === "all" || f === active || counts[f] > 0);
  return (
    <nav aria-label="Filter opportunities">
      <ul className="flex flex-wrap gap-2">
        {shown.map((f) => {
          const on = f === active;
          return (
            <li key={f}>
              <Link
                {...opportunitiesLink(f === "all" ? {} : { filter: f })}
                aria-current={on ? "page" : undefined}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-sm font-semibold ${on ? "border-ink bg-ink text-white" : "border-line-light bg-white text-ink"}`}
              >
                {FILTER_LABELS[f]}
                {counts[f] > 0 && <span data-testid={`chip-count-${f}`}>{counts[f]}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Customer opportunities: customers and businesses that already know you, one reason each, nothing sent.
 * One static page; the open customer travels as ?id= (an opaque record code) and the chip as ?filter=.
 */
export function OpportunitiesPage({ search = {} }: { search?: OpportunitySearch }) {
  const filter = search.filter ?? "all";
  const view = useOpportunities(filter);
  const navigate = useNavigate();
  const flow = useAppointmentFlow();
  const actions = useOpportunityActions();
  const [action, setAction] = useState<{
    card: OpportunityCard;
    kind: ActionKind;
    from: "row" | "detail";
  } | null>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [done, setDone] = useState<ActionDone | null>(null);
  const [undoErr, setUndoErr] = useState(false);

  const selected = search.id ? view.cards.find((c) => c.cardId === search.id) : undefined;
  const openDetail = (extra: OpportunitySearch) =>
    void navigate({ ...opportunitiesLink(extra), replace: true });
  const closeDetail = () => openDetail({ ...(search.filter ? { filter: search.filter } : {}) });
  /** The detail was dismissed (Escape, the close button): focus goes back to its "View customer" link. */
  const dismissDetail = () => {
    const id = search.id;
    closeDetail();
    returnFocus(id ? returnTargets.view(id) : null, () => headingRef.current);
  };
  const settingsOpen = search.panel === "settings";

  const arrange = (c: OpportunityCard, phone: string, from: "row" | "detail") => {
    // Opens the existing appointment form prefilled with who and what car. It creates nothing and
    // carries no price from any earlier job or quote.
    // When the sheet closes, focus returns to the control the owner used: the card's "More actions" button, or
    // (from the detail) the card's "View customer" link. If the appointment was saved the card has usually left
    // the list, so the page heading is the fallback.
    flow.openAdd(
      {
        inquiryId: c.inquiryId,
        customerName: c.name,
        ...(phone ? { phone } : {}),
        ...(c.vehicle ? { vehicle: c.vehicle } : {}),
      },
      {
        returnTo: from === "row" ? returnTargets.menu(c.cardId) : returnTargets.view(c.cardId),
        fallback: () => headingRef.current,
      },
    );
  };

  return (
    <div className="space-y-5 lg:max-w-3xl">
      <div className="space-y-1">
        <Link {...growthLink()} className={BACK}>
          ← Grow My Business
        </Link>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-[2.4rem] font-bold leading-none text-ink outline-none"
        >
          Customer opportunities
        </h1>
        <p className="pt-1 text-slate">
          Find your next job through customers and businesses that already know you.
        </p>
      </div>

      {done && (
        <div
          role="status"
          data-testid="opportunity-outcome"
          ref={outcomeRef}
          tabIndex={-1}
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-teal-deep bg-white p-3"
        >
          <p className="font-semibold text-ink">{done.text}</p>
          <div className="flex gap-2">
            {done.undoRestrictionFor && (
              <button
                type="button"
                className={btn({ variant: "outlineLight", size: "sm" })}
                onClick={() => {
                  setUndoErr(false);
                  actions
                    .setRestricted(done.undoRestrictionFor!, false)
                    .then(() => setDone({ text: "Suggestions are on again for this customer." }))
                    .catch(() => setUndoErr(true));
                }}
              >
                Allow suggestions again
              </button>
            )}
            <button
              type="button"
              className={btn({ variant: "outlineLight", size: "sm" })}
              onClick={() => setDone(null)}
            >
              Close
            </button>
          </div>
          {undoErr && (
            <p role="alert" className="w-full text-sm font-semibold text-destructive">
              That did not save. Please try again.
            </p>
          )}
        </div>
      )}

      <LoadGate list={view}>
        {view.counts.all === 0 && filter === "all" ? (
          <Empty />
        ) : (
          <div className="space-y-4">
            <Chips active={filter} counts={view.counts} />
            {view.cards.length === 0 ? (
              <p className="rounded-lg border border-dashed border-ink/30 bg-white p-4 text-slate">
                Nothing in this group right now.
              </p>
            ) : (
              <ul className="space-y-3" data-testid="opportunity-list">
                {view.cards.map((c) => (
                  <OpportunityRow
                    key={c.cardId}
                    card={c}
                    onAction={(card, kind) => setAction({ card, kind, from: "row" })}
                    onArrange={(c, phone) => arrange(c, phone, "row")}
                  />
                ))}
              </ul>
            )}
            {view.hasMore && (
              <button
                type="button"
                className={btn({ variant: "outlineLight", size: "sm" })}
                onClick={view.loadMore}
                disabled={view.loadingMore}
              >
                Show more
              </button>
            )}
          </div>
        )}
      </LoadGate>

      <section
        aria-labelledby="opp-settings-h"
        className="space-y-3 border-t border-line-light pt-4"
      >
        <h2 id="opp-settings-h" className="font-display text-[1.5rem] font-bold text-ink">
          Opportunity settings
        </h2>
        {settingsOpen ? (
          <>
            <SettingsPanel />
            <Link
              {...opportunitiesLink(search.filter ? { filter: search.filter } : {})}
              className={LINK}
            >
              Hide settings
            </Link>
          </>
        ) : (
          <Link
            {...opportunitiesLink({
              ...(search.filter ? { filter: search.filter } : {}),
              panel: "settings",
            })}
            className={btn({ variant: "outlineLight", size: "sm" })}
          >
            <Settings2 className="size-4" aria-hidden="true" />
            Change when opportunities appear
          </Link>
        )}
      </section>

      {selected && (
        <OpportunityDetail
          card={selected}
          onClose={dismissDetail}
          onAction={(card, kind) => setAction({ card, kind, from: "detail" })}
          onArrange={(c, phone) => {
            closeDetail();
            arrange(c, phone, "detail");
          }}
        />
      )}
      {action && (
        <ActionSheet
          card={action.card}
          kind={action.kind}
          onClose={() => {
            // Cancelled from the list: back to the card's "More actions" button. From the detail, the detail's own
            // button still exists and gets focus back from the dialog.
            if (action.from === "row") returnFocus(returnTargets.menu(action.card.cardId));
            setAction(null);
          }}
          onDone={(d) => {
            setAction(null);
            setDone(d);
            if (search.id) closeDetail();
            // The card has usually left the list: the confirmation message takes focus.
            returnFocus(null, () => outcomeRef.current);
          }}
        />
      )}
      {flow.node}
    </div>
  );
}
