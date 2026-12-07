import { Mail, Phone, Share2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { btn } from "@/components/site/btn";
import { CopyButton } from "@/features/toolkit/ui/CopyButton";
import { mailtoHref, telHref } from "@/features/toolkit/ui/clipboard";

export const field =
  "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";
export const area =
  "block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep";
export const labelCls = "text-sm font-medium text-slate";
export const small =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-ink/30 px-3 text-sm font-semibold text-ink hover:border-ink";
export const card = "space-y-3 rounded-lg border border-line-light bg-white p-4";

export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div className="space-y-1">
        <h2 id={id} className="font-display text-[1.75rem] font-bold leading-tight text-ink">
          {title}
        </h2>
        {intro && <p className="text-[0.95rem] text-slate">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-ink">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function OwnerOnly() {
  return (
    <span className="inline-flex rounded-full border border-ink/40 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-ink">
      Only you can see this
    </span>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn";
  children: ReactNode;
}) {
  return (
    <p
      role={tone === "warn" ? "alert" : "status"}
      className={`rounded-md border p-3 text-sm ${tone === "warn" ? "border-destructive bg-white text-ink" : "border-line-light bg-secondary text-slate"}`}
    >
      {children}
    </p>
  );
}

/** Share through the phone's own share sheet when the browser offers one. Nothing is sent by us. */
export function ShareButton({
  text,
  url,
  title,
  label = "Share",
}: {
  text: string;
  url?: string;
  title?: string;
  label?: string;
}) {
  const [can, setCan] = useState(false);
  useEffect(
    () => setCan(typeof navigator !== "undefined" && typeof navigator.share === "function"),
    [],
  );
  if (!can) return null;
  return (
    <button
      type="button"
      className={btn({ variant: "outlineLight", size: "sm" })}
      onClick={() => {
        void navigator
          .share({ text, ...(title ? { title } : {}), ...(url ? { url } : {}) })
          .catch(() => {});
      }}
    >
      <Share2 className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}

/** Copy, Share, Call and Email for a piece of text. Each only opens the owner's own app. */
export function ActionRow({
  text,
  subject = "",
  phone = "",
  email = "",
  copyLabel = "Copy",
  title,
}: {
  text: string;
  subject?: string;
  phone?: string | null;
  email?: string | null;
  copyLabel?: string;
  title?: string;
}) {
  const full = subject ? `Subject: ${subject}\n\n${text}` : text;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CopyButton text={full} label={copyLabel} />
      <ShareButton text={text} {...(title ? { title } : {})} />
      {phone && (
        <a href={telHref(phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
          <Phone className="size-4" aria-hidden="true" />
          Call
        </a>
      )}
      {(email || subject) && email !== null && (
        <a
          href={mailtoHref(email ?? "", subject, text)}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          <Mail className="size-4" aria-hidden="true" />
          Email
        </a>
      )}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="h-32 animate-pulse rounded-lg bg-line-light/60 motion-reduce:animate-none"
    >
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-lg border-2 border-destructive bg-white p-5 text-center"
    >
      <p className="font-display text-xl font-bold text-ink">{message}</p>
      {retry && (
        <button type="button" onClick={retry} className={btn({ variant: "primary", size: "sm" })}>
          Try again
        </button>
      )}
    </div>
  );
}
