import type { ReactNode } from "react";
import { AlertCircle, Check, Info } from "lucide-react";

/** Shared text-input styling: 48px tall, visible focus (global :focus-visible ring), error border. */
export const INPUT =
  "mt-1.5 block min-h-[3.25rem] w-full rounded-xl border border-input bg-white px-3.5 text-base text-ink placeholder:text-muted-ink focus:border-teal-deep";
export const INPUT_ERR = "border-2 border-destructive";

export function FieldError({ id, msg }: { id: string; msg?: string | undefined }) {
  return msg ? (
    <p
      id={id}
      className="mt-2 flex items-start gap-1.5 text-[0.95rem] font-semibold text-destructive"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        <span className="sr-only">Error: </span>
        {msg}
      </span>
    </p>
  ) : null;
}

/** Plain-language messages about anything that was removed or cleared after a change (never silent). */
export function Notices({ notices }: { notices: string[] }) {
  if (!notices.length) return null;
  return (
    <div
      data-testid="quote-notices"
      className="space-y-1 rounded-xl border border-line-light bg-stone p-3 text-[0.95rem] text-ink"
    >
      {notices.map((n) => (
        <p key={n} className="flex gap-2.5">
          <Info className="mt-0.5 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
          <span>{n}</span>
        </p>
      ))}
    </div>
  );
}

/** "Optional" / "Required" marker inside the label so it is read together with it. */
export function Tag({ kind }: { kind: "Required" | "Optional" }) {
  return (
    <span className="ml-2 align-middle font-sans text-xs font-normal text-muted-ink">{kind}</span>
  );
}

/** Label + optional hint + input + error, wired with aria-describedby. `children` receives props to spread. */
export function Field({
  id,
  label,
  tag,
  hint,
  error,
  className = "",
  children,
}: {
  id: string;
  label: ReactNode;
  tag?: "Required" | "Optional";
  hint?: ReactNode;
  error?: string | undefined;
  className?: string;
  children: (p: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
    className: string;
  }) => ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="text-[1.0625rem] font-semibold text-ink">
        {label}
        {tag && <Tag kind={tag} />}
      </label>
      {hint && (
        <p id={hintId} className="mt-0.5 text-sm text-muted-ink">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-invalid": !!error,
        "aria-describedby": [hintId, errId].filter(Boolean).join(" ") || undefined,
        className: `${INPUT} ${error ? INPUT_ERR : ""}`,
      })}
      <FieldError id={`${id}-err`} msg={error} />
    </div>
  );
}

/**
 * A radio or checkbox drawn as a tile. The input is visually hidden but focusable; the selected state is shown
 * by a check mark, a heavier border and bold text, never by colour alone.
 */
export function Tile({
  type,
  name,
  value,
  checked,
  onChange,
  id,
  disabled,
  describedBy,
  className = "",
  children,
}: {
  type: "radio" | "checkbox";
  name?: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  id?: string;
  disabled?: boolean;
  describedBy?: string | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`pick relative flex min-h-14 gap-3 rounded-2xl border px-4 py-3.5 text-[0.95rem] leading-snug transition-colors duration-(--motion-fast) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-deep ${
        disabled
          ? "cursor-not-allowed border-line-light bg-stone text-muted-ink"
          : checked
            ? "cursor-pointer border-teal-deep bg-teal-deep/[0.07] font-semibold text-ink shadow-[inset_0_0_0_2px_var(--teal-deep)]"
            : "cursor-pointer border-input bg-white text-ink hover:border-ink"
      } ${className}`}
    >
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={onChange}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-5 shrink-0 place-items-center border-2 transition-colors duration-(--motion-fast) ${type === "radio" ? "rounded-full" : "rounded-[0.3rem]"} ${checked ? "border-teal-deep bg-teal-deep" : "border-input"}`}
      >
        {checked && <Check className="size-3 text-white" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

/**
 * A compact radio/checkbox chip (44px tall) for short labels: concerns, condition, time windows, contact
 * preference. Selected = check mark in the box + heavier border + bold text (never colour alone).
 */
export function Chip({
  type,
  name,
  value,
  checked,
  onChange,
  id,
  className = "",
  children,
}: {
  type: "radio" | "checkbox";
  name?: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-[0.9rem] leading-tight transition-colors duration-(--motion-fast) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-deep ${
        checked
          ? "border-teal-deep bg-teal-deep/[0.07] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--teal-deep)]"
          : "border-input bg-white text-ink hover:border-ink"
      } ${className}`}
    >
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid size-5 shrink-0 place-items-center border-2 ${type === "radio" ? "rounded-full" : "rounded-[0.3rem]"} ${checked ? "border-teal-deep bg-teal-deep" : "border-input bg-white"}`}
      >
        {checked && <Check className="size-3 text-white" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
