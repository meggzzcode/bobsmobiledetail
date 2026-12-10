import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { btn } from "@/components/site/btn";
import { SchedulingApiError, useResidentStatus, waitPhrase } from "@/features/scheduling";
import type { ResidentStatusView } from "@/shared/scheduling-types";
import {
  STATUS_TOKEN_RE,
  isNotFound,
  readFragmentToken,
  communityHref,
  provisionalLead,
  statusHref,
} from "./lib";
import { Body, CallBob, Hero, LoadingPanel, NextSteps, Note, Unavailable } from "./parts";
import { AppointmentCard, ContactLine, KeepDetails, PrivateLinkCard } from "./appointment";

const GENERIC_UNAVAILABLE = "We couldn't find that appointment.";
export const RATE_LIMITED_TITLE = "Please try again shortly.";
export const NO_LINK_TITLE = "Open your private status link.";

const isRateLimited = (e: unknown): boolean =>
  e instanceof SchedulingApiError && e.code === "rate_limited";

/** Re-check when the page comes back (tab shown, window focused, restored from the back/forward cache, back online). */
function useRecheck(recheck: () => void) {
  const ref = useRef(recheck);
  useEffect(() => {
    ref.current = recheck;
  });
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") ref.current();
    };
    const go = () => ref.current();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", go);
    window.addEventListener("pageshow", go);
    window.addEventListener("online", go);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", go);
      window.removeEventListener("pageshow", go);
      window.removeEventListener("online", go);
    };
  }, []);
}

export default function StatusPage() {
  // undefined = not read yet, null = no (usable) token. The token is read from the URL fragment and the
  // fragment STAYS in the address bar: the address bar is the saved link (bookmark / copy / reload all work).
  // It is never kept in browser storage.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [malformed, setMalformed] = useState(false); // a fragment is there but is not a well-formed token
  useEffect(() => {
    const read = () => {
      const t = readFragmentToken();
      const valid = !!t && STATUS_TOKEN_RE.test(t);
      setToken(valid ? t : null);
      setMalformed(!!t && !valid);
    };
    read();
    // Pasting another private link into the same tab only changes the fragment.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const q = useResidentStatus(token ?? undefined);
  const { refetch, isFetching } = q;
  const lastAsk = useRef(0);
  const recheck = useCallback(() => {
    if (!token || isFetching) return;
    if (Date.now() - lastAsk.current < 3000) return; // focus + visibility fire together
    lastAsk.current = Date.now();
    void refetch();
  }, [token, isFetching, refetch]);
  useRecheck(recheck);

  if (token === undefined || (token && q.isPending))
    return <LoadingPanel label="Checking your appointment" />;

  if (!token && malformed) {
    return (
      <Unavailable title={GENERIC_UNAVAILABLE} eyebrow="Your appointment">
        <p>
          This link may be incomplete. Please use the full link you saved when you made your
          request.
        </p>
        <p>If you need help, call Bob and he will be glad to sort it out.</p>
      </Unavailable>
    );
  }
  if (!token) {
    return (
      <Unavailable title={NO_LINK_TITLE} eyebrow="Your appointment">
        <p>
          This page needs the private link you saved when you made your request. It ends in a code
          after a <span aria-hidden="true">#</span>
          <span className="sr-only">hash</span> sign, so please use the whole link.
        </p>
        <p>
          Can't find it? Call Bob with your reference and he will be glad to sort it out. Your
          reference alone can't open the page.
        </p>
      </Unavailable>
    );
  }

  if (q.isError && (!q.data || isNotFound(q.error))) {
    const limited = isRateLimited(q.error);
    const missing = isNotFound(q.error);
    return (
      <Unavailable
        title={
          limited
            ? RATE_LIMITED_TITLE
            : missing
              ? GENERIC_UNAVAILABLE
              : "We couldn't check just now."
        }
        eyebrow="Your appointment"
      >
        {limited ? (
          <p>
            There have been a lot of checks from this connection. Your link is fine. Please wait{" "}
            {waitPhrase(q.error instanceof SchedulingApiError ? q.error.retryAfterSec : undefined)}{" "}
            and try again.
          </p>
        ) : missing ? (
          <>
            <p>
              This link may be incomplete, or it may no longer be available. Please use the full
              link you saved when you made your request.
            </p>
            <p>If you need help, call Bob and he will be glad to sort it out.</p>
          </>
        ) : (
          <p>
            Something went wrong on our end, or your connection dropped. Your link is fine. Please
            try again.
          </p>
        )}
        {!missing && (
          <p>
            <button
              type="button"
              className={btn({ variant: "primary" })}
              onClick={() => q.refetch()}
            >
              Try again
            </button>
          </p>
        )}
      </Unavailable>
    );
  }
  if (!q.data) return <LoadingPanel label="Checking your appointment" />;
  return (
    <StatusView
      s={q.data}
      link={statusHref(token, window.location.origin)}
      checkedAt={q.dataUpdatedAt}
      checking={isFetching}
      onRefresh={() => void refetch()}
      refreshProblem={q.isError ? (isRateLimited(q.error) ? "rate" : "other") : null}
      refreshRetryAfter={q.error instanceof SchedulingApiError ? q.error.retryAfterSec : undefined}
    />
  );
}

const clockLocal = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function StatusView({
  s,
  link,
  checkedAt,
  checking = false,
  onRefresh,
  refreshProblem = null,
  refreshRetryAfter,
}: {
  s: ResidentStatusView;
  /** The private link (with its fragment) so it can be copied from this page. */
  link?: string;
  checkedAt?: number;
  checking?: boolean;
  onRefresh?: () => void;
  refreshProblem?: "rate" | "other" | null;
  refreshRetryAfter?: number | undefined;
}) {
  const home = communityHref(s.communityId);
  const notGoing =
    s.status === "not_proceeding" ||
    s.visitStatus === "closed" ||
    s.visitStatus === "expired" ||
    (s.visitStatus === "canceled" && s.status !== "completed");
  const confirmed = s.status === "confirmed" && !notGoing;

  // Tell assistive tech when a re-check changes the answer (e.g. the owner confirmed while this page was open).
  const prev = useRef(s.status);
  const [changed, setChanged] = useState("");
  useEffect(() => {
    if (prev.current !== s.status) {
      setChanged(
        s.status === "confirmed"
          ? "Update: your appointment is now confirmed."
          : "Update: the status of your appointment has changed.",
      );
      prev.current = s.status;
    }
  }, [s.status]);

  if (notGoing) {
    return (
      <>
        <Hero eyebrow="Your appointment" title="This visit is not going ahead.">
          <p className="text-lead text-slate">Reference {s.ref}</p>
        </Hero>
        <Body>
          <div data-testid="status-closed" className="space-y-4">
            <Note role="status">
              <p className="text-lg font-semibold">
                {s.visitStatus === "canceled"
                  ? "This community visit has been canceled."
                  : "This proposed community visit will not be going ahead."}
              </p>
              <p className="mt-2 text-slate">
                We're sorry for the change. You're welcome to request an individual detailing
                appointment or check the community page for future dates. Nothing has been moved to
                another date for you.
              </p>
            </Note>
            <NextSteps communityHref={home} attribution={s.quoteRef ?? undefined} />
            <p className="text-slate">
              Questions?{" "}
              <CallBob
                phone={s.contactPhone}
                className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                label={s.contactPhone}
              />
            </p>
          </div>
        </Body>
      </>
    );
  }

  if (s.status === "canceled" || s.status === "completed") {
    return (
      <>
        <Hero
          eyebrow="Your appointment"
          title={
            s.status === "completed"
              ? "This appointment has been completed."
              : "This appointment was canceled."
          }
        >
          <p className="text-lead text-slate">Reference {s.ref}</p>
        </Hero>
        <Body>
          <div data-testid="status-ended" className="space-y-4">
            <NextSteps communityHref={home} attribution={s.quoteRef ?? undefined} />
            <p className="text-slate">
              Questions?{" "}
              <CallBob
                phone={s.contactPhone}
                className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                label={s.contactPhone}
              />
            </p>
          </div>
        </Body>
      </>
    );
  }

  return (
    <>
      <Hero
        eyebrow={
          confirmed ? "Your appointment · Confirmed" : "Your appointment · Not confirmed yet"
        }
        title={confirmed ? "Your appointment is confirmed." : "Your request is received."}
      >
        <p className="text-lead text-slate">
          {confirmed ? "We're looking forward to seeing you." : provisionalLead(s.deadlineAt)}
        </p>
      </Hero>
      <Body>
        <div
          data-testid={confirmed ? "status-confirmed" : "status-requested"}
          className="space-y-6"
        >
          <p role="status" className="sr-only">
            {changed}
          </p>
          <AppointmentCard s={s} confirmed={confirmed} />

          {onRefresh && (
            <div
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
              data-testid="status-refresh"
            >
              <button
                type="button"
                className={btn({ variant: "outlineLight" })}
                onClick={onRefresh}
                disabled={checking}
              >
                <RefreshCw
                  className={`size-4 ${checking ? "animate-spin motion-reduce:animate-none" : ""}`}
                  aria-hidden="true"
                />
                {checking ? "Checking…" : "Check again"}
              </button>
              <p role="status" className="text-sm text-muted-ink">
                {refreshProblem === "rate"
                  ? `Too many checks just now. Please try again in ${waitPhrase(refreshRetryAfter)}. `
                  : refreshProblem === "other"
                    ? "We couldn't refresh just now, so this may be out of date. "
                    : ""}
                {checkedAt ? `Last checked ${clockLocal(checkedAt)}. ` : ""}
                {refreshProblem ? "" : "This page also checks again when you come back to it."}
              </p>
            </div>
          )}

          {confirmed && <KeepDetails s={s} />}
          {link && <PrivateLinkCard link={link} confirmed={confirmed} />}
          {!link && !confirmed && (
            <Note>
              <p>
                Save this link to check whether your appointment is confirmed. Keep it private—it
                gives access to your appointment details.
              </p>
            </Note>
          )}

          <ContactLine s={s} confirmed={confirmed} />
        </div>
      </Body>
    </>
  );
}
