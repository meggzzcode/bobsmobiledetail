import { ContactAction } from "@/components/site/contact";
import { business } from "@/content";
import { submitErrorMessage, type FailedOutcome } from "./errors";

function CallOrText({ tone }: { tone: "light" | "dark" }) {
  const link = `font-semibold underline underline-offset-4 ${tone === "dark" ? "text-teal" : "text-teal-deep"}`;
  return (
    <>
      <ContactAction kind="call" className={link} ariaLabel={`Call ${business.phoneDisplay}`}>
        Call {business.phoneDisplay}
      </ContactAction>
      {" · "}
      <ContactAction kind="text" className={link} ariaLabel={`Text ${business.phoneDisplay}`}>
        Text {business.phoneDisplay}
      </ContactAction>
    </>
  );
}

/**
 * Always shown beside a send button: if the spam check never loads, the button stays disabled and no
 * failure message appears, so this is the only way forward the visitor is offered.
 */
export function TroubleSending({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <p
      data-testid="trouble-sending"
      className={`text-sm ${tone === "dark" ? "text-white" : "text-muted-ink"}`}
    >
      Trouble sending? <CallOrText tone={tone} />
    </p>
  );
}

/**
 * Accessible failure message (role="alert"). `tone="dark"` is for the dark partnership panel.
 * Offers call/text on every failure the visitor cannot put right by changing an answer.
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
  const showContact = !["invalid_input", "pricing_changed"].includes(outcome.error);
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
          <CallOrText tone={tone} />
        </p>
      )}
    </div>
  );
}
