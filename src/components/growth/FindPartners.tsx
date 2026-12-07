import { Link } from "@tanstack/react-router";
import { partnerLink } from "@/features/manager/links";
import { ExternalLink } from "lucide-react";
import { useRef, useState } from "react";
import { btn } from "@/components/site/btn";
import { seedToManualInput } from "@/features/manager/convert";
import { useAddRecord } from "@/features/manager/source";
import { toPartnershipSeed } from "@/features/toolkit/fill";
import {
  PARTNER_CATEGORIES,
  chamberDirectoryLink,
  newPartnerInput,
  normalizeOrg,
  prospectView,
  searchArea,
  searchLinks,
  type ProspectView,
} from "@/features/toolkit/prospects";
import type { Prospect, ToolkitPack } from "@/features/toolkit/types";
import { ActionRow, Field, Notice, field } from "./kit";

export interface SavedPartner {
  id: string;
  org: string;
}

function ProspectCard({
  p,
  v,
  saved,
  saving,
  onSave,
}: {
  p: Prospect;
  v: ProspectView;
  saved: SavedPartner | undefined;
  saving: boolean;
  onSave: (p: Prospect) => void;
}) {
  return (
    <li
      className="space-y-3 rounded-lg border border-line-light bg-white p-4"
      data-testid="prospect"
    >
      <div className="space-y-1">
        <span className="inline-flex rounded-full border border-dashed border-pink-deep/60 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-pink-deep">
          Researched · not contacted
        </span>
        <h3 className="font-display text-[1.45rem] font-bold leading-tight text-ink">{v.name}</h3>
        <p className="text-sm text-slate">
          {v.category} · {v.location}
        </p>
      </div>
      <dl className="space-y-1.5 text-[0.95rem] text-slate">
        <div>
          <dt className="inline font-semibold text-ink">Who to ask for: </dt>
          <dd className="inline">{v.decisionMaker}</dd>
        </div>
        <div>
          <dt className="inline font-semibold text-ink">Why it may be relevant: </dt>
          <dd className="inline">{v.why}</dd>
        </div>
        <div>
          <dt className="inline font-semibold text-ink">Next step: </dt>
          <dd className="inline">{v.nextAction}</dd>
        </div>
        {v.sourceLink && (
          <div>
            <dt className="inline font-semibold text-ink">Source: </dt>
            <dd className="inline break-all">
              <a
                href={v.sourceLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1 font-semibold text-teal-deep underline underline-offset-2"
              >
                {v.sourceLink.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                <ExternalLink className="size-3" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </dd>
          </div>
        )}
        {!v.phone && v.phoneNote && (
          <div className="rounded-md bg-secondary p-2">
            <dt className="inline font-semibold text-ink">Phone not confirmed: </dt>
            <dd className="inline">
              Sources disagree, so no number is filled in for you. {v.phoneNote}
            </dd>
          </div>
        )}
      </dl>

      {v.message && (
        <details className="rounded-md border border-line-light">
          <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink">
            Outreach message: {v.message.title}
          </summary>
          <div className="space-y-3 px-3 pb-3">
            {v.message.subject && (
              <p className="text-sm">
                <span className="font-semibold text-ink">Subject: </span>
                {v.message.subject}
              </p>
            )}
            <pre
              tabIndex={0}
              className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink"
            >
              {v.message.body}
            </pre>
            <ActionRow
              text={v.message.body}
              subject={v.message.channel === "email" ? v.message.subject : ""}
              phone={v.phone}
              email={v.message.channel === "email" ? (v.email ?? "") : null}
              title={v.message.title}
            />
          </div>
        </details>
      )}

      <details className="rounded-md border border-line-light">
        <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink">
          Things to confirm first
        </summary>
        <ul className="list-disc space-y-1 px-3 pb-3 pl-8 text-sm text-slate">
          {v.toConfirm.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </details>

      <details className="rounded-md border border-line-light">
        <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink">
          Research details and dates checked
        </summary>
        <div className="space-y-2 px-3 pb-3 text-sm text-slate">
          <p>Checked {v.checkedOn}. Details can change.</p>
          <ul className="list-disc space-y-1 pl-5">
            {[...p.verifiedFacts, ...p.amenitiesRelevant].map((f) => (
              <li key={f.fact}>
                {f.fact}
                {f.sourceUrl && (
                  <>
                    {" "}
                    <a
                      href={f.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-teal-deep underline"
                    >
                      Source<span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
          {p.assumptions.length > 0 && (
            <>
              <p className="font-semibold text-ink">Not verified</p>
              <ul className="list-disc space-y-1 pl-5">
                {p.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </details>

      {saved ? (
        <p className="text-sm text-ink">
          Saved to My partnerships.{" "}
          <Link
            {...partnerLink(saved.id)}
            className="font-semibold text-teal-deep underline underline-offset-2"
          >
            Open it
          </Link>
        </p>
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => onSave(p)}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Save to My partnerships
        </button>
      )}
    </li>
  );
}

function AddPartner({ onSaved }: { onSaved: (p: SavedPartner) => void }) {
  const { add, saving } = useAddRecord();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const id = useRef(crypto.randomUUID());
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const input = newPartnerInput(name, id.current);
    if (!input) {
      setError("Enter the name of the organization.");
      return;
    }
    setError("");
    try {
      const rec = await add(input);
      id.current = crypto.randomUUID();
      setName("");
      onSaved({ id: rec.id, org: name.trim() });
    } catch {
      setError(
        "That was not saved. Check your connection and try again; nothing was created twice.",
      );
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="space-y-3 rounded-lg border border-line-light bg-white p-4"
      noValidate
    >
      <h3 className="font-display text-[1.3rem] font-bold text-ink">Add a potential partner</h3>
      <p className="text-sm text-slate">Only the name is needed. Add everything else later.</p>
      <Field id="new-partner-name" label="Organization name" error={error}>
        <input
          id="new-partner-name"
          className={field}
          value={name}
          maxLength={120}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? "new-partner-name-err" : undefined}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <button type="submit" disabled={saving} className={btn({ variant: "primary", size: "sm" })}>
        Add to My partnerships
      </button>
    </form>
  );
}

export function FindPartners({
  pack,
  partnerships,
}: {
  pack: ToolkitPack;
  partnerships: SavedPartner[];
}) {
  const { add, saving } = useAddRecord();
  const ids = useRef(new Map<string, string>());
  const [added, setAdded] = useState<SavedPartner[]>([]);
  const [failed, setFailed] = useState("");
  const area = searchArea(pack.business.serviceArea);
  const all = [...partnerships, ...added];
  const savedFor = (p: Prospect) =>
    all.find((x) => normalizeOrg(x.org) === normalizeOrg(p.organization));

  async function save(p: Prospect) {
    if (saving) return;
    setFailed("");
    const input = (() => {
      if (!ids.current.has(p.id)) ids.current.set(p.id, crypto.randomUUID());
      return seedToManualInput(toPartnershipSeed(p), ids.current.get(p.id) as string);
    })();
    if (!input) {
      setFailed("That prospect doesn't have enough details to save.");
      return;
    }
    try {
      const rec = await add(input);
      ids.current.delete(p.id);
      setAdded((a) => [...a, { id: rec.id, org: p.organization }]);
    } catch {
      setFailed(
        "It was not saved. Check your connection and try again; nothing was created twice.",
      );
    }
  }

  return (
    <div className="space-y-6">
      {failed && (
        <p role="alert" className="rounded-lg border-2 border-destructive bg-white p-3 text-ink">
          {failed}
        </p>
      )}

      {pack.prospects.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-display text-[1.3rem] font-bold text-ink">Researched near you</h3>
          <Notice>
            {pack.isSample
              ? "Sample entries with fictional organizations. "
              : "Found from public information. "}
            Nobody on this list has been contacted, and none is known to be interested.
          </Notice>
          <ul className="space-y-4">
            {pack.prospects.map((p) => (
              <ProspectCard
                key={p.id}
                p={p}
                v={prospectView(p, pack)}
                saved={savedFor(p)}
                saving={saving}
                onSave={(x) => void save(x)}
              />
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="font-display text-[1.3rem] font-bold text-ink">Who to look for</h3>
        <p className="text-sm text-slate">
          Searches open in a new tab, around {area}. Check an organization&rsquo;s own website
          before you reach out.
        </p>
        <ul className="space-y-2">
          {PARTNER_CATEGORIES.map((c) => (
            <li key={c.id} className="rounded-lg border border-line-light bg-white p-3">
              <p className="font-semibold text-ink">{c.label}</p>
              <p className="text-sm text-slate">{c.hint}</p>
              <p className="mt-1 flex flex-wrap gap-x-4">
                {searchLinks(c, area).map((l) => (
                  <a
                    key={l.label}
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-deep underline underline-offset-2"
                  >
                    {l.label}
                    <ExternalLink className="size-3" aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ))}
              </p>
            </li>
          ))}
        </ul>
        <a
          href={chamberDirectoryLink(area).href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-deep underline underline-offset-2"
        >
          {chamberDirectoryLink(area).label}
          <ExternalLink className="size-3" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>

      <AddPartner onSaved={(p) => setAdded((a) => [...a, p])} />
    </div>
  );
}
