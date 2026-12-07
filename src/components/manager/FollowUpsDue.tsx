import { Link } from "@tanstack/react-router";
import { useFollowUps } from "@/features/manager/source";
import { followUpBucket, type FollowUpBucket } from "@/shared/outbound";
import { todayInGeorgia } from "@/shared/inquiry";
import {
  FollowUpTag,
  InquiryLink,
  KindTag,
  LoadGate,
  OriginChip,
  Panel,
  inquiryTitle,
} from "@/components/manager/ui";

const GROUPS: { id: FollowUpBucket; title: string }[] = [
  { id: "overdue", title: "Overdue" },
  { id: "today", title: "Today" },
  { id: "upcoming", title: "Coming up" },
];
const SHOW = 8;

/** Follow-ups that are due now: overdue or today (the ones that need a call or text). */
export function useDueFollowUps() {
  const list = useFollowUps();
  const today = todayInGeorgia();
  const due = list.inquiries.filter(
    (i) => followUpBucket(i.followUpDate ?? "", today) !== "upcoming",
  );
  return { list, due };
}

/**
 * Manager Home: who to follow up with. Reminders only: nothing is sent and nothing is automated.
 * Finished (completed / closed) records never appear.
 */
export function FollowUpsDue({ dueOnly = false }: { dueOnly?: boolean } = {}) {
  const list = useFollowUps();
  const today = todayInGeorgia();
  const items = list.inquiries
    .map((i) => ({ i, b: followUpBucket(i.followUpDate ?? "", today) }))
    .filter((x) => !dueOnly || x.b !== "upcoming");
  // On Home the section only exists while something is due.
  if (dueOnly && list.state === "ready" && items.length === 0) return null;
  const shown = items.slice(0, SHOW);
  return (
    <Panel
      title="Follow-ups due"
      action={
        items.length > 0 ? (
          <Link
            to="/manager/inquiries"
            search={{ filter: dueOnly ? "due" : "dated" }}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
          >
            See all ({items.length})
          </Link>
        ) : undefined
      }
    >
      <LoadGate list={list}>
        <div data-testid="followups-due">
          {items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line-light bg-white p-5 text-center text-slate">
              Nothing to follow up on. Pick a follow-up date on any inquiry or partnership and it
              shows here.
            </p>
          ) : (
            <div className="space-y-4">
              {GROUPS.map((g) => {
                const rows = shown.filter((x) => x.b === g.id);
                if (!rows.length) return null;
                const total = items.filter((x) => x.b === g.id).length;
                return (
                  <section key={g.id} aria-label={g.title} data-bucket={g.id}>
                    <h3 className="mb-1.5 text-sm font-semibold tracking-wide text-slate uppercase">
                      {g.title} <span className="text-muted-ink">({total})</span>
                    </h3>
                    <ul className="space-y-2">
                      {rows.map(({ i }) => (
                        <li key={i.id}>
                          <InquiryLink
                            id={i.id}
                            className={`block rounded-lg border border-l-4 border-line-light bg-white py-2.5 pr-3 pl-3.5 hover:border-ink/40 ${i.kind === "quote" ? "border-l-teal" : "border-l-pink"}`}
                          >
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <KindTag kind={i.kind} />
                              <OriginChip i={i} />
                            </span>
                            <span className="mt-1 block truncate font-display text-[1.25rem] leading-tight font-bold text-ink">
                              {inquiryTitle(i)}
                            </span>
                            <span className="block">
                              <FollowUpTag i={i} />
                            </span>
                          </InquiryLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </LoadGate>
    </Panel>
  );
}
