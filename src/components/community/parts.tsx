import type { ReactNode } from "react";
import { AlertCircle, CalendarClock, Check, Info } from "lucide-react";
import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { ContactAction } from "@/components/site/contact";
import { privateQuoteHref } from "./lib";

/** Ivory page header shared by every community page. */
export function Hero({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section className="border-b border-line-light bg-paper">
      <div className="wrap py-8 sm:py-12 lg:py-16">
        <p className="eyebrow text-teal-deep">{eyebrow}</p>
        <h1 className="h-display mt-3 max-w-3xl text-ink">{title}</h1>
        {children && <div className="mt-4 max-w-2xl">{children}</div>}
      </div>
    </section>
  );
}

export function Body({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <section className="bg-paper pb-14 pt-8 sm:pb-20 sm:pt-10 lg:pt-12">
      <div className={`wrap ${wide ? "" : "max-w-3xl"}`}>{children}</div>
    </section>
  );
}

/** Proposed vs confirmed must be unmistakable: a labelled pill (text plus icon, never colour alone). */
export function VisitStatusPill({ status }: { status: "proposed" | "confirmed" }) {
  return status === "confirmed" ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-deep px-3 py-1 text-sm font-semibold text-white">
      <Check className="size-4" aria-hidden="true" />
      Confirmed
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/40 bg-white px-3 py-1 text-sm font-semibold text-ink">
      <CalendarClock className="size-4" aria-hidden="true" />
      Proposed
    </span>
  );
}

/** Label/value pairs. A real description list. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-sm text-muted-ink">{k}</dt>
          <dd className="mt-0.5 font-semibold text-ink [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Note({
  children,
  tone = "info",
  role,
}: {
  children: ReactNode;
  tone?: "info" | "warn";
  role?: "alert" | "status";
}) {
  const Icon = tone === "warn" ? AlertCircle : Info;
  return (
    <div
      role={role}
      className={`flex gap-3 rounded-md border p-4 text-ink ${tone === "warn" ? "border-2 border-destructive bg-white" : "border-line-light bg-stone"}`}
    >
      <Icon
        className={`mt-0.5 size-5 shrink-0 ${tone === "warn" ? "text-destructive" : "text-teal-deep"}`}
        aria-hidden="true"
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Bob's public phone, honouring demo mode through ContactAction. */
export function CallBob({
  phone,
  className,
  label,
}: {
  phone?: string | undefined;
  className?: string;
  label?: string;
}) {
  const shown = phone || business.phoneDisplay;
  return (
    <ContactAction kind="call" className={className ?? btn({ variant: "outlineLight" })}>
      {label ?? `Call Bob ${shown}`}
    </ContactAction>
  );
}

/** Paths forward that never move anyone to another date on their own. */
export function NextSteps({
  communityHref,
  attribution,
  intro,
}: {
  communityHref?: string | undefined;
  attribution?: string | undefined;
  intro?: string | undefined;
}) {
  return (
    <div className="mt-6">
      {intro && <p className="text-slate">{intro}</p>}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {communityHref && (
          <a href={communityHref} className={btn({ variant: "primary" })}>
            Check the community page
          </a>
        )}
        <a href={privateQuoteHref(attribution)} className={btn({ variant: "outlineLight" })}>
          Request a private detail
        </a>
      </div>
    </div>
  );
}

/** Friendly dead end for unknown ids, bad tokens and bad paths. Never says whether something exists. */
export function Unavailable({
  title,
  children,
  eyebrow = "Community detailing",
}: {
  title: string;
  children: ReactNode;
  eyebrow?: string;
}) {
  return (
    <>
      <Hero eyebrow={eyebrow} title={title} />
      <Body>
        <div className="space-y-5 text-lg text-slate">{children}</div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <a href="/request-quote" className={btn({ variant: "primary" })}>
            Request a private detail
          </a>
          <CallBob />
        </div>
      </Body>
    </>
  );
}

export function LoadingPanel({ label }: { label: string }) {
  return (
    <section className="bg-paper py-16" aria-busy="true">
      <div className="wrap max-w-3xl">
        <div role="status">
          <h1 className="text-lg font-normal text-muted-ink">{label}</h1>
        </div>
        <div aria-hidden="true" className="mt-6 space-y-3">
          <div className="h-8 w-2/3 animate-pulse rounded bg-stone motion-reduce:animate-none" />
          <div className="h-24 animate-pulse rounded bg-stone motion-reduce:animate-none" />
        </div>
      </div>
    </section>
  );
}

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
