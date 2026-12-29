import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import {
  EMPTY_FORM,
  estimateDisplay,
  serverFieldErrors,
  toPricedInput,
  validateStep,
  type QuoteForm,
} from "@/features/quote/flow";
import { VEHICLES, vehicleExamples } from "@/features/quote/options";
import { getPublicPricing } from "@/features/quote/pricing-client";
import type { InquirySubmitter, SubmitOutcome } from "@/features/inquiry/submit";
import { inquirySchema, isValidPhone as serverPhone } from "@/shared/inquiry";
import { computeEstimate, type PricingConfig, type TravelPolicy } from "@/shared/pricing";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const base = getPublicPricing();
const click = (el: HTMLElement) => fireEvent.click(el);
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
const check = (name: string | RegExp) => screen.getByRole("checkbox", { name });
const cont = () => click(screen.getByRole("button", { name: /Continue/ }));
const typeInto = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const stepThree: QuoteForm = {
  ...EMPTY_FORM,
  street: "12 Sample St",
  city: "Hiram",
  zip: "30141",
  firstName: "Sam",
  lastName: "Lee",
  phone: "(770) 555-0100",
  contactPreference: "text",
};

describe("phone and email rules are the server's own (client and Worker cannot disagree)", () => {
  const formats = [
    "(770) 555-0100",
    "770-555-0100",
    "770.555.0100",
    "770 555 0100",
    "7705550100",
    "+1 770 555 0100",
    "1-770-555-0100",
    "  (770) 555-0100  ",
  ];
  const bad = [
    "",
    "abc",
    "770555010",
    "77055501000",
    "21234567890",
    "770-555-0100 ext 5",
    "(770) 555-01OO",
  ];
  it.each(formats)("accepts %j in the form and in the Worker's schema", (phone) => {
    expect(validateStep(3, { ...stepThree, phone }, base.config).phone).toBeUndefined();
    expect(serverPhone(phone)).toBe(true);
    const r = inquirySchema.safeParse({
      kind: "quote",
      submissionId: crypto.randomUUID(),
      firstName: "Sam",
      phone,
      vehicle: "suv",
      concerns: ["interior"],
      city: "Hiram",
      zip: "30141",
      contactPreference: "text",
    });
    expect(r.success).toBe(true);
  });
  it.each(bad)("refuses %j in both places, with an accurate message", (phone) => {
    const e = validateStep(3, { ...stepThree, phone }, base.config).phone;
    expect(!!e).toBe(true);
    expect(serverPhone(phone)).toBe(false);
    if (phone.trim()) expect(e).toMatch(/10-digit phone number/);
    else expect(e).toBe("Enter your phone number.");
  });
  it("a value the server refused but this form accepts is never described as the wrong format", () => {
    const e = serverFieldErrors(["phone", "zip", "email"], {
      phone: "(770) 555-0100",
      zip: "30141",
      email: "sam@example.com",
    });
    expect(e.phone).toBe("We couldn't use this phone number. Please check it and enter it again.");
    expect(e.zip).toMatch(/couldn't use this ZIP/);
    expect(e.email).toMatch(/couldn't use this email/);
    expect(e.phone).not.toMatch(/10-digit/);
    // when the value really is wrong the specific, helpful format hint stays
    const w = serverFieldErrors(["phone"], { phone: "12", zip: "30141", email: "" });
    expect(w.phone).toMatch(/10-digit phone number, like/);
    expect(serverFieldErrors(["phone"]).phone).toMatch(/10-digit phone number/);
  });
});

describe("estimate wording follows the real calculation state", () => {
  const sel = { vehicle: "suv", serviceId: "interior-refresh", extraIds: [] as string[] };
  const show = (travel: TravelPolicy, extraSel: Partial<typeof sel> & { zip?: string } = {}) => {
    const cfg = { ...base.config, travel } as PricingConfig;
    const e = computeEstimate(cfg, { ...sel, ...extraSel });
    return estimateDisplay(e, {
      vehicle: "suv",
      serviceName: "Interior Refresh",
      extraNames: { "sample-pet-hair": "Pet hair removal" },
    });
  };
  it("known service with unknown travel: a subtotal, travel to be confirmed, and Bob confirms both", () => {
    const d = show({ kind: "confirm" });
    expect(d.totalKind).toBe("subtotal");
    expect(d.rows.map((r) => `${r.label}: ${r.value}`)).toEqual([
      "Interior Refresh — SUV / Crossover: $145",
      "Estimated subtotal: $145",
      "Travel: To be confirmed",
    ]);
    expect(d.note).toBe(
      "Bob will confirm any travel charge and your final price before your appointment.",
    );
    expect(d.rows.some((r) => r.label === "Estimated total")).toBe(false);
  });
  it("travel configured as included is not unknown: a complete total, no 'to be confirmed' travel", () => {
    const d = show({ kind: "included" });
    expect(d.totalKind).toBe("total");
    expect(d.rows.find((r) => r.key === "travel")?.value).toBe("Included");
    expect(d.rows.at(-1)).toMatchObject({ label: "Estimated total", value: "$145" });
    expect(d.note).toBe("Bob will confirm your final price before your appointment.");
    expect(d.note).not.toMatch(/travel/i);
  });
  it("a flat travel fee is part of the total, never unknown", () => {
    const d = show({ kind: "flat", cents: 2500 });
    expect(d.rows.at(-1)).toMatchObject({ label: "Estimated total", value: "$170" });
    expect(d.rows.find((r) => r.key === "travel")?.value).toBe("$25");
  });
  it("a ZIP outside every zone stays unknown, never zero", () => {
    const d = show(
      { kind: "zip", zones: [{ name: "Sample zone", zips: ["30101"], fee: "included" }] },
      { zip: "99501" },
    );
    expect(d.totalKind).toBe("subtotal");
    expect(d.rows.find((r) => r.key === "travel")?.value).toBe("To be confirmed");
  });
  it("an unpriced extra is 'to be confirmed' and the note names the remaining charges, not just travel", () => {
    const cfg: PricingConfig = {
      ...base.config,
      travel: { kind: "included" },
      extras: base.config.extras.map((e) =>
        e.id === "sample-pet-hair" ? { ...e, cents: null, byVehicle: {} } : e,
      ),
    };
    const e = computeEstimate(cfg, {
      vehicle: "suv",
      serviceId: "thorough-clean",
      extraIds: ["sample-pet-hair"],
    });
    const d = estimateDisplay(e, {
      vehicle: "suv",
      serviceName: "Thorough Clean",
      extraNames: { "sample-pet-hair": "Pet hair removal" },
    });
    expect(d.totalKind).toBe("subtotal");
    expect(d.rows.find((r) => r.key === "extra:sample-pet-hair")?.value).toBe("To be confirmed");
    expect(d.note).toBe(
      "Bob will confirm the remaining charges and your final price before your appointment.",
    );
  });
  it("nothing priced: a personalized quote with no figure at all", () => {
    const e = computeEstimate(base.config, {
      vehicle: "other",
      serviceId: "interior-refresh",
      extraIds: [],
    });
    const d = estimateDisplay(e, {
      vehicle: "other",
      serviceName: "Interior Refresh",
      extraNames: {},
    });
    expect(d.totalKind).toBe("none");
    expect(d.rows.some((r) => /Estimated/.test(r.label))).toBe(false);
    expect(d.note).toMatch(/personalized quote/);
  });
});

describe("step 1: vehicle examples and the optional make/model", () => {
  it("only SUV / Crossover and Large SUV / Van carry a short example line, from no outside service", () => {
    expect(vehicleExamples("suv")).toMatch(/Crossovers/);
    expect(vehicleExamples("large-suv")).toMatch(/minivans/);
    for (const v of VEHICLES)
      if (v.id !== "suv" && v.id !== "large-suv") expect(vehicleExamples(v.id)).toBe("");
    render(<QuoteFlow />);
    expect(screen.getByText(/Crossovers and most five-seat SUVs/)).toBeInTheDocument();
    expect(screen.getByText(/Three-row SUVs, minivans and full-size vans/)).toBeInTheDocument();
    // the example line is a description, not part of the choice's name
    expect(radio("SUV / Crossover")).toHaveAccessibleDescription(/Crossovers/);
  });

  it("a make/model that sounds like another category never changes the selected pricing category", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    typeInto("Make and model", "Ford F-150 pickup truck");
    cont();
    click(radio(/Interior Refresh/));
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$145"); // SUV, not truck
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford F-150 pickup truck");
    click(radio("Large SUV / Van"));
    expect(screen.getByLabelText(/^Make and model/)).toHaveValue("Ford F-150 pickup truck");
    cont();
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$175"); // follows the CHOICE
    expect(radio(/Interior Refresh/)).toBeChecked();
  });

  it("the sent request carries the chosen category and the make/model separately", () => {
    const input = toPricedInput(
      {
        ...EMPTY_FORM,
        vehicle: "car",
        makeModel: "Chevy Silverado 2500",
        serviceId: "exterior-shine",
      },
      {
        submissionId: crypto.randomUUID(),
        pricingVersion: "p1-00000000000000",
        seen: { subtotalCents: 0, totalCents: null },
      },
    );
    expect(input.vehicle).toBe("car");
    expect(input.makeModel).toBe("Chevy Silverado 2500");
  });
});

describe("labels and acknowledgment wording", () => {
  it("'Optional extras' appears once, with no second 'Optional' tag", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    click(radio(/Thorough Clean/));
    const extras = screen.getByTestId("extras");
    expect(within(extras).getByText("Optional extras")).toBeInTheDocument();
    expect(extras.textContent!.match(/Optional/g)).toHaveLength(1);
  });

  async function reachSuccess() {
    const submit = vi.fn(
      async () => ({ ok: true, mode: "live", reference: "Q-ABCD2345" }) as SubmitOutcome,
    );
    render(<QuoteFlow submitter={{ submit } as InquirySubmitter} />);
    click(radio("SUV / Crossover"));
    cont();
    click(radio(/Interior Refresh/));
    cont();
    typeInto("Street address", "12 Sample St");
    typeInto("City", "Hiram");
    typeInto("ZIP code", "30141");
    typeInto("First name", "Sam");
    typeInto("Last name", "Lee");
    typeInto("Phone number", "(770) 555-0100");
    click(radio("Text"));
    fireEvent.submit(document.getElementById("quote-form")!);
    return screen.findByTestId("quote-success");
  }

  it("the photo prompt makes no claim about Bob's text messages and asks for the reference", async () => {
    const ok = await reachSuccess();
    expect(ok).toHaveTextContent("Photos help Bob quote accurately.");
    expect(ok).toHaveTextContent("filled in with your name and reference");
    expect(ok.textContent).not.toMatch(
      /has not received|hasn't received|have not received|received your photos|received any photos/i,
    );
    expect(screen.getByRole("button", { name: "Copy message" })).toBeInTheDocument();
  });

  it("offers one Text Bob action here; Call Bob lives in the page footer, not repeated beside it", async () => {
    await reachSuccess();
    const actions = [...document.querySelectorAll("a,button")].map(
      (e) => `${e.textContent} ${e.getAttribute("aria-label") ?? ""}`,
    );
    const texts = actions.filter((t) => /Text Bob/i.test(t));
    const calls = actions.filter((t) => /Call Bob/i.test(t));
    expect(texts.length).toBe(2); // "Text Bob photos" and the "not heard back" line
    expect(screen.getByTestId("follow-up")).toHaveTextContent("Not heard back within a day?");
    expect(calls.length).toBe(0); // the compact footer (every quote page, rendered by the shell) carries Call/Text Bob
  });

  it("a live success shows the reference the server returned and no demonstration shortcut", async () => {
    const ok = await reachSuccess();
    expect(ok).toHaveTextContent("Q-ABCD2345");
    expect(ok.textContent).not.toMatch(/Demonstration/);
    expect(screen.queryByRole("link", { name: /see how Bob receives this request/ })).toBeNull();
  });
});
