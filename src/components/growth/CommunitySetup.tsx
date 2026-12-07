import { useEffect, useState } from "react";
import { btn } from "@/components/site/btn";
import {
  describeSchedulingError,
  useActivateCommunity,
  useCommunityService,
  useCommunitySettings,
  useSaveCommunityService,
  useSaveCommunitySettings,
} from "@/features/scheduling";
import { draftFromService, validateService, type VisitDraft } from "@/features/toolkit/visit-plan";
import { Field, Loading, Notice, OwnerOnly, area, card, field } from "./kit";

/** Turn the community page on. Only the public name is needed to start. */
export function ActivateCommunity({ partnerId, orgName }: { partnerId: string; orgName: string }) {
  const save = useSaveCommunitySettings();
  const activate = useActivateCommunity();
  const [name, setName] = useState(orgName);
  const [error, setError] = useState("");
  async function go() {
    if (!name.trim()) {
      setError("Enter the name residents will see.");
      return;
    }
    setError("");
    try {
      await save.mutateAsync({ partnerId, patch: { publicName: name.trim() } });
      await activate.mutateAsync(partnerId);
    } catch (e) {
      setError(describeSchedulingError(e));
    }
  }
  return (
    <div className={card}>
      <h3 className="font-display text-[1.3rem] font-bold text-ink">Community visits are off</h3>
      <p className="text-slate">
        Turn this on only if you will detail cars at this property. Residents then get one public
        page to request appointment times. Partnerships that only send you customers do not need it.
      </p>
      <Field id="act-name" label="Name residents will see" error={error}>
        <input
          id="act-name"
          className={field}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <button
        type="button"
        onClick={() => void go()}
        disabled={save.isPending || activate.isPending}
        className={btn({ variant: "primary", size: "sm" })}
      >
        Turn on community visits
      </button>
    </div>
  );
}

/** Public details, owner-only details and the permanent public id. Saved once and reused for every visit. */
export function CommunitySettingsForm({ partnerId }: { partnerId: string }) {
  const q = useCommunitySettings(partnerId);
  const save = useSaveCommunitySettings();
  const [f, setF] = useState({
    publicName: "",
    publicWorkArea: "",
    publicArrival: "",
    privateAccess: "",
    permissionNotes: "",
    utilities: "",
    address: "",
  });
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (q.data)
      setF({
        publicName: q.data.publicName,
        publicWorkArea: q.data.publicWorkArea,
        publicArrival: q.data.publicArrival,
        privateAccess: q.data.privateAccess,
        permissionNotes: q.data.permissionNotes,
        utilities: q.data.utilities,
        address: q.data.address,
      });
  }, [q.data]);
  if (q.isLoading) return <Loading label="Loading community settings…" />;
  if (!q.data) return <Notice tone="warn">Community settings could not be loaded.</Notice>;
  const set =
    (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF((x) => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    try {
      await save.mutateAsync({ partnerId, patch: f });
      setMsg("Saved.");
    } catch (err) {
      setMsg(describeSchedulingError(err));
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5" data-testid="community-settings">
      {q.data.communityId && (
        <Field
          id="cs-id"
          label="Public page id"
          hint="Created when you turned the page on. Renaming never changes it, so printed links keep working."
        >
          <input
            id="cs-id"
            readOnly
            value={q.data.communityId}
            className={`${field} font-mono text-sm`}
          />
        </Field>
      )}
      <fieldset className="space-y-4 rounded-lg border border-line-light bg-white p-4">
        <legend className="px-1 font-semibold text-ink">
          Shown to residents on the public page
        </legend>
        <Field id="cs-name" label="Public name" hint="For example the community's name.">
          <input
            id="cs-name"
            className={field}
            maxLength={80}
            value={f.publicName}
            onChange={set("publicName")}
          />
        </Field>
        <Field
          id="cs-area"
          label="Where you will work (public)"
          hint="For example: rear of the clubhouse lot."
        >
          <textarea
            id="cs-area"
            rows={2}
            className={area}
            maxLength={300}
            value={f.publicWorkArea}
            onChange={set("publicWorkArea")}
          />
        </Field>
        <Field
          id="cs-arrival"
          label="Arrival and parking (public)"
          hint="Do not put gate codes here."
        >
          <textarea
            id="cs-arrival"
            rows={2}
            className={area}
            maxLength={300}
            value={f.publicArrival}
            onChange={set("publicArrival")}
          />
        </Field>
      </fieldset>
      <fieldset className="space-y-4 rounded-lg border-2 border-ink/30 bg-white p-4">
        <legend className="flex items-center gap-2 px-1 font-semibold text-ink">
          Private to you <OwnerOnly />
        </legend>
        <p className="text-sm text-slate">These are never shown on the public page.</p>
        <Field id="cs-address" label="Property address" hint="Used for directions.">
          <input
            id="cs-address"
            className={field}
            maxLength={300}
            value={f.address}
            onChange={set("address")}
          />
        </Field>
        <Field id="cs-access" label="Access instructions" hint="Gate codes, who to check in with.">
          <textarea
            id="cs-access"
            rows={2}
            className={area}
            maxLength={500}
            value={f.privateAccess}
            onChange={set("privateAccess")}
          />
        </Field>
        <Field id="cs-permission" label="Permission notes" hint="What the property has agreed to.">
          <textarea
            id="cs-permission"
            rows={2}
            className={area}
            maxLength={500}
            value={f.permissionNotes}
            onChange={set("permissionNotes")}
          />
        </Field>
        <Field id="cs-utilities" label="Water and power">
          <textarea
            id="cs-utilities"
            rows={2}
            className={area}
            maxLength={300}
            value={f.utilities}
            onChange={set("utilities")}
          />
        </Field>
      </fieldset>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Save community details
        </button>
        <p role="status" aria-live="polite" className="text-sm text-slate">
          {msg}
        </p>
      </div>
    </form>
  );
}

/** The reusable service. Starts empty: nothing is pre-filled until you enter your own details. */
export function ServiceEditor() {
  const q = useCommunityService();
  const save = useSaveCommunityService();
  const [d, setD] = useState<VisitDraft | null>(null);
  const [touched, setTouched] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (q.isSuccess) setD(draftFromService(q.data ?? null));
  }, [q.isSuccess, q.data]);
  if (!d)
    return q.isError ? (
      <Notice tone="warn">Your service could not be loaded.</Notice>
    ) : (
      <Loading label="Loading your service…" />
    );
  const r = validateService(d);
  const errs = touched ? r.errors : {};
  const set =
    (k: keyof VisitDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setD((x) => (x ? { ...x, [k]: e.target.value } : x));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setMsg("");
    if (!r.service) return;
    try {
      await save.mutateAsync(r.service);
      setMsg("Saved. New visits start with these details.");
    } catch (err) {
      setMsg(describeSchedulingError(err));
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="space-y-4"
      data-testid="service-editor"
    >
      <p className="text-sm text-slate">
        Saved once and used to start every new visit. You can still change it for a single visit.
      </p>
      <Field id="svc-name" label="Service name" error={errs.serviceName}>
        <input
          id="svc-name"
          className={field}
          maxLength={80}
          value={d.serviceName}
          onChange={set("serviceName")}
        />
      </Field>
      <Field id="svc-desc" label="What is included" error={errs.description}>
        <textarea
          id="svc-desc"
          rows={2}
          className={area}
          maxLength={400}
          value={d.description}
          onChange={set("description")}
        />
      </Field>
      <Field id="svc-suit" label="Which vehicles it suits (optional)" error={errs.suitability}>
        <textarea
          id="svc-suit"
          rows={2}
          className={area}
          maxLength={300}
          value={d.suitability}
          onChange={set("suitability")}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="svc-price" label="Price per vehicle ($)" error={errs.price}>
          <input
            id="svc-price"
            inputMode="decimal"
            className={field}
            value={d.price}
            onChange={set("price")}
          />
        </Field>
        <Field id="svc-dur" label="Appointment length (minutes)" error={errs.durationMin}>
          <input
            id="svc-dur"
            inputMode="numeric"
            className={field}
            value={d.durationMin}
            onChange={set("durationMin")}
          />
        </Field>
        <Field id="svc-buf" label="Buffer between cars (minutes)" error={errs.bufferMin}>
          <input
            id="svc-buf"
            inputMode="numeric"
            className={field}
            value={d.bufferMin}
            onChange={set("bufferMin")}
          />
        </Field>
        <Field id="svc-setup" label="Setup (minutes)" error={errs.setupMin}>
          <input
            id="svc-setup"
            inputMode="numeric"
            className={field}
            value={d.setupMin}
            onChange={set("setupMin")}
          />
        </Field>
        <Field id="svc-pack" label="Packing (minutes)" error={errs.packMin}>
          <input
            id="svc-pack"
            inputMode="numeric"
            className={field}
            value={d.packMin}
            onChange={set("packMin")}
          />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Save service
        </button>
        <p role="status" aria-live="polite" className="text-sm text-slate">
          {msg}
        </p>
      </div>
    </form>
  );
}
