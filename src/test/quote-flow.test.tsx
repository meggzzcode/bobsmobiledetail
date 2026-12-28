import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import { hrefFor } from "@/components/site/contact";
import { business } from "@/content";
import {
  EMPTY_FORM,
  estimateDisplay,
  photoMessage,
  reconcile,
  servicePriceText,
  toPricedInput,
  toggleConcern,
  travelNote,
  validateStep,
  type QuoteForm,
} from "@/features/quote/flow";
import { VEHICLES } from "@/features/quote/options";
import { getPublicPricing, quoteView, selectableServices } from "@/features/quote/pricing-client";
import type { InquirySubmitter, SubmitOutcome } from "@/features/inquiry/submit";
import { inquirySchema, type QuoteInquiryInput } from "@/shared/inquiry";
import { computeEstimate, type PricingConfig, type TravelPolicy } from "@/shared/pricing";
import { PREVIEW_STARTING, SAMPLE_PRICES, SAMPLE_TRAVEL } from "@/shared/pricing-sample";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const base = getPublicPricing();
const withTravel = (travel: TravelPolicy) => ({
  ...base,
  config: { ...base.config, travel } as PricingConfig,
});

type Submit = InquirySubmitter["submit"];
function fake(...outcomes: SubmitOutcome[]) {
  const calls: QuoteInquiryInput[] = [];
  const submit = vi.fn(async (i: Parameters<Submit>[0]) => {
    calls.push(i as QuoteInquiryInput);
    return outcomes.shift() ?? ({ ok: true, mode: "demo" } as SubmitOutcome);
  });
  return { submitter: { submit } as InquirySubmitter, calls, submit };
}

const emailInput = () => screen.getByLabelText(/^Email/, { selector: "input[type=email]" });
const radio = (name: string | RegExp) => {
  const el = screen.queryByRole("radio", { name });
  if (el) return el;
  openMore();
  return screen.getByRole("radio", { name });
};
// The optional notes for Bob fold away once a service is chosen; open them when a test needs a chip inside.
function openMore() {
  const b = screen.queryByRole("button", { name: /Add details for Bob/ });
  if (b && b.getAttribute("aria-expanded") === "false") fireEvent.click(b);
}
const check = (name: string | RegExp) => {
  const el = screen.queryByRole("checkbox", { name });
  if (el) return el;
  openMore();
  return screen.getByRole("checkbox", { name });
};
const click = (el: HTMLElement) => fireEvent.click(el);
const cont = () => click(screen.getByRole("button", { name: /Continue/ }));
const back = () => click(screen.getByRole("button", { name: /Back/ }));
const typeInto = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });

function toStep2(
  vehicle = "SUV / Crossover",
  props: Partial<Parameters<typeof QuoteFlow>[0]> = {},
) {
  const r = render(<QuoteFlow {...props} />);
  click(radio(vehicle));
  cont();
  return r;
}
function toStep3(svc = /Interior Refresh/) {
  click(check(/Pet hair/));
  click(radio(svc));
  cont();
}
function fillStep3(pref = "Text") {
  typeInto("City", "Hiram");
  typeInto("ZIP code", "30141");
  typeInto("First name", "Sam");
  typeInto("Phone number", "(770) 555-0100");
  click(radio(pref));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("pricing display (pure)", () => {
  const services = selectableServices(base.config);
  it("shows the sample price for every vehicle x service, and personalized for Other", () => {
    for (const v of VEHICLES) {
      for (const s of services) {
        const t = servicePriceText(base.config, s, v.id);
        if (v.id === "other") expect(t).toBe("Personalized quote");
        else {
          const cents = (SAMPLE_PRICES[s.id] ?? PREVIEW_STARTING[s.id]!)[v.id as "car"];
          // A size Bob has not priced yet shows no amount at all.
          if (cents === undefined) expect(t).not.toContain("$");
          else expect(t).toBe(`$${cents / 100}`);
        }
      }
    }
  });
  it("shows only a derived starting price before a vehicle is chosen", () => {
    expect(servicePriceText(base.config, services[0]!, "")).toMatch(/^Starting at \$/);
  });
  it("labels an unpriced vehicle 'Price to be confirmed' and never 0", () => {
    const cfg: PricingConfig = {
      ...base.config,
      services: base.config.services.map((s) =>
        s.id === "exterior-shine"
          ? { ...s, prices: { car: { status: "priced", cents: 7500 } } }
          : s,
      ),
    };
    expect(servicePriceText(cfg, cfg.services[0]!, "suv")).toBe("Price to be confirmed");
  });
  it("toggleConcern keeps 'Not sure' exclusive", () => {
    expect(toggleConcern(["exterior", "stains"], "unsure")).toEqual(["unsure"]);
    expect(toggleConcern(["unsure"], "pet-hair")).toEqual(["pet-hair"]);
    expect(toggleConcern(["pet-hair"], "pet-hair")).toEqual([]);
  });
  it("travel policies: included, flat, zip zones, mileage (never a fabricated distance), confirm", () => {
    const sel = { vehicle: "car", serviceId: "exterior-shine", extraIds: [] as string[] };
    const run = (t: TravelPolicy, zip?: string) => {
      const cfg = { ...base.config, travel: t };
      const e = computeEstimate(cfg, { ...sel, ...(zip ? { zip } : {}) });
      return {
        e,
        d: estimateDisplay(e, { vehicle: "car", serviceName: "Exterior Shine", extraNames: {} }),
        cfg,
      };
    };
    const inc = run(SAMPLE_TRAVEL.included);
    expect(inc.e.totalCents).toBe(7500);
    expect(inc.d.rows.find((r) => r.key === "travel")?.value).toBe("Included");
    const flat = run(SAMPLE_TRAVEL.flat);
    expect(flat.e.totalCents).toBe(10000);
    expect(flat.d.rows.at(-1)).toMatchObject({ label: "Estimated total", value: "$100" });
    const zoneA = run(SAMPLE_TRAVEL.zip, "30101");
    expect(zoneA.e.totalCents).toBe(7500);
    const zoneB = run(SAMPLE_TRAVEL.zip, "30103");
    expect(zoneB.e.totalCents).toBe(9500);
    const out = run(SAMPLE_TRAVEL.zip, "99999");
    expect(out.e.totalCents).toBeNull();
    // Travel still to be confirmed is read AFTER the subtotal: it is not part of it.
    expect(out.d.rows.map((r) => r.label)).toEqual([
      "Exterior Shine — Car / Sedan / Coupe",
      "Estimated subtotal",
      "Travel",
    ]);
    expect(out.d.rows[1]).toMatchObject({ label: "Estimated subtotal", value: "$75" });
    expect(out.d.note).toBe(
      "Bob will confirm any travel charge and your final price before your appointment.",
    );
    const mile = run(SAMPLE_TRAVEL.mileage, "30141");
    expect(mile.e.totalCents).toBeNull();
    expect(mile.e.travel.status).toBe("to-confirm");
    expect(travelNote(mile.cfg, mile.e, true)).toMatch(/Travel charge to be confirmed/);
    expect(travelNote(mile.cfg, mile.e, true)).not.toMatch(/\d+ miles away/);
    const conf = run(SAMPLE_TRAVEL.confirm);
    expect(conf.d.rows.find((r) => r.key === "travel")?.value).toBe("To be confirmed");
  });
  it("Help me choose and Other produce no total", () => {
    const e = computeEstimate(base.config, {
      vehicle: "suv",
      serviceId: "help-me-choose",
      extraIds: [],
    });
    const d = estimateDisplay(e, { vehicle: "suv", serviceName: "Help me choose", extraNames: {} });
    expect(d.totalKind).toBe("none");
    expect(d.rows.find((r) => r.label === "Service")?.value).toBe("Personalized quote");
    const o = computeEstimate(base.config, {
      vehicle: "other",
      serviceId: "exterior-shine",
      extraIds: [],
    });
    expect(
      estimateDisplay(o, { vehicle: "other", serviceName: "Exterior Shine", extraNames: {} })
        .priced,
    ).toBe(false);
  });
  it("reconcile removes incompatible extras with a message", () => {
    const f: QuoteForm = {
      ...EMPTY_FORM,
      vehicle: "suv",
      serviceId: "exterior-shine",
      extraIds: ["sample-pet-hair"],
    };
    const r = reconcile(base.config, f);
    expect(r.form.extraIds).toEqual([]);
    expect(r.notices[0]).toMatch(/removed Pet hair removal/);
  });
  it("validation: ZIP format, email rules, phone", () => {
    const ok: QuoteForm = {
      ...EMPTY_FORM,
      city: "Hiram",
      zip: "30141",
      firstName: "Sam",
      phone: "(770) 555-0100",
      contactPreference: "text",
    };
    expect(validateStep(3, ok, base.config)).toEqual({});
    expect(validateStep(3, { ...ok, zip: "3014" }, base.config).zip).toBeTruthy();
    expect(validateStep(3, { ...ok, contactPreference: "email" }, base.config).email).toBeTruthy();
    expect(
      validateStep(3, { ...ok, contactPreference: "email", email: "a@b.co" }, base.config),
    ).toEqual({});
    expect(validateStep(3, { ...ok, email: "nope" }, base.config).email).toBeTruthy();
    expect(validateStep(3, { ...ok, date: "2020-01-01" }, base.config).date).toBeTruthy();
    expect(validateStep(3, { ...ok, phone: "12" }, base.config).phone).toBeTruthy();
  });
  it("builds an inquiry the shared schema (and so the Worker) accepts, with no placeholder email", () => {
    const form: QuoteForm = {
      ...EMPTY_FORM,
      vehicle: "truck",
      concerns: ["pet-hair"],
      serviceId: "interior-refresh",
      city: "Hiram",
      zip: "30141",
      firstName: "Sam",
      phone: "(770) 555-0100",
      contactPreference: "text",
    };
    const view = quoteView(base.config, {
      vehicle: "truck",
      serviceId: "interior-refresh",
      extraIds: [],
    });
    const input = toPricedInput(form, {
      submissionId: crypto.randomUUID(),
      pricingVersion: base.pricingVersion,
      seen: view.seen,
    });
    expect(input.email).toBe("");
    expect(inquirySchema.safeParse(input).success).toBe(true);
  });
});

describe("quote flow", () => {
  it("has three steps with visible progress and the required heading copy elsewhere", () => {
    render(<QuoteFlow />);
    const steps = within(screen.getByTestId("progress")).getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Vehicle");
  });

  it("requires a vehicle, accepts Other / Not sure", () => {
    render(<QuoteFlow />);
    cont();
    expect(screen.getByTestId("quote-error-summary")).toBeInTheDocument();
    click(radio("Other / Not sure"));
    cont();
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Service");
  });

  it("shows the vehicle-specific price on each service and updates when the vehicle changes", () => {
    toStep2("SUV / Crossover");
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$145");
    click(radio(/Interior Refresh/));
    expect(screen.getByTestId("est-service")).toHaveTextContent("$145");
    back();
    click(radio("Pickup truck"));
    cont();
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$150");
    expect(radio(/Interior Refresh/)).toBeChecked(); // choice preserved
    expect(screen.getByTestId("est-service")).toHaveTextContent("$150");
  });

  it("Other vehicles and Help me choose get a personalized quote and no total", () => {
    toStep2("Other / Not sure");
    click(radio(/Interior Refresh/));
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("Personalized quote");
    expect(screen.queryByText(/Estimated total/)).toBeNull();
    click(radio(/Help me choose/));
    expect(screen.queryByText(/Estimated (total|subtotal)/)).toBeNull();
    expect(screen.getByTestId("estimate-note")).toHaveTextContent(
      "Bob will prepare a personalized quote. No price is estimated here.",
    );
  });

  it("'Not sure' is exclusive and recommends without selecting", () => {
    toStep2();
    click(radio(/Help me choose/));
    click(check(/Pet hair/));
    expect(screen.getByTestId("recommendation")).toHaveTextContent(
      "Based on what you've selected, Interior Refresh may be a good starting point.",
    );
    expect(radio(/Interior Refresh/)).not.toBeChecked();
    click(check(/Not sure — I'd like some advice/));
    expect(check(/Pet hair/)).not.toBeChecked();
    click(check(/Exterior dirt/));
    expect(check(/Not sure — I'd like some advice/)).not.toBeChecked();
  });

  it("offers one upgrade between services with the same focus, never preselected, and not again once declined or another service is chosen", () => {
    toStep2();
    expect(screen.queryByTestId("upgrade")).toBeNull();
    click(radio(/Interior Refresh/));
    const up = screen.getByTestId("upgrade");
    expect(up).toHaveTextContent("$200");
    expect(up).toHaveTextContent("$55 more than Interior Refresh ($145)");
    expect(radio(/Thorough Clean/)).not.toBeChecked();
    click(screen.getByRole("button", { name: /No thanks/ }));
    expect(screen.queryByTestId("upgrade")).toBeNull();
    expect(radio(/Interior Refresh/)).toBeChecked(); // declining keeps the selection
    click(radio(/Exterior Shine/));
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("an exterior service is never offered an interior-focused 'more thorough option' (different scope)", () => {
    toStep2();
    click(radio(/Exterior Shine/));
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("choosing another service while the upgrade shows resolves it for good", () => {
    toStep2();
    click(radio(/Interior Refresh/));
    expect(screen.getByTestId("upgrade")).toBeInTheDocument();
    click(radio(/Exterior Shine/));
    expect(screen.queryByTestId("upgrade")).toBeNull();
    click(radio(/Interior Refresh/));
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("accepting the upgrade switches service and updates the estimate", () => {
    toStep2();
    click(radio(/Interior Refresh/));
    click(screen.getByRole("button", { name: /Choose Thorough Clean instead/ }));
    expect(radio(/Thorough Clean/)).toBeChecked();
    expect(screen.getByTestId("est-service")).toHaveTextContent("$200");
  });

  it("Exterior Shine plus pet hair: no switch is offered, the gap is explained and the selection is kept", () => {
    toStep2();
    click(check(/Pet hair/));
    click(radio(/Exterior Shine/));
    const note = screen.getByTestId("coverage-note");
    expect(note).toHaveTextContent("You mentioned pet hair.");
    expect(note).toHaveTextContent("Exterior Shine is focused on the outside");
    expect(note).toHaveTextContent("Bob can recommend the right combination");
    expect(screen.queryByTestId("upgrade")).toBeNull();
    expect(radio(/Exterior Shine/)).toBeChecked();
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull();
    // no claim when the service matches what was asked
    click(radio(/Interior Refresh/));
    expect(screen.queryByTestId("coverage-note")).toBeNull();
  });

  it("Inside and outside is never answered with an interior-focused 'good starting point'", () => {
    toStep2();
    click(radio(/Help me choose/));
    click(check(/Inside and outside/));
    const rec = screen.getByTestId("recommendation");
    // Express Detail covers inside and out, so it is now the honest suggestion.
    expect(rec).toHaveTextContent("Express Detail");
    expect(rec).not.toHaveTextContent("Thorough Clean");
  });

  it("concerns: Inside and outside replaces the general interior/exterior chips; narrowing removes it", () => {
    toStep2();
    click(check(/Dirty interior/));
    click(check(/Pet hair/));
    click(check(/Inside and outside/));
    expect(check(/Dirty interior/)).not.toBeChecked();
    expect(check(/Pet hair/)).toBeChecked(); // specific answers are kept
    click(check(/Exterior dirt/));
    expect(check(/Inside and outside/)).not.toBeChecked();
    expect(check(/Exterior dirt/)).toBeChecked();
    // no concern, in any combination, adds anything to the estimate
    click(radio(/Interior Refresh/));
    expect(screen.getByTestId("est-service")).toHaveTextContent("$145");
    expect(screen.queryByTestId("est-extra:sample-pet-hair")).toBeNull();
  });

  it("extras: none preselected, price shown first, removed with a visible message when incompatible", () => {
    toStep2();
    click(radio(/Thorough Clean/));
    const extra = check(/Pet hair removal/);
    expect(extra).not.toBeChecked();
    expect(screen.getByTestId("extras")).toHaveTextContent("+$40");
    click(extra);
    expect(screen.getByTestId("est-extra:sample-pet-hair")).toHaveTextContent("+$40");
    expect(screen.getByTestId("est-total")).toHaveTextContent("$240"); // incl. unknown travel => subtotal
    click(radio(/Exterior Shine/));
    expect(screen.getByTestId("quote-notices")).toHaveTextContent(/removed Pet hair removal/);
    expect(screen.queryByText(/\+\$40$/)).toBeNull();
    expect(screen.queryByTestId("est-extra:sample-pet-hair")).toBeNull();
  });

  it("omits the extras section when no extra is compatible", () => {
    toStep2();
    click(radio(/Help me choose/));
    expect(screen.queryByTestId("extras")).toBeNull();
  });

  it("interest checkboxes start unchecked and do not change the estimate", () => {
    toStep2();
    click(radio(/Interior Refresh/));
    const before = screen.getByTestId("estimate-lines").textContent;
    expect(check(/Another vehicle needs cleaning/)).not.toBeChecked();
    expect(check(/Regular maintenance visits/)).not.toBeChecked();
    click(check(/Another vehicle needs cleaning/));
    click(check(/Regular maintenance visits/));
    expect(screen.getByTestId("estimate-lines").textContent).toBe(before);
  });

  it("preselects a service from a link without forcing it, and allows changing it", () => {
    toStep2("SUV / Crossover", { initialService: "thorough-clean", initialConcern: "pet-hair" });
    expect(radio(/Thorough Clean/)).toBeChecked();
    expect(check(/^Pet hair$/)).toBeChecked();
    click(radio(/Exterior Shine/));
    expect(radio(/Exterior Shine/)).toBeChecked();
  });

  it("ignores an unknown service id from the address", () => {
    toStep2("SUV / Crossover", { initialService: "nope" });
    for (const r of screen.getAllByRole("radio", { name: /Exterior|Interior|Thorough|Help/ }))
      expect(r).not.toBeChecked();
  });

  it("step 2 needs a concern and a service", () => {
    toStep2();
    cont();
    expect(screen.getByTestId("quote-error-summary")).toHaveTextContent(/What needs attention/);
    expect(screen.getByTestId("quote-error-summary")).toHaveTextContent(/Service/);
  });

  it("step 3: ZIP numeric, no email needed for text/call, required for email", () => {
    toStep2();
    toStep3();
    const zip = screen.getByLabelText(/^ZIP code/);
    expect(zip).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText(/^Phone number/)).toHaveAttribute("type", "tel");
    fillStep3("Text");
    // Text/Call: the email is collapsed behind "Add an email (optional)" and never required.
    expect(screen.queryByLabelText(/^Email/, { selector: "input[type=email]" })).toBeNull();
    click(screen.getByRole("button", { name: "Add an email (optional)" }));
    expect(emailInput()).not.toBeRequired();
    click(radio("Email"));
    click(screen.getByRole("button", { name: "Send my quote request" }));
    expect(screen.getByTestId("quote-error-summary")).toHaveTextContent(/Email/);
    expect(emailInput()).toHaveAttribute("aria-invalid", "true");
    expect(emailInput().getAttribute("aria-describedby")).toMatch(/email-err/);
  });

  it("shows travel text from the policy (mileage is never a fabricated distance)", () => {
    const r = render(<QuoteFlow pricing={withTravel(SAMPLE_TRAVEL.mileage)} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    typeInto("ZIP code", "30141");
    expect(screen.getByTestId("travel-note")).toHaveTextContent(/Travel charge to be confirmed/);
    expect(screen.getByTestId("est-travel")).toHaveTextContent("To be confirmed");
    r.unmount();
    render(<QuoteFlow pricing={withTravel(SAMPLE_TRAVEL.flat)} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    expect(screen.getByTestId("est-total")).toHaveTextContent("$170");
  });

  it("sends the request once, with the compact summary in step 3 and no fourth step", async () => {
    const { submitter, calls, submit } = fake();
    render(<QuoteFlow submitter={submitter} partnerRef="ABCDEFGHJK" />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    const sum = screen.getByTestId("final-summary");
    expect(sum).toHaveTextContent("SUV / Crossover");
    expect(sum).toHaveTextContent("Interior Refresh");
    expect(sum).toHaveTextContent("Hiram 30141");
    expect(sum).toHaveTextContent("Estimated subtotal");
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
    const btn = screen.getByRole("button", { name: "Send my quote request" });
    fireEvent.submit(btn.closest("form")!);
    fireEvent.submit(btn.closest("form")!);
    await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
    expect(submit).toHaveBeenCalledTimes(1);
    expect(calls[0]).toMatchObject({
      serviceId: "interior-refresh",
      city: "Hiram",
      zip: "30141",
      contactPreference: "text",
      email: "",
      partnerRef: "ABCDEFGHJK",
    });
    expect(calls[0]!.pricingVersion).toBe(base.pricingVersion);
    expect(calls[0]!.estimateSeen).toEqual({ subtotalCents: 14500, totalCents: null });
  });

  it("progress shows completed, current and remaining steps accurately", () => {
    toStep2();
    const items = within(screen.getByTestId("progress")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("done, go back to edit");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[2]).not.toHaveAttribute("aria-current");
    expect(within(items[2]!).queryByRole("button")).toBeNull();
    click(within(items[0]!).getByRole("button"));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Vehicle");
  });

  it("reports the step to the page shell so only step 1 shows the full heading", () => {
    const seen: number[] = [];
    render(<QuoteFlow onStepChange={(s) => seen.push(s)} />);
    click(radio("SUV / Crossover"));
    cont();
    expect(seen).toEqual([2]);
    back();
    expect(seen).toEqual([2, 1]);
  });

  it("step 3: appointment is collapsed and optional, so a flexible customer needs no interaction", async () => {
    const { submitter, calls } = fake();
    render(<QuoteFlow submitter={submitter} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    const when = screen.getByRole("button", { name: /When works for you/ });
    expect(when).toHaveAttribute("aria-expanded", "false");
    expect(when).toHaveTextContent("Flexible");
    expect(screen.queryByLabelText(/^Preferred date/)).toBeNull();
    click(screen.getByRole("button", { name: "Send my quote request" }));
    await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
    expect(calls[0]).toMatchObject({ date: "", time: "" });
  });

  it("step 3: a bad appointment date opens the section and is reported on the field", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    click(screen.getByRole("button", { name: /When works for you/ }));
    fireEvent.change(screen.getByLabelText(/^Preferred date/), { target: { value: "2020-01-01" } });
    click(screen.getByRole("button", { name: "Send my quote request" }));
    expect(screen.getByLabelText(/^Preferred date/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: /When works for you/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("choosing Email reveals and requires the email; Text hides it again but keeps what was typed", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Email");
    expect(emailInput()).toBeInTheDocument();
    fireEvent.change(emailInput(), { target: { value: "sam@example.com" } });
    click(radio("Text"));
    click(screen.getByRole("button", { name: "Send my quote request" }));
    expect(screen.queryByTestId("quote-error-summary")).toBeNull();
  });

  it("summary Edit returns to the right step, keeps every unrelated answer and goes straight back to the summary", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    typeInto("Make and model", "Ford Escape");
    cont();
    toStep3();
    fillStep3("Text");
    click(screen.getByRole("button", { name: "Edit vehicle" }));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Vehicle");
    // Make/model typed earlier never decides the pricing category: the choice made here does.
    expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford Escape");
    click(radio("Pickup truck"));
    expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford Escape");
    expect(screen.queryByRole("button", { name: /^Continue/ })).toBeNull();
    click(screen.getByTestId("return-to-summary"));
    // Back on the summary after ONE tap: steps 2 is not repeated, nothing was asked again.
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Contact");
    expect(screen.getByLabelText(/^City/)).toHaveValue("Hiram");
    expect(screen.getByLabelText(/^First name/)).toHaveValue("Sam");
    expect(screen.getByTestId("summary-estimate")).toHaveTextContent("$150");
    expect(screen.getByTestId("final-summary")).toHaveTextContent("Pickup truck");
    expect(screen.getByTestId("final-summary")).toHaveTextContent("Ford Escape");
    expect(screen.getByTestId("final-summary")).toHaveTextContent("Interior Refresh");
    click(screen.getByRole("button", { name: "Edit service" }));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Service");
    expect(radio(/Interior Refresh/)).toBeChecked();
    expect(check(/^Pet hair$/)).toBeChecked();
  });

  it("'Back to summary' never sends the request (the button that replaces it is a different element)", () => {
    const { submitter, submit } = fake();
    render(<QuoteFlow submitter={submitter} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    click(screen.getByRole("button", { name: "Edit vehicle" }));
    const back = screen.getByTestId("return-to-summary");
    click(back);
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Contact");
    // The button now on screen is the Send button, a new element: a tap on Back must not have reached it.
    expect(screen.getByRole("button", { name: /Send my quote request/ })).not.toBe(back);
    expect(submit).not.toHaveBeenCalled();
  });

  it("editing the service from the summary changes the estimate, then returns in one tap", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Call");
    click(screen.getByRole("button", { name: "Edit service" }));
    click(radio(/Exterior Shine/));
    click(screen.getByTestId("return-to-summary"));
    expect(screen.getByTestId("summary-estimate")).toHaveTextContent("$85");
    expect(screen.getByTestId("summary-estimate")).not.toHaveTextContent("$145");
    expect(radio("Call")).toBeChecked();
  });

  it("a new vehicle that makes the chosen service unavailable explains it and returns to the service, not the start", () => {
    // Fictional: this service is not offered for pickups.
    const cfg: PricingConfig = {
      ...base.config,
      services: base.config.services.map((s) =>
        s.id === "interior-refresh"
          ? { ...s, prices: { ...s.prices, truck: { status: "unavailable" } } }
          : s,
      ),
    };
    render(<QuoteFlow pricing={{ ...base, config: cfg }} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    click(screen.getByRole("button", { name: "Edit vehicle" }));
    click(radio("Pickup truck"));
    click(screen.getByTestId("return-to-summary"));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Service");
    expect(screen.getByTestId("quote-notices")).toHaveTextContent(
      "Interior Refresh isn't offered for this vehicle, so it was cleared.",
    );
    expect(check(/^Pet hair$/)).toBeChecked(); // the concern is kept
    click(radio(/Exterior Shine/));
    click(screen.getByTestId("return-to-summary"));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Contact");
    expect(screen.getByLabelText(/^City/)).toHaveValue("Hiram");
    expect(screen.getByTestId("final-summary")).toHaveTextContent("Exterior Shine");
  });

  it("an extra that no longer applies after editing the service is removed with a visible message on the summary", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    click(check(/Pet hair/));
    click(radio(/Thorough Clean/));
    click(check(/Pet hair removal/));
    cont();
    fillStep3("Text");
    expect(screen.getByTestId("summary-estimate")).toHaveTextContent("+$40");
    click(screen.getByRole("button", { name: "Edit service" }));
    click(radio(/Exterior Shine/));
    click(screen.getByTestId("return-to-summary"));
    expect(screen.getByTestId("quote-notices")).toHaveTextContent(/removed Pet hair removal/);
    expect(screen.getByTestId("summary-estimate")).not.toHaveTextContent("+$40");
  });

  it("editing from the summary with an invalid answer shows the error and stays on that step", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    click(screen.getByRole("button", { name: "Edit service" }));
    click(radio(/Help me choose/)); // now the concerns are needed to recommend
    click(check(/^Pet hair$/)); // unchecks the only concern
    click(screen.getByTestId("return-to-summary"));
    expect(screen.getByTestId("step-heading")).toHaveTextContent("Service");
    expect(screen.getByTestId("quote-error-summary")).toBeInTheDocument();
  });

  it("summary separates the website estimate from Bob's final price and never shows a subtotal as a total", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    const est = screen.getByTestId("summary-estimate");
    expect(est).toHaveTextContent("Website estimate");
    expect(est).toHaveTextContent("Estimated subtotal");
    expect(est).not.toHaveTextContent("Estimated total");
    expect(est).toHaveTextContent("Travel");
    expect(est).toHaveTextContent("To be confirmed");
    expect(est).toHaveTextContent(
      "Bob will confirm any travel charge and your final price before your appointment.",
    );
    expect(est).not.toHaveTextContent("Not a final total");
  });

  it("the recommendation appears with Help me choose, never chooses by itself, and its button chooses", () => {
    toStep2();
    click(radio(/Help me choose/));
    click(check(/Exterior dirt/));
    expect(screen.getByTestId("recommendation")).toBeInTheDocument();
    expect(radio(/Exterior Shine/)).not.toBeChecked();
    click(screen.getByRole("button", { name: "Choose Exterior Shine" }));
    expect(radio(/Exterior Shine/)).toBeChecked();
    expect(screen.queryByTestId("recommendation")).toBeNull();
    click(radio(/Thorough Clean/));
    expect(radio(/Thorough Clean/)).toBeChecked();
  });

  it("an inactive extra is never offered and a hidden service cannot be chosen", () => {
    const cfg: PricingConfig = {
      ...base.config,
      extras: base.config.extras.map((e) => ({ ...e, active: false })),
      services: base.config.services.map((s) =>
        s.id === "exterior-shine" ? { ...s, visible: false } : s,
      ),
    };
    toStep2("SUV / Crossover", { pricing: { ...base, config: cfg } });
    expect(screen.queryByRole("radio", { name: /Exterior Shine/ })).toBeNull();
    click(radio(/Interior Refresh/));
    expect(screen.queryByTestId("extras")).toBeNull();
  });

  it("the live estimate under the choices names the service, the vehicle price and travel still to confirm", () => {
    toStep2();
    click(radio(/Interior Refresh/));
    const panel = screen.getByTestId("estimate-panel");
    expect(panel).toHaveTextContent("Interior Refresh");
    expect(panel).toHaveTextContent("$145");
    expect(panel).toHaveTextContent("Travel");
    expect(panel).toHaveTextContent("To be confirmed");
    expect(panel).toHaveTextContent("Estimated subtotal");
    expect(panel).toHaveTextContent("Bob will confirm any travel charge and your final price");
  });

  it("keeps every answer and reuses the submission id when a send fails", async () => {
    const { submitter, calls } = fake({ ok: false, error: "network" }, { ok: true, mode: "demo" });
    render(<QuoteFlow submitter={submitter} />);
    click(radio("Large SUV / Van"));
    typeInto("Make and model", "Ford Transit");
    cont();
    toStep3();
    fillStep3("Call");
    fireEvent.submit(document.getElementById("quote-form")!);
    await waitFor(() => expect(screen.getByTestId("submit-error")).toBeInTheDocument());
    expect(screen.getByLabelText(/^City/)).toHaveValue("Hiram");
    expect(screen.getByLabelText(/^First name/)).toHaveValue("Sam");
    expect(radio("Call")).toBeChecked();
    // answers survive going back and forward
    back();
    expect(radio(/Interior Refresh/)).toBeChecked();
    back();
    expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford Transit");
    cont();
    cont();
    expect(screen.getByLabelText(/^Phone number/)).toHaveValue("(770) 555-0100");
    fireEvent.submit(document.getElementById("quote-form")!);
    await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
    expect(calls).toHaveLength(2);
    expect(calls[1]!.submissionId).toBe(calls[0]!.submissionId);
  });

  it("pricing_changed: nothing is shown as sent, the updated estimate must be reviewed, then resend with the same id", async () => {
    const e = computeEstimate(base.config, {
      vehicle: "suv",
      serviceId: "interior-refresh",
      extraIds: [],
    });
    const changed = {
      ...e,
      serviceCents: 15500,
      subtotalCents: 15500,
      lines: e.lines.map((l) => (l.kind === "service" ? { ...l, cents: 15500 } : l)),
    };
    const { submitter, calls } = fake(
      {
        ok: false,
        error: "pricing_changed",
        pricing: {
          pricingVersion: "p1-0123456789abcd",
          estimate: changed,
          removedExtras: [],
          problems: [],
        },
      },
      { ok: true, mode: "demo" },
    );
    render(<QuoteFlow submitter={submitter} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3();
    const send = () => screen.getByRole("button", { name: "Send my quote request" });
    fireEvent.submit(send().closest("form")!);
    await waitFor(() => expect(screen.getByTestId("pricing-changed")).toBeInTheDocument());
    expect(screen.queryByTestId("quote-success")).toBeNull();
    expect(
      within(screen.getByTestId("final-summary")).getByTestId("est-service"),
    ).toHaveTextContent("$155");
    expect(send()).toBeDisabled();
    click(screen.getByRole("button", { name: /reviewed the updated estimate/ }));
    expect(send()).toBeEnabled();
    fireEvent.submit(send().closest("form")!);
    await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
    expect(calls[1]!.submissionId).toBe(calls[0]!.submissionId);
    expect(calls[1]!.pricingVersion).toBe("p1-0123456789abcd");
    expect(calls[1]!.estimateSeen).toEqual({ subtotalCents: 15500, totalCents: null });
  });

  it("a closed form never shows success and offers call/text", async () => {
    const { submitter } = fake({ ok: false, error: "submissions_disabled" });
    render(<QuoteFlow submitter={submitter} />);
    click(radio("Car / Sedan / Coupe"));
    cont();
    toStep3();
    fillStep3();
    fireEvent.submit(document.getElementById("quote-form")!);
    await waitFor(() =>
      expect(screen.getByTestId("submit-error")).toHaveAttribute(
        "data-code",
        "submissions_disabled",
      ),
    );
    expect(screen.queryByTestId("quote-success")).toBeNull();
    expect(screen.getByRole("button", { name: "Send my quote request" })).toBeDisabled();
  });

  describe("server invalid_input", () => {
    const sendForm = () => fireEvent.submit(document.getElementById("quote-form")!);
    const refuse = (...fields: string[]): SubmitOutcome => ({
      ok: false,
      error: "invalid_input",
      fields,
    });
    async function toRefusal(...fields: string[]) {
      const f = fake(refuse(...fields), { ok: true, mode: "demo" });
      render(<QuoteFlow submitter={f.submitter} />);
      click(radio("SUV / Crossover"));
      typeInto("Make and model", "Ford Escape");
      cont();
      click(radio("Everyday use"));
      toStep3();
      fillStep3("Text");
      sendForm();
      await waitFor(() => expect(screen.getByTestId("quote-error-summary")).toBeInTheDocument());
      return f;
    }

    it.each([
      ["vehicle", 1, "Vehicle", () => document.querySelector("input[name=vehicle]")],
      ["makeModel", 1, "Vehicle", () => document.getElementById("make-model")],
      ["concerns", 2, "Service", () => document.querySelector("input[name=concerns]")],
      ["serviceId", 2, "Service", () => document.querySelector("input[name=service]")],
      ["conditionChoice", 2, "Service", () => document.querySelector("input[name=condition]")],
      ["recurring", 2, "Service", () => document.querySelector("input[name=additionalVehicle]")],
      ["zip", 3, "Contact", () => document.getElementById("zip")],
      ["notes", 3, "Contact", () => document.getElementById("notes")],
      ["time", 3, "Contact", () => document.querySelector("input[name=time]")],
    ] as const)(
      "%s: goes to step %i, renders the input, focuses it, keeps every other answer",
      async (name, _step, heading, input) => {
        await toRefusal(name);
        expect(screen.getByTestId("step-heading")).toHaveTextContent(heading);
        const el = input() as HTMLElement | null;
        expect(el).not.toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(el));
        expect(screen.getByTestId("quote-error-summary")).not.toHaveTextContent(
          /check this answer/i,
        );
        // the refused answer is explained next to its input (aria-describedby points at visible text)
        const group = (el as HTMLElement).closest("[aria-describedby]") ?? el!;
        const ids = (group.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
        expect(ids.some((id) => /-err$/.test(id) && document.getElementById(id))).toBe(true);
      },
    );

    it("keeps vehicle, concerns, condition, service, ZIP and contact while showing the refusal", async () => {
      await toRefusal("vehicle");
      expect(radio("SUV / Crossover")).toBeChecked();
      expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford Escape");
      cont();
      expect(check(/^Pet hair$/)).toBeChecked();
      expect(radio("Everyday use")).toBeChecked();
      expect(radio(/Interior Refresh/)).toBeChecked();
      cont();
      expect(screen.getByLabelText(/^ZIP code/)).toHaveValue("30141");
      expect(screen.getByLabelText(/^First name/)).toHaveValue("Sam");
      expect(radio("Text")).toBeChecked();
    });

    it("an unmapped field still gives a specific message at the last step, focused", async () => {
      await toRefusal("somethingNew");
      expect(screen.getByTestId("step-heading")).toHaveTextContent("Contact");
      const s = screen.getByTestId("quote-error-summary");
      expect(s).toHaveTextContent(/Your request: We couldn't check part of this request/);
      await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("request-error")));
    });

    it("earliest step wins; the later-step refusal survives going forward; fixing and retrying sends once, same id", async () => {
      const f = await toRefusal("zip", "vehicle", "notes");
      expect(screen.getByTestId("step-heading")).toHaveTextContent("Vehicle");
      const links = within(screen.getByTestId("quote-error-summary")).getAllByRole("link");
      expect(links.map((l) => l.textContent)).toEqual([
        expect.stringMatching(/^Vehicle type:/),
        expect.stringMatching(/^ZIP code:/),
        expect.stringMatching(/^Notes:/),
      ]);
      click(radio("Car / Sedan / Coupe")); // correcting clears just that error
      expect(screen.getByTestId("quote-error-summary")).not.toHaveTextContent(/Vehicle type/);
      cont();
      expect(screen.getByTestId("quote-error-summary")).toHaveTextContent(/ZIP code/);
      cont();
      expect(screen.getByLabelText(/^ZIP code/)).toHaveValue("30141");
      typeInto("ZIP code", "30132");
      sendForm();
      await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
      expect(f.submit).toHaveBeenCalledTimes(2);
      expect(f.calls[1]!.submissionId).toBe(f.calls[0]!.submissionId);
      expect(f.calls[1]!.zip).toBe("30132");
    });

    it("the estimate is unchanged by a refusal", async () => {
      const f = fake(refuse("zip"), { ok: true, mode: "demo" });
      render(<QuoteFlow submitter={f.submitter} />);
      click(radio("SUV / Crossover"));
      cont();
      toStep3();
      fillStep3("Text");
      const before = screen.getByTestId("final-summary").textContent;
      sendForm();
      await waitFor(() => expect(screen.getByTestId("quote-error-summary")).toBeInTheDocument());
      expect(screen.getByTestId("final-summary").textContent).toBe(before);
      expect(screen.queryByTestId("pricing-changed")).toBeNull();
      sendForm();
      await waitFor(() => expect(screen.getByTestId("quote-success")).toBeInTheDocument());
      expect(f.calls[1]!.estimateSeen).toEqual(f.calls[0]!.estimateSeen);
      expect(f.calls[1]!.pricingVersion).toBe(f.calls[0]!.pricingVersion);
    });
  });

  /* Duplicate-inquiry safety: a lost answer, repeated taps, an edited resend, a deliberate second request. */
  describe("uncertain result and duplicate protection", () => {
    const sendForm = () => fireEvent.submit(document.getElementById("quote-form")!);
    async function toSend(f: ReturnType<typeof fake>) {
      render(<QuoteFlow submitter={f.submitter} />);
      click(radio("SUV / Crossover"));
      cont();
      toStep3();
      fillStep3("Text");
    }

    it("a lost answer keeps the id: the unchanged resend is the same request and shows the original reference", async () => {
      const f = fake(
        { ok: false, error: "network" },
        { ok: true, mode: "live", reference: "Q-ORIGINAL" },
      );
      await toSend(f);
      sendForm();
      const err = await screen.findByTestId("submit-error");
      expect(err).toHaveTextContent(/may already have reached Bob/);
      expect(err).toHaveTextContent(/will not be sent twice/);
      sendForm();
      expect(await screen.findByTestId("quote-success")).toHaveTextContent("Q-ORIGINAL");
      expect(f.calls[1]!.submissionId).toBe(f.calls[0]!.submissionId);
      expect(f.calls[1]).toEqual(f.calls[0]);
    });

    it("repeated taps while a send is in flight send exactly one request", async () => {
      let release: (o: SubmitOutcome) => void = () => {};
      const submit = vi.fn(
        () =>
          new Promise<SubmitOutcome>((r) => {
            release = r;
          }),
      );
      render(<QuoteFlow submitter={{ submit } as InquirySubmitter} />);
      click(radio("SUV / Crossover"));
      cont();
      toStep3();
      fillStep3("Text");
      sendForm();
      sendForm();
      sendForm();
      expect(submit).toHaveBeenCalledTimes(1);
      await act(async () => release({ ok: true, mode: "live", reference: "Q-ONCE2345" }));
      expect(await screen.findByTestId("quote-success")).toHaveTextContent("Q-ONCE2345");
      expect(submit).toHaveBeenCalledTimes(1);
    });

    it("an edited resend after a lost answer is a decision, never a silent second request", async () => {
      const f = fake({ ok: false, error: "network" }, { ok: false, error: "conflict" });
      await toSend(f);
      sendForm();
      await screen.findByTestId("submit-error");
      fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "Samuel" } });
      sendForm();
      const panel = await screen.findByTestId("earlier-request");
      expect(panel).toHaveTextContent("already received an earlier version");
      expect(panel).not.toHaveTextContent(/Q-[A-Z0-9]{8}/); // the server reveals nothing on a conflict
      expect(f.calls).toHaveLength(2);
      expect(f.calls[1]!.submissionId).toBe(f.calls[0]!.submissionId);
      // Nothing more is sent until the customer chooses, and every answer is still here.
      expect(screen.getByLabelText(/^First name/)).toHaveValue("Samuel");
      expect(f.submit).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId("quote-success")).toBeNull();
    });

    it("keeping the earlier request replays the ORIGINAL answers under the same id and acknowledges that request", async () => {
      const f = fake(
        { ok: false, error: "network" },
        { ok: false, error: "conflict" },
        { ok: true, mode: "live", reference: "Q-EARLIER2" },
      );
      await toSend(f);
      sendForm();
      await screen.findByTestId("submit-error");
      fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "Samuel" } });
      sendForm();
      await screen.findByTestId("earlier-request");
      click(screen.getByTestId("keep-earlier"));
      const ok = await screen.findByTestId("quote-success");
      expect(ok).toHaveTextContent("Q-EARLIER2");
      expect(ok).toHaveTextContent(/Thanks, .+! Your quote request has been received\./);
      expect(f.calls).toHaveLength(3);
      expect(f.calls[2]).toEqual(f.calls[0]); // the same request, byte for byte: the server's replay, not a new record
      expect(f.calls[2]!.firstName).toBe("Sam");
    });

    it("if recovering the earlier reference fails, the customer is told and can try again; nothing is lost", async () => {
      const f = fake(
        { ok: false, error: "network" },
        { ok: false, error: "conflict" },
        { ok: false, error: "network" },
      );
      await toSend(f);
      sendForm();
      await screen.findByTestId("submit-error");
      fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "Samuel" } });
      sendForm();
      await screen.findByTestId("earlier-request");
      click(screen.getByTestId("keep-earlier"));
      expect(await screen.findByTestId("submit-error")).toHaveTextContent(/lost the connection/);
      expect(screen.queryByTestId("quote-success")).toBeNull();
      expect(screen.getByLabelText(/^First name/)).toHaveValue("Samuel");
    });

    it("sending the changes as a new request is deliberate: a fresh id, and both requests are stated", async () => {
      const f = fake(
        { ok: false, error: "network" },
        { ok: false, error: "conflict" },
        { ok: true, mode: "live", reference: "Q-SECOND234" },
      );
      await toSend(f);
      sendForm();
      await screen.findByTestId("submit-error");
      fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "Samuel" } });
      sendForm();
      await screen.findByTestId("earlier-request");
      click(screen.getByTestId("send-as-new"));
      expect(screen.getByTestId("separate-request")).toHaveTextContent(/separate request/);
      expect(f.submit).toHaveBeenCalledTimes(2);
      sendForm();
      expect(await screen.findByTestId("quote-success")).toHaveTextContent("Q-SECOND234");
      expect(f.calls[2]!.submissionId).not.toBe(f.calls[0]!.submissionId);
      expect(f.calls[2]!.firstName).toBe("Samuel");
    });

    it("starting a new request after success uses a new id", async () => {
      const f = fake(
        { ok: true, mode: "live", reference: "Q-FIRST2345" },
        { ok: true, mode: "live", reference: "Q-SECOND234" },
      );
      await toSend(f);
      sendForm();
      await screen.findByTestId("quote-success");
      click(screen.getByRole("button", { name: /Start a new request/ }));
      click(radio("Car / Sedan / Coupe"));
      cont();
      toStep3();
      fillStep3("Call");
      sendForm();
      expect(await screen.findByTestId("quote-success")).toHaveTextContent("Q-SECOND234");
      expect(f.calls[1]!.submissionId).not.toBe(f.calls[0]!.submissionId);
    });

    it("keeps the id in memory only: no browser storage holds it", async () => {
      const f = fake({ ok: false, error: "network" });
      await toSend(f);
      sendForm();
      await screen.findByTestId("submit-error");
      const id = f.calls[0]!.submissionId;
      expect(JSON.stringify({ ...window.localStorage })).not.toContain(id);
      expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(id);
    });
  });

  it("success: first name, reference, details, next steps, honest wording, text-Bob message", async () => {
    const { submitter } = fake({ ok: true, mode: "live", reference: "Q-ABCD2345" });
    render(<QuoteFlow submitter={submitter} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3("Text");
    fireEvent.submit(document.getElementById("quote-form")!);
    const ok = await screen.findByTestId("quote-success");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      /^Thanks, .+! Your quote request has been received\.$/,
    );
    expect(ok).toHaveTextContent(
      "He contacts you to confirm the details, the final price and a time that suits you.",
    );
    expect(ok).toHaveTextContent("This is a quote request, not a confirmed booking.");
    expect(ok).toHaveTextContent("Q-ABCD2345");
    expect(ok).toHaveTextContent("SUV / Crossover");
    expect(ok).toHaveTextContent("Interior Refresh");
    expect(ok).toHaveTextContent("Hiram 30141");
    expect(ok.textContent).not.toMatch(
      /email (was )?sent|text (was )?sent|confirmed appointment|your appointment is confirmed/i,
    );
    expect(screen.queryByTestId("photo-message")).toBeNull(); // collapsed by default
    click(screen.getByRole("button", { name: "Show message" }));
    expect(screen.getByTestId("photo-message")).toHaveTextContent(
      /Here are some photos of my .* for quote request Q-ABCD2345\./,
    );
    expect(screen.getByRole("button", { name: "Text Bob photos" })).toBeInTheDocument();
    // desktop-only scannable version of the same filled-in text (hidden below the lg breakpoint by CSS)
    const qr = screen.getByTestId("text-qr");
    expect(qr.querySelector("svg[role='img']")).not.toBeNull();
    expect(qr).toHaveTextContent(/Scan this with your phone/);
  });

  it("text-Bob link uses the business phone and the reference", () => {
    const href = hrefFor("text", photoMessage("Q-ABCD2345"));
    expect(href.startsWith("sms:+")).toBe(true);
    expect(href).toContain(encodeURIComponent("quote request Q-ABCD2345"));
    expect(href).toContain(business.phoneE164.replace(/\D/g, "").slice(-10));
  });

  it("keeps personal details out of the URL and browser storage", async () => {
    const { submitter } = fake();
    const url = window.location.href;
    render(<QuoteFlow submitter={submitter} />);
    click(radio("SUV / Crossover"));
    cont();
    toStep3();
    fillStep3();
    fireEvent.submit(document.getElementById("quote-form")!);
    await screen.findByTestId("quote-success");
    expect(window.location.href).toBe(url);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("announces estimate changes politely through one debounced live region", () => {
    vi.useFakeTimers();
    try {
      toStep2();
      click(radio(/Interior Refresh/));
      const live = screen.getByTestId("estimate-live");
      expect(live).toHaveTextContent("");
      act(() => {
        vi.advanceTimersByTime(800);
      });
      expect(live).toHaveTextContent(/Estimated subtotal \$145/);
      expect(document.querySelectorAll("[aria-live]").length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
