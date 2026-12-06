import { ExternalLink } from "lucide-react";
import { btn } from "@/components/site/btn";
import { detailsToVerify, toPartnershipSeed } from "../fill";
import type { OnConvert, Prospect, SourcedFact } from "../types";
import { telHref } from "./clipboard";

function Facts({ title, items }: { title: string; items: SourcedFact[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="font-semibold text-ink">{title}</h3>
      <ul className="mt-1 space-y-1.5 text-sm text-slate">
        {items.map((f) => (
          <li key={f.fact} className="flex flex-col">
            <span>{f.fact}</span>
            {f.sourceUrl && (
              <a
                href={f.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1 break-all text-xs font-semibold text-teal-deep underline underline-offset-2"
              >
                Source <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProspectCard({
  p,
  selected,
  onSelect,
  onConvert,
}: {
  p: Prospect;
  selected: boolean;
  onSelect: () => void;
  onConvert?: OnConvert | undefined;
}) {
  return (
    <li
      className={`space-y-4 rounded-lg border bg-white p-4 ${selected ? "border-ink" : "border-line-light"}`}
      data-testid="prospect"
    >
      <div className="space-y-1">
        <span className="inline-flex rounded-full border border-dashed border-pink-deep/60 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-pink-deep">
          Potential opportunity — not a customer or partner
        </span>
        <h2 className="font-display text-[1.45rem] font-bold leading-tight text-ink">
          {p.organization}
        </h2>
        <p className="text-sm text-slate">
          {p.propertyType} · {p.city}
          {p.county ? `, ${p.county} County` : ""}
        </p>
        {p.address && <p className="text-sm text-slate">{p.address}</p>}
      </div>

      <dl className="grid gap-1 text-sm text-slate">
        {p.managementCompany && (
          <div>
            <dt className="inline font-semibold text-ink">Management: </dt>
            <dd className="inline">{p.managementCompany}</dd>
          </div>
        )}
        <div>
          <dt className="inline font-semibold text-ink">Likely contact: </dt>
          <dd className="inline">{p.publicContactName ?? p.suggestedDecisionMakerRole}</dd>
        </div>
        <div>
          <dt className="inline font-semibold text-ink">Public phone: </dt>
          <dd className="inline">
            {p.publicPhone ? (
              <a href={telHref(p.publicPhone)} className="underline underline-offset-2">
                {p.publicPhone}
              </a>
            ) : (
              "Not confirmed"
            )}
          </dd>
        </div>
        {p.phoneNote && (
          <div className="rounded-md bg-secondary p-2 text-slate">
            <dt className="inline font-semibold text-ink">Phone note: </dt>
            <dd className="inline">{p.phoneNote}</dd>
          </div>
        )}
        {p.website && (
          <div>
            <dt className="inline font-semibold text-ink">Website: </dt>
            <dd className="inline break-all">
              <a
                href={p.website}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                {p.website}
              </a>
            </dd>
          </div>
        )}
        <div>
          <dt className="inline font-semibold text-ink">Suggested first approach: </dt>
          <dd className="inline">
            {p.firstApproach}
            {p.firstApproachNote ? ` — ${p.firstApproachNote}` : ""}
          </dd>
        </div>
      </dl>

      <p className="text-sm text-slate">
        <span className="font-semibold text-ink">Why it may fit: </span>
        {p.whyMobileDetailingMayFit}
      </p>

      <div className="rounded-md border border-line-light p-3">
        <Facts title="Verified facts (with sources)" items={p.verifiedFacts} />
        {!p.verifiedFacts.length && (
          <p className="text-sm text-slate">No verified facts recorded yet.</p>
        )}
        <div className="mt-3">
          <Facts title="Possibly relevant (with sources)" items={p.amenitiesRelevant} />
        </div>
      </div>

      <div className="rounded-md border border-dashed border-pink-deep/50 p-3">
        <h3 className="font-semibold text-ink">Assumptions (not verified)</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate">
          {p.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="font-semibold text-ink">Details to verify before outreach</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate">
          {detailsToVerify(p).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </div>

      <p className="text-xs text-muted-ink">Checked {p.checkedOn}. Details can change.</p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className={btn({ variant: selected ? "ink" : "outlineLight", size: "sm" }) + " min-h-11"}
        >
          {selected ? "Selected for messages and prompt" : "Use for messages and prompt"}
        </button>
        {onConvert && (
          <button
            type="button"
            onClick={() => onConvert(toPartnershipSeed(p))}
            className={btn({ variant: "primary", size: "sm" }) + " min-h-11"}
          >
            Create partnership record
          </button>
        )}
      </div>
    </li>
  );
}

export function ProspectsTab({
  prospects,
  selectedId,
  onSelect,
  onConvert,
}: {
  prospects: Prospect[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onConvert?: OnConvert | undefined;
}) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate">
        Researched from public information. Treat each as a possible opportunity only. Nothing is
        sent to anyone from here.
      </p>
      <ul className="space-y-4">
        {prospects.map((p) => (
          <ProspectCard
            key={p.id}
            p={p}
            selected={p.id === selectedId}
            onSelect={() => onSelect(p.id)}
            onConvert={onConvert}
          />
        ))}
      </ul>
      {!prospects.length && <p className="text-slate">No prospects in this pack yet.</p>}
    </div>
  );
}
