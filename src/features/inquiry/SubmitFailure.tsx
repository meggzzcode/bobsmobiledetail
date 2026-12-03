import { ContactAction } from "@/components/site/contact";
import { business } from "@/content";
import { submitErrorMessage, type FailedOutcome } from "./errors";

/**
 * Accessible failure message (role="alert"). `tone="dark"` is for the dark partnership panel.
 * Offers call/text only where it helps (closed forms, outages).
 */
export function SubmitFailure({
  outcome,
  secondsLeft,
  tone = "light",
}: {
  outcome: FailedOutcome;
  secondsLeft?: number;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  const showContact = [
    "submissions_disabled",
    "temporarily_unavailable",
    "schema_outdated",
  ].includes(outcome.error);
  const link = `font-semibold underline underline-offset-4 ${dark ? "text-teal" : "text-teal-deep"}`;
  return (
    <div
      role="alert"
      data-testid="submit-error"
      data-code={outcome.error}
      className={
        dark
          ? "space-y-2 rounded-md border-2 border-pink bg-ink-2/40 p-4 font-medium text-white"
          : "space-y-2 rounded-md border-2 border-destructive bg-white p-4 font-medium text-destructive"
      }
    >
      <p>{submitErrorMessage(outcome, secondsLeft)}</p>
      {showContact && (
        <p className={dark ? "text-white" : "text-ink"}>
          <ContactAction kind="call" className={link} ariaLabel={`Call ${business.phoneDisplay}`}>
            Call {business.phoneDisplay}
          </ContactAction>
          {" · "}
          <ContactAction kind="text" className={link} ariaLabel={`Text ${business.phoneDisplay}`}>
            Text {business.phoneDisplay}
          </ContactAction>
        </p>
      )}
    </div>
  );
}
