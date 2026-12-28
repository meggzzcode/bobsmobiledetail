import { Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { useAddRecord, useInquirySearch, usePartnerOptions } from "@/features/manager/source";
import { formatPhone } from "@/features/manager/home";
import { normalizePhone } from "@/shared/normalize";
import { InquiryLink, inquiryTitle } from "@/components/manager/ui";
import { todayInGeorgia } from "@/shared/inquiry";
import { LEAD_SOURCES, PARTNER_STAGES, manualSchema } from "@/shared/outbound";
import { btn } from "@/components/site/btn";
import { SHOW_GROWTH } from "@/config/manager";

type Kind = "quote" | "partnership";
interface Form {
  name: string;
  org: string;
  phone: string;
  email: string;
  vehicle: string;
  leadSource: string;
  leadSourceNote: string;
  followUpDate: string;
  note: string;
  stage: string;
  partnerId: string;
}
const EMPTY: Form = {
  name: "",
  org: "",
  phone: "",
  email: "",
  vehicle: "",
  leadSource: "",
  leadSourceNote: "",
  followUpDate: "",
  note: "",
  stage: "prospect",
  partnerId: "",
};

const MESSAGES: Record<string, string> = {
  name: "Enter a name or an organization.",
  org: "Enter a name or an organization (one line, 120 characters or fewer).",
  phone: "Enter a 10-digit phone number, or leave it blank.",
  email: "Enter a valid email address, or leave it blank.",
  vehicle: "Keep the vehicle to one line, 80 characters or fewer.",
  leadSource: "Choose one of the sources.",
  leadSourceNote: "Keep this to one line, 80 characters or fewer.",
  followUpDate: "Choose a real date within the next two years.",
  note: "Keep the notes under 1,000 characters.",
  partnerId: "Choose a partner from the list.",
};

const field =
  "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";

function Row({
  id,
  label,
  error,
  children,
  hint,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium text-slate">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-ink">{hint}</p>}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Simple mobile form: the owner records a lead or partnership found outside the website. */
/** Tells the owner, before saving, that this number already belongs to a record. Nothing is merged. */
function PhoneMatch({ phone }: { phone: string }) {
  const digits = normalizePhone(phone);
  const res = useInquirySearch({ q: digits, filter: "all", kind: "all" });
  const hit = res.inquiries.find((i) => normalizePhone(i.phone) === digits);
  if (!hit) return null;
  return (
    <p role="status" data-testid="phone-match" className="text-sm text-ink">
      Matches <strong>{inquiryTitle(hit)}</strong>.{" "}
      <InquiryLink
        id={hit.id}
        className="font-semibold text-teal-deep underline underline-offset-4"
      >
        Open that record
      </InquiryLink>
    </p>
  );
}

export function AddRecordForm({ initialKind }: { initialKind: Kind }) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [f, setF] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState("");
  const submissionId = useRef(crypto.randomUUID());
  const partners = usePartnerOptions();
  const { add, saving } = useAddRecord();
  const navigate = useNavigate();
  const set = (k: keyof Form) => (e: { target: { value: string } }) => {
    setF((v) => ({ ...v, [k]: e.target.value }));
    setFailed("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const common = {
      submissionId: submissionId.current,
      name: f.name,
      org: f.org,
      // One phone format everywhere ("(770) 555-0131"); anything that is not 10 digits is kept as typed.
      phone: formatPhone(f.phone),
      email: f.email,
      leadSource: f.leadSource,
      leadSourceNote: f.leadSourceNote,
      followUpDate: f.followUpDate,
      note: f.note,
    };
    // The partner picker's id is checked by the server (or the demo store); the schema is given none.
    const input =
      kind === "quote"
        ? { kind, ...common, vehicle: f.vehicle, partnerId: null }
        : { kind, ...common, stage: f.stage };
    const r = manualSchema.safeParse(input);
    if (!r.success) {
      const errs: Record<string, string> = {};
      for (const issue of r.error.issues) {
        const k = String(issue.path[0] ?? "");
        errs[k] ??= MESSAGES[k] ?? "Please check this.";
      }
      setErrors(errs);
      document.getElementById(`add-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setErrors({});
    try {
      const value =
        r.data.kind === "quote" && f.partnerId ? { ...r.data, partnerId: f.partnerId } : r.data;
      const rec = await add(value);
      submissionId.current = crypto.randomUUID();
      if (DEMO_MODE)
        void navigate({ to: "/manager/inquiries/$id", params: { id: rec.id }, replace: true });
      else void navigate({ to: "/manager/inquiry", search: { id: rec.id }, replace: true });
    } catch {
      setFailed("That was not saved. Check the details and your connection, then try again.");
    }
  }

  // A problem in a field under "More details" opens it, so the message can be seen.
  const moreError = ["org", "email", "leadSource", "leadSourceNote", "followUpDate", "partnerId"]
    .map((k) => errors[k])
    .some(Boolean);

  return (
    <form noValidate onSubmit={submit} className="space-y-5 lg:max-w-2xl" aria-label="Add a record">
      <Link
        to="/manager/inquiries"
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> All inquiries
      </Link>
      <h1 className="font-display text-[2.4rem] font-bold leading-none text-ink">
        Add a {kind === "quote" ? "customer" : "partnership"}
      </h1>
      <p className="text-sm text-muted-ink">
        For someone you met or talked to outside the website. Only you see this.
        {DEMO_MODE && " In this demo it lasts until the page is reloaded."}
      </p>

      {/* Partnerships belong to Grow, which is hidden: the choice shows only when it is on. */}
      {(SHOW_GROWTH || initialKind === "partnership") && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate">What are you adding?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["quote", "Customer"],
                ["partnership", "Partnership"],
              ] as const
            ).map(([k, text]) => (
              <label
                key={k}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border-2 px-2 text-center font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-teal ${kind === k ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
              >
                <input
                  type="radio"
                  name="add-kind"
                  value={k}
                  checked={kind === k}
                  onChange={() => {
                    setKind(k);
                    setErrors({});
                  }}
                  className="sr-only"
                />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <Row id="add-name" label="Contact name" error={errors["name"]}>
        <input
          id="add-name"
          className={field}
          maxLength={80}
          autoComplete="off"
          autoCapitalize="words"
          value={f.name}
          onChange={set("name")}
          aria-invalid={!!errors["name"]}
          aria-describedby={errors["name"] ? "add-name-err" : undefined}
        />
      </Row>
      <Row id="add-phone" label="Phone (optional)" error={errors["phone"]}>
        <input
          id="add-phone"
          type="tel"
          inputMode="tel"
          className={field}
          maxLength={30}
          autoComplete="off"
          value={f.phone}
          onChange={set("phone")}
        />
        {normalizePhone(f.phone).length === 10 && <PhoneMatch phone={f.phone} />}
      </Row>
      {kind === "quote" && (
        <Row
          id="add-vehicle"
          label="Vehicle (optional)"
          error={errors["vehicle"]}
          hint="Make, model, year."
        >
          <input
            id="add-vehicle"
            className={field}
            maxLength={80}
            autoComplete="off"
            value={f.vehicle}
            onChange={set("vehicle")}
          />
        </Row>
      )}

      <Row id="add-note" label="Note (optional)" error={errors["note"]}>
        <textarea
          id="add-note"
          rows={4}
          maxLength={1000}
          className="block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep"
          value={f.note}
          onChange={set("note")}
        />
      </Row>

      <details
        data-testid="add-more"
        open={kind === "partnership" || moreError || undefined}
        className="rounded-lg border border-line-light bg-white"
      >
        <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold text-ink">
          More details (optional)
        </summary>
        <div className="space-y-5 border-t border-line-light p-4">
          <Row
            id="add-org"
            label={
              kind === "partnership"
                ? "Organization (community or business)"
                : "Organization (optional)"
            }
            error={errors["org"]}
            hint="A name or an organization is needed. The other can stay blank."
          >
            <input
              id="add-org"
              className={field}
              maxLength={120}
              autoComplete="off"
              autoCapitalize="words"
              value={f.org}
              onChange={set("org")}
            />
          </Row>
          <Row id="add-email" label="Email (optional)" error={errors["email"]}>
            <input
              id="add-email"
              type="email"
              inputMode="email"
              className={field}
              maxLength={254}
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              value={f.email}
              onChange={set("email")}
            />
          </Row>
          {kind === "partnership" && (
            <Row id="add-stage" label="Stage">
              <select id="add-stage" className={field} value={f.stage} onChange={set("stage")}>
                {PARTNER_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Row>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <Row
              id="add-leadSource"
              label="Where did this lead come from?"
              error={errors["leadSource"]}
            >
              <select
                id="add-leadSource"
                className={field}
                value={f.leadSource}
                onChange={set("leadSource")}
              >
                <option value="">Not sure / skip</option>
                {LEAD_SOURCES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Row>
            <Row
              id="add-leadSourceNote"
              label="More about the source (optional)"
              error={errors["leadSourceNote"]}
            >
              <input
                id="add-leadSourceNote"
                className={field}
                maxLength={80}
                autoComplete="off"
                value={f.leadSourceNote}
                onChange={set("leadSourceNote")}
              />
            </Row>
          </div>

          {kind === "quote" && partners.length > 0 && (
            <Row
              id="add-partnerId"
              label="Referred by partner (optional)"
              error={errors["partnerId"]}
            >
              <select
                id="add-partnerId"
                className={field}
                value={f.partnerId}
                onChange={set("partnerId")}
              >
                <option value="">No partner</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Row>
          )}

          <Row
            id="add-followUpDate"
            label="Follow up on (optional)"
            error={errors["followUpDate"]}
            hint="Shows on your Home screen on that day. Nothing is sent."
          >
            <input
              id="add-followUpDate"
              type="date"
              className={field}
              min={todayInGeorgia()}
              value={f.followUpDate}
              onChange={set("followUpDate")}
            />
          </Row>
        </div>
      </details>

      {failed && (
        <p role="alert" className="font-semibold text-destructive">
          {failed}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        {saving ? "Saving…" : kind === "quote" ? "Save customer" : "Save partnership"}
      </button>
    </form>
  );
}
