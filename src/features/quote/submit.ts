import type { QuoteEmail } from "./message";

export type SubmitResult = { ok: true; mode: "demo" | "live" } | { ok: false; error: string };

/**
 * Replaceable delivery interface. The demonstration submitter never touches the network.
 * Before launch, swap in an approved form-to-email service here (the provider's key stays
 * on the provider's side, never in this frontend). The service must send from Bob's verified
 * address and set Reply-To to payload.replyTo — the customer is never the sender.
 * Only report ok:true after the provider confirms acceptance.
 */
export interface QuoteSubmitter {
  submit(payload: QuoteEmail): Promise<SubmitResult>;
}

export const demoSubmitter: QuoteSubmitter = {
  async submit() {
    return { ok: true, mode: "demo" };
  },
};

/** Example production adapter for a form-to-email endpoint (not used while DEMO_MODE is on). */
export function endpointSubmitter(endpoint: string): QuoteSubmitter {
  return {
    async submit(payload) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            subject: payload.subject,
            message: payload.body,
            replyTo: payload.replyTo,
          }),
        });
        return res.ok ? { ok: true, mode: "live" } : { ok: false, error: `status ${res.status}` };
      } catch {
        return { ok: false, error: "network" };
      }
    },
  };
}

/** Active submitter. Keep the demo submitter until real delivery is connected and tested. */
export const quoteSubmitter: QuoteSubmitter = demoSubmitter;
