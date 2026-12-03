import { Mail, Phone } from "lucide-react";
import { useMemo, useState } from "react";
import { btn } from "@/components/site/btn";
import {
  businessValues,
  fillTemplate,
  listPlaceholders,
  prospectValues,
  type Values,
} from "../fill";
import {
  CATEGORY_LABELS,
  TEMPLATE_CATEGORIES,
  type MessageTemplate,
  type Prospect,
  type TemplateCategory,
  type ToolkitPack,
} from "../types";
import { CopyButton } from "./CopyButton";
import { mailtoHref, telHref } from "./clipboard";

const FIELDS: { key: string; label: string }[] = [
  { key: "managerName", label: "Manager's name" },
  { key: "propertyName", label: "Property or business name" },
  { key: "city", label: "City" },
  { key: "partnershipsUrl", label: "Partnerships page link" },
  { key: "customerName", label: "Customer's name" },
  { key: "serviceName", label: "Service" },
  { key: "appointmentDate", label: "Appointment date" },
  { key: "appointmentTime", label: "Appointment time" },
  { key: "location", label: "Appointment location" },
  { key: "reviewUrl", label: "Review link" },
];

function TemplateCard({
  t,
  values,
  prospect,
  useProspect,
}: {
  t: MessageTemplate;
  values: Values;
  prospect: Prospect | null;
  useProspect: boolean;
}) {
  const subject = t.subject ? fillTemplate(t.subject, values) : "";
  const body = fillTemplate(t.body, values);
  const left = listPlaceholders(`${subject}\n${body}`);
  const full = subject ? `Subject: ${subject}\n\n${body}` : body;
  const email = useProspect ? (prospect?.publicEmail ?? "") : "";
  const phone = useProspect ? (prospect?.publicPhone ?? "") : "";
  return (
    <li
      className="space-y-3 rounded-lg border border-line-light bg-white p-4"
      data-testid="template"
    >
      <div>
        <h3 className="font-display text-[1.35rem] font-bold leading-tight text-ink">{t.title}</h3>
        <p className="text-sm text-slate/80">For: {t.audience}</p>
        <p className="text-sm text-slate/80">When: {t.whenToUse}</p>
      </div>
      {subject && (
        <p className="text-sm">
          <span className="font-semibold text-ink">Subject: </span>
          {subject}
        </p>
      )}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink">
        {body}
      </pre>
      {left.length > 0 && (
        <p className="text-sm text-slate/80">
          Still to fill in:{" "}
          {left.map((k) => (
            <code key={k} className="mr-1 rounded bg-secondary px-1">{`{{${k}}}`}</code>
          ))}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={full} label="Copy message" />
        {subject && <CopyButton text={subject} label="Copy subject" variant="outlineLight" />}
        {t.channel === "email" && (
          <a
            href={mailtoHref(email, subject, body)}
            className={btn({ variant: "outlineLight", size: "sm" }) + " min-h-11"}
          >
            <Mail className="size-4" aria-hidden="true" />
            Open in my email app
          </a>
        )}
        {t.channel === "phone" && phone && (
          <a
            href={telHref(phone)}
            className={btn({ variant: "outlineLight", size: "sm" }) + " min-h-11"}
          >
            <Phone className="size-4" aria-hidden="true" />
            Call {phone}
          </a>
        )}
      </div>
    </li>
  );
}

export function MessagesTab({ pack, prospect }: { pack: ToolkitPack; prospect: Prospect | null }) {
  const [cat, setCat] = useState<TemplateCategory>("initial-email");
  const [useProspect, setUseProspect] = useState(true);
  const [custom, setCustom] = useState<Record<string, string>>({});
  const values = useMemo<Values>(() => {
    const base = {
      ...businessValues(pack),
      ...(useProspect && prospect ? prospectValues(prospect) : {}),
    };
    const out: Values = { ...base };
    for (const [k, v] of Object.entries(custom)) if (v.trim()) out[k] = v.trim();
    return out;
  }, [pack, prospect, useProspect, custom]);
  const list = pack.templates.filter((t) => t.category === cat);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate/80">
        Edit anything before you use it. Copy only puts text on your clipboard, and email and phone
        links open your own apps. Nothing here is sent automatically.
      </p>

      <div role="group" aria-label="Message type" className="flex flex-wrap gap-2">
        {TEMPLATE_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === cat}
            onClick={() => setCat(c)}
            className={
              btn({ variant: c === cat ? "ink" : "outlineLight", size: "sm" }) + " min-h-11"
            }
          >
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-line-light bg-white p-4">
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={useProspect}
            disabled={!prospect}
            onChange={(e) => setUseProspect(e.target.checked)}
            className="size-6 accent-[var(--teal-deep)]"
          />
          <span className="text-ink">
            Fill from prospect:{" "}
            <strong>
              {prospect ? prospect.organization : "none selected (pick one in Prospects)"}
            </strong>
          </span>
        </label>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">
            Fill-in details
          </summary>
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <label key={f.key} className="block text-sm">
                <span className="font-semibold text-ink">{f.label}</span>
                <input
                  type="text"
                  value={custom[f.key] ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, [f.key]: e.target.value }))}
                  className="mt-1 block min-h-11 w-full rounded-md border border-ink/25 bg-white px-3 text-base"
                />
              </label>
            ))}
          </div>
        </details>
      </div>

      <ul className="space-y-4">
        {list.map((t) => (
          <TemplateCard
            key={t.id}
            t={t}
            values={values}
            prospect={prospect}
            useProspect={useProspect}
          />
        ))}
      </ul>
    </div>
  );
}
