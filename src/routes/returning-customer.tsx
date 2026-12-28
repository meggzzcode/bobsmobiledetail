import { useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { pageHead } from "@/components/site/seo";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { getTurnstileToken } from "@/features/scheduling/turnstile";
import { sendReturning } from "@/features/members";

export const Route = createFileRoute("/returning-customer")({
  head: () =>
    pageHead(
      "Returning customer",
      "Already had a detail with Bob? Ask for your next visit.",
      "/returning-customer",
    ),
  component: ReturningPage,
});

const field =
  "mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink";
const label = "block font-semibold text-ink";

function ReturningPage() {
  const [state, setState] = useState<"form" | "sending" | "sent">("form");
  const [error, setError] = useState("");
  const submissionId = useRef("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    if (!get("name") || get("phone").replace(/\D/g, "").length < 10) {
      setError("Enter your name and a 10-digit phone number.");
      return;
    }
    setError("");
    setState("sending");
    submissionId.current ||= crypto.randomUUID();
    try {
      await sendReturning({
        turnstileToken: await getTurnstileToken(),
        submissionId: submissionId.current,
        name: get("name"),
        phone: get("phone"),
        want: get("want"),
        date: get("date"),
        window: get("window"),
        note: get("note"),
      });
      setState("sent");
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
      setState("form");
    }
  }

  return (
    <>
      <section className="border-b border-line-light bg-paper">
        <div className="wrap max-w-xl py-6 sm:py-10">
          <p className="eyebrow text-teal-deep">Returning customer</p>
          <h1 className="h-display mt-2 text-ink max-sm:text-[2.1rem]">Request your next visit.</h1>
          <p className="mt-3 text-slate">Pick a day and a time range. Bob texts you to confirm.</p>
        </div>
      </section>
      <section className="bg-paper pb-12 pt-5">
        <div className="wrap max-w-xl">
          {state === "sent" ? (
            <div role="status" className="rounded-lg border border-line-light bg-white p-5">
              <p className="text-lg font-semibold text-ink">Request sent.</p>
              <p className="mt-2 text-slate">
                Bob will text you to confirm. Nothing is booked until he does.
              </p>
              <Link to="/" className={`${btn({ variant: "outlineLight" })} mt-4`}>
                Back to home
              </Link>
            </div>
          ) : DEMO_MODE ? (
            <p className="rounded-lg border border-line-light bg-white p-5 text-slate">
              Requests are switched off in this demonstration.
            </p>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-4">
              <label className={label}>
                Your name
                <input name="name" autoComplete="name" maxLength={60} className={field} />
              </label>
              <label className={label}>
                Phone number
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={30}
                  className={field}
                />
              </label>
              <label className={label}>
                What would you like?
                <select name="want" className={field}>
                  <option>The usual</option>
                  <option>A member visit</option>
                  <option>Something else</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className={label}>
                  Day
                  <input name="date" type="date" className={field} />
                </label>
                <label className={label}>
                  Time of day
                  <select name="window" className={field}>
                    <option value="flexible">Any time</option>
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="late-afternoon">Late afternoon</option>
                  </select>
                </label>
              </div>
              <label className={label}>
                Anything new? <span className="font-normal text-muted-ink">(optional)</span>
                <textarea name="note" maxLength={450} rows={3} className={`${field} py-2`} />
              </label>
              {error && (
                <p role="alert" className="font-semibold text-destructive">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={state === "sending"}
                className={`${btn({ variant: "primary", size: "lg" })} w-full`}
              >
                {state === "sending" ? "Sending…" : "Request visit"}
              </button>
              <p className="text-center text-sm text-muted-ink">
                New here?{" "}
                <Link to="/request-quote" className="font-semibold underline underline-offset-4">
                  Get a quote
                </Link>
              </p>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
