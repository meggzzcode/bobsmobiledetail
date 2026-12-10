import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarClock,
  CalendarPlus,
  Check,
  CircleCheck,
  Copy,
  Download,
  Share2,
} from "lucide-react";
import { btn } from "@/components/site/btn";
import { calendarIcs, formatLocalDateLong, formatTimeRange } from "@/features/scheduling";
import type { ResidentStatusView } from "@/shared/scheduling-types";
import { CallBob, Facts } from "./parts";
import { appointmentText, deadlineShort, formatDuration, formatMoney } from "./lib";

/** What both the acknowledgement (right after booking) and the status page show. */
export type AppointmentView = ResidentStatusView;

export const PRIVATE_LINK_SAVE_PROVISIONAL =
  "Save this link to check whether your appointment is confirmed.";
export const PRIVATE_LINK_SAVE_CONFIRMED = "Save this link to check your appointment any time.";
export const PRIVATE_LINK_KEEP = "Keep it private—it gives access to your appointment details.";

/** Copy to clipboard; false when the browser refuses (no permission, insecure context). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** "copied" / "failed" for a few seconds, then back to idle. */
function useFlash() {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const timer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [
    state,
    (next: "copied" | "failed") => {
      setState(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState(""), 4000);
    },
  ] as const;
}

/**
 * Provisional vs confirmed, never by colour alone: different icon, different words, different outline
 * (solid teal tag vs a dashed outline) so the difference survives greyscale and colour-blindness.
 */
export function StatusBadge({ confirmed }: { confirmed: boolean }) {
  return confirmed ? (
    <span
      data-testid="status-badge"
      className="inline-flex items-center gap-1.5 rounded-full bg-teal-deep px-3 py-1 text-sm font-semibold text-white"
    >
      <CircleCheck className="size-4" aria-hidden="true" />
      Confirmed
    </span>
  ) : (
    <span
      data-testid="status-badge"
      className="inline-flex items-center gap-1.5 rounded-full border-2 border-dashed border-ink bg-white px-3 py-1 text-sm font-semibold text-ink"
    >
      <CalendarClock className="size-4" aria-hidden="true" />
      Not confirmed yet
    </span>
  );
}

/** The appointment facts in a card whose outline also tells the state (solid teal / dashed charcoal). */
export function AppointmentCard({ s, confirmed }: { s: AppointmentView; confirmed: boolean }) {
  return (
    <div
      className={`rounded-md bg-white p-5 sm:p-6 ${
        confirmed ? "border-2 border-teal-deep" : "border-2 border-dashed border-ink/60"
      }`}
    >
      <div className="mb-4">
        <StatusBadge confirmed={confirmed} />
      </div>
      <Facts
        items={[
          ["Community", s.communityName],
          ["Date", formatLocalDateLong(s.localDate)],
          [confirmed ? "Your time" : "Requested time", formatTimeRange(s.startAt, s.endAt)],
          ["Service", s.serviceName],
          [confirmed ? "Agreed price" : "Published price", formatMoney(s.priceCents)],
          ["Estimated duration", `About ${formatDuration(s.durationMin)}`],
          ...(confirmed
            ? []
            : ([["Decision by", deadlineShort(s.deadlineAt)]] as [string, string][])),
          ["Reference", s.ref],
        ]}
      />
      {confirmed && s.arrival && (
        <p className="mt-5 text-slate" data-testid="where-to-park">
          <span className="font-semibold text-ink">Where to park: </span>
          {s.arrival}
        </p>
      )}
    </div>
  );
}

export function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function detailsText(s: AppointmentView): string {
  return appointmentText({
    ref: s.ref,
    communityName: s.communityName,
    dateLong: formatLocalDateLong(s.localDate),
    timeRange: formatTimeRange(s.startAt, s.endAt),
    durationMin: s.durationMin,
    serviceName: s.serviceName,
    priceCents: s.priceCents,
    arrival: s.arrival,
    contactPhone: s.contactPhone,
    status: "Your appointment is confirmed.",
  });
}

/** Copy details / Save details / Add to calendar. Confirmed appointments only. */
export function KeepDetails({ s }: { s: AppointmentView }) {
  const [flash, setFlash] = useFlash();
  const text = detailsText(s);
  return (
    <div className="rounded-md border border-line-light bg-stone p-5 sm:p-6">
      <h2 className="font-display text-[1.65rem] leading-none font-bold text-ink">
        Keep your details
      </h2>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          className={btn({ variant: "primary" })}
          onClick={async () => setFlash((await copyText(text)) ? "copied" : "failed")}
        >
          {flash === "copied" ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {flash === "copied" ? "Details copied" : "Copy details"}
        </button>
        <button
          type="button"
          className={btn({ variant: "outlineLight" })}
          onClick={() => download(`appointment-${s.ref}.txt`, "text/plain", text)}
        >
          <Download className="size-4" aria-hidden="true" />
          Save details
        </button>
        <button
          type="button"
          className={btn({ variant: "outlineLight" })}
          onClick={() =>
            download(
              `appointment-${s.ref}.ics`,
              "text/calendar",
              calendarIcs({ kind: "resident", status: s }),
            )
          }
        >
          <CalendarPlus className="size-4" aria-hidden="true" />
          Add to calendar
        </button>
      </div>
      <p role="status" className="mt-2 min-h-6 text-sm text-slate">
        {flash === "copied"
          ? "Appointment details copied."
          : flash === "failed"
            ? "Copying isn't available here. Use Save details instead."
            : ""}
      </p>
      <p className="mt-1 text-sm text-muted-ink">
        A calendar entry is a one-time copy of these details. It won't update if anything changes,
        so check your private status page for the latest.
      </p>
    </div>
  );
}

/**
 * The private status link. The token lives in the URL fragment, so copying this exact address (or the
 * browser's address bar on the status page) restores access in any browser.
 */
export function PrivateLinkCard({
  link,
  confirmed,
  showOpen = false,
  children,
}: {
  link: string;
  confirmed: boolean;
  showOpen?: boolean;
  children?: ReactNode;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [flash, setFlash] = useFlash();
  const [manual, setManual] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    if (await copyText(link)) {
      setManual(false);
      setFlash("copied");
    } else {
      field.current?.focus();
      field.current?.select();
      setManual(true);
    }
  }

  return (
    <div className="rounded-md border border-line-light bg-stone p-5 sm:p-6">
      <h3 className="font-display text-[1.65rem] leading-none font-bold text-ink">
        Your private status link
      </h3>
      <p className="mt-3 text-slate" data-testid="status-link-guidance">
        {confirmed ? PRIVATE_LINK_SAVE_CONFIRMED : PRIVATE_LINK_SAVE_PROVISIONAL}{" "}
        {PRIVATE_LINK_KEEP}
      </p>
      <label htmlFor="status-link" className="mt-4 block text-sm text-muted-ink">
        Private status link
      </label>
      <input
        id="status-link"
        ref={field}
        readOnly
        value={link}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-1 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink"
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button type="button" onClick={copy} className={btn({ variant: "primary" })}>
          {flash === "copied" ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {flash === "copied" ? "Private link copied" : "Copy private link"}
        </button>
        {canShare && (
          <button
            type="button"
            className={btn({ variant: "outlineLight" })}
            onClick={() =>
              void navigator
                .share({ title: "My appointment status", url: link })
                .catch(() => undefined)
            }
          >
            <Share2 className="size-4" aria-hidden="true" />
            Share link
          </button>
        )}
        {showOpen && (
          <a href={link} rel="noreferrer" className={btn({ variant: "outlineLight" })}>
            Open status page
          </a>
        )}
      </div>
      <p role="status" className="mt-2 min-h-6 text-sm text-slate">
        {flash === "copied"
          ? "Private link copied."
          : manual
            ? "Copying isn't available here. The link is selected so you can copy it yourself."
            : ""}
      </p>
      {children}
    </div>
  );
}

/** "Need to make a change? Contact Bob" line. */
export function ContactLine({ s, confirmed }: { s: AppointmentView; confirmed: boolean }) {
  return (
    <p className="text-slate" data-testid="contact-line">
      {confirmed ? "Need to make a change? " : "Questions? "}
      <CallBob
        phone={s.contactPhone}
        className="font-semibold text-teal-deep underline underline-offset-4"
        label={confirmed ? `Contact Bob to make changes: ${s.contactPhone}` : s.contactPhone}
      />
    </p>
  );
}
