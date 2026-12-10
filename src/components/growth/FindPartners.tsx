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

/** First sentence only: the card shows the next step, the detail has the rest. */
const firstSentence = (s: string): string => s.split(/(?<=[.!?])\s+/)[0] ?? s;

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
  const hasContactRoute = !!(v.sourceLink || v.phone || v.email || v.phoneNote);
  return (
    <li
      className="space-y-2 rounded-lg border border-line-light bg-white p-4"
      data-testid="prospect"
    >
      <span className="inline-flex rounded-full border border-dashed border-pink-deep/60 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-pink-deep">
        Researched · not contacted
      </span>
      <h3 className="font-display text-[1.45rem] font-bold leading-tight text-ink">{v.name}</h3>
      <p className="text-sm text-slate">
        {v.category} · {v.location}
      </p>
      <p className="line-clamp-3 text-[0.95rem] text-slate">
        <span className="font-semibold text-ink">Why it may be relevant: </span>
        {v.why}
      </p>
      {(v.phone || v.email || v.sourceLink) && (
        <p className="break-words text-[0.95rem] text-slate">
          <span className="font-semibold text-ink">Public contact: </span>
          {v.phone ||
            v.email ||
            (v.sourceLink ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
        </p>
      )}
      <p className="text-[0.95rem] text-slate">
        <span className="font-semibold text-ink">Next step: </span>
        {firstSentence(v.nextAction)}
      </p>
      {saved && (
        <p className="text-sm text-ink">
          Saved to My partnerships.{" "}
          <Link
            {...partnerLink(saved.id)}
            className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-2"
          >
            Open it
          </Link>
        </p>
      )}

      <details className="rounded-md border border-line-light" data-testid="prospect-details">
        <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink">
          Details, message and save
        </summary>
        <div className="space-y-4 px-3 pb-3">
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
              <dt className="inline font-semibold text-ink">Full next step: </dt>
              <dd className="inline">{v.nextAction}</dd>
            </div>
            {hasContactRoute && (
              <div className="space-y-1">
                <dt className="font-semibold text-ink">Verified public contact route</dt>
                <dd className="space-y-1">
                  {v.sourceLink && (
                    <span className="block break-all">
                      Website:{" "}
                      <a
                        href={v.sourceLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 font-semibold text-teal-deep underline underline-offset-2"
                      >
                        {v.sourceLink.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                        <ExternalLink className="size-3" aria-hidden="true" />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    </span>
                  )}
                  {v.phone && <span className="block">Public phone: {v.phone}</span>}
                  {v.email && <span className="block break-all">Public email: {v.email}</span>}
                  {!v.phone && v.phoneNote && (
                    <span className="block rounded-md bg-secondary p-2">
                      <span className="font-semibold text-ink">Phone not confirmed: </span>
                      Sources disagree, so no number is filled in for you. {v.phoneNote}
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>

          {v.message && (
            <div className="space-y-2">
              <h4 className="font-semibold text-ink">Outreach message: {v.message.title}</h4>
              {v.message.subject && (
                <p className="text-sm">
                  <span className="font-semibold text-ink">Subject: </span>
                  {v.message.subject}
                </p>
              )}
              <pre
                tabIndex={0}
                aria-label={`Outreach message: ${v.message.title}`}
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
          )}

          <div className="space-y-1">
            <h4 className="font-semibold text-ink">Things to confirm first</h4>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate">
              {v.toConfirm.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>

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
                          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline"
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

          {!saved && (
            <button
              type="button"
              disabled={saving}
              onClick={() => onSave(p)}
              className={btn({ variant: "primary", size: "sm" })}
            >
              Save to My partnerships
            </button>
          )}
        </div>
      </details>
    </li>
  );
}

function AddPartner({ onSaved }: { onSaved: (p: SavedPartner) => void }) {
  const { add, saving } = useAddRecord();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [last, setLast] = useState<SavedPartner | null>(null);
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
      setOpen(false);
      const saved = { id: rec.id, org: name.trim() };
      setLast(saved);
      onSaved(saved);
    } catch {
      setError(
        "That was not saved. Check your connection and try again; nothing was created twice.",
      );
    }
  }
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="add-partner-form"
        onClick={() => setOpen((o) => !o)}
        className={btn({ variant: "outlineLight", size: "sm" })}
        data-testid="add-partner-toggle"
      >
        Add partner
      </button>
      {open && (
        <form
          id="add-partner-form"
          onSubmit={(e) => void submit(e)}
          className="space-y-3 rounded-lg border border-line-light bg-white p-4"
          noValidate
          aria-labelledby="add-partner-h"
        >
          <h2 id="add-partner-h" className="font-display text-[1.3rem] font-bold text-ink">
            Add a potential partner
          </h2>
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
          <button
            type="submit"
            disabled={saving}
            className={btn({ variant: "primary", size: "sm" })}
          >
            Add to My partnerships
          </button>
        </form>
      )}
      <div role="status" aria-live="polite">
        {last && (
          <p className="text-sm text-ink">
            Added {last.org} to My partnerships.{" "}
            <Link
              {...partnerLink(last.id)}
              className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-2"
            >
              Open {last.org}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

/** Seven kinds of place to look. Pick one to see its searches and what to look for. */
function Categories({ area }: { area: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const cat = PARTNER_CATEGORIES.find((c) => c.id === open);
  const chamber = chamberDirectoryLink(area);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate">
        Pick a kind of place. Searches open in a new tab, around {area}. Check an
        organization&rsquo;s own website before you reach out.
      </p>
      <div role="group" aria-label="Kinds of places to look" className="flex flex-wrap gap-2">
        {PARTNER_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={open === c.id}
            aria-controls="category-panel"
            onClick={() => setOpen(open === c.id ? null : c.id)}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${open === c.id ? "border-ink bg-ink text-white" : "border-ink/30 bg-white text-ink hover:border-ink"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div id="category-panel" aria-live="polite">
        {cat && (
          <div className="space-y-2 rounded-lg border border-line-light bg-white p-4">
            <h3 className="font-semibold text-ink">{cat.label}</h3>
            <p className="text-sm text-slate">{cat.hint}</p>
            <p className="flex flex-wrap gap-x-4">
              {searchLinks(cat, area).map((l) => (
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
          </div>
        )}
      </div>
      <a
        href={chamber.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-deep underline underline-offset-2"
      >
        {chamber.label}
        <ExternalLink className="size-3" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </div>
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
    <div className="space-y-8">
      {failed && (
        <p role="alert" className="rounded-lg border-2 border-destructive bg-white p-3 text-ink">
          {failed}
        </p>
      )}

      {pack.prospects.length > 0 && (
        <section aria-labelledby="researched-h" className="space-y-3">
          <h2 id="researched-h" className="font-display text-[1.3rem] font-bold text-ink">
            Researched near you
          </h2>
          <Notice>
            {pack.isSample
              ? "Sample entries with fictional organizations. "
              : "Found from public information. "}
            Nobody on this list has been contacted, and none is known to be interested.
          </Notice>
          <ul className="space-y-3">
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
        </section>
      )}

      <AddPartner onSaved={(p) => setAdded((a) => [...a, p])} />

      <section aria-labelledby="look-h" className="space-y-3">
        <h2 id="look-h" className="font-display text-[1.3rem] font-bold text-ink">
          Who to look for
        </h2>
        <Categories area={area} />
      </section>
    </div>
  );
}
