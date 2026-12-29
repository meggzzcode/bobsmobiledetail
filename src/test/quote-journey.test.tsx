import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import { EMPTY_FORM, validateStep, type QuoteForm } from "@/features/quote/flow";
import { getPublicPricing } from "@/features/quote/pricing-client";
import { HELP_ME_CHOOSE } from "@/shared/pricing";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const config = getPublicPricing().config;
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
const check = (name: string | RegExp) => screen.getByRole("checkbox", { name });
const click = (el: HTMLElement) => fireEvent.click(el);
const cont = () => click(screen.getByRole("button", { name: /Continue/ }));
const heading = () => screen.getByTestId("step-heading");
const typeInto = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });

/** Fills the address step (first in the flow) when it is showing, then picks the vehicle. */
function vehicle(name: string) {
  if (screen.queryByLabelText(/^Street address/)) {
    typeInto("Street address", "12 Sample St");
    typeInto("City", "Hiram");
    typeInto("ZIP code", "30141");
    cont();
  }
  click(radio(name));
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const before = (a: Node, b: Node) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("quote journey: known service (C-03, C-05)", () => {
  it("echoes the chosen service on step 1", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    expect(await screen.findByTestId("requesting")).toHaveTextContent(
      "Requesting: Interior Refresh",
    );
  });

  it("a chosen service is enough to continue", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    expect(heading()).toHaveTextContent("Service");
    expect(radio(/Interior Refresh/)).toBeChecked();
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$145");
    cont();
    expect(heading()).toHaveTextContent("Day and time");
    expect(screen.queryByTestId("quote-error-summary")).toBeNull();
  });

  it("only a service is required: Help me choose needs nothing else", () => {
    expect(validateStep(3, EMPTY_FORM, config).service).toBeTruthy();
    const help: QuoteForm = { ...EMPTY_FORM, vehicle: "suv", serviceId: HELP_ME_CHOOSE };
    expect(validateStep(3, help, config)).toEqual({});
  });
});

describe("quote journey: service step order (C-04)", () => {
  it("services, then extras, then another vehicle, and the estimate last", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    const services = document.querySelector('[data-field="service"]')!;
    const extras = screen.getByTestId("extras");
    const another = document.querySelector('[data-field="additionalVehicle"]')!;
    const estimate = screen.getByTestId("estimate-panel");
    expect(before(services, extras)).toBe(true);
    expect(before(extras, another)).toBe(true);
    expect(before(another, estimate)).toBe(true);
    for (const gone of ["concerns", "condition", "interests"])
      expect(document.querySelector(`[data-field="${gone}"]`)).toBeNull();
  });
});

describe("quote journey: no double decisions and no scope claims (C-09)", () => {
  it("with a service chosen, Pet hair is only a priced extra, never also a concern", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    expect(screen.getAllByRole("checkbox", { name: /Pet hair/ })).toHaveLength(1);
    expect(screen.getByTestId("extras")).toHaveTextContent("+$40");
    expect(check(/Pet hair removal/)).not.toBeChecked(); // never preselected
  });

  it("the alternative-package panel is neutral: no 'more thorough' claim, asks Bob", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    const up = screen.getByTestId("upgrade");
    expect(up.textContent).not.toMatch(/more thorough|deeper|better|best/i);
    expect(up).toHaveTextContent("Ask Bob how the two differ");
    expect(up).toHaveTextContent("$55 more than Interior Refresh");
  });
});

describe("quote journey: browser Back moves between steps (C-07)", () => {
  it("Back walks the steps in reverse and Forward returns, with every answer intact", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    cont();
    expect(heading()).toHaveTextContent("Day and time");
    act(() => window.history.back());
    await waitFor(() => expect(heading().textContent).toBe("Service"));
    expect(radio(/Interior Refresh/)).toBeChecked();
    act(() => window.history.back());
    await waitFor(() => expect(heading()).toHaveTextContent("Vehicle"));
    expect(radio("SUV / Crossover")).toBeChecked();
    act(() => window.history.back());
    await waitFor(() => expect(heading()).toHaveTextContent("Where's your car?"));
    expect(screen.getByLabelText(/^City/)).toHaveValue("Hiram");
    act(() => window.history.forward());
    await waitFor(() => expect(heading()).toHaveTextContent("Vehicle"));
  });

  it("the in-page Back button keeps the browser history in step", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    expect(heading()).toHaveTextContent("Service");
    click(screen.getByRole("button", { name: /Back/ }));
    expect(heading()).toHaveTextContent("Vehicle");
    await waitFor(() => expect(window.history.state?.bmdQuoteStep).toBe(2));
  });

  it("Back after a summary Edit goes to the step before it, not back to the summary", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    cont();
    cont();
    expect(heading()).toHaveTextContent("Your details");
    // "Edit" on the service line is a jump back to the service step (a new history entry).
    click(screen.getByRole("button", { name: "Edit service" }));
    await waitFor(() => expect(heading()).toHaveTextContent("Service"));
    click(screen.getByRole("button", { name: /^Back$/ }));
    await waitFor(() => expect(heading()).toHaveTextContent("Vehicle"));
    // and it stays there once the browser has finished moving through its entries
    await new Promise((r) => setTimeout(r, 50));
    expect(heading()).toHaveTextContent("Vehicle");
  });
});

describe("quote journey: where focus lands on errors", () => {
  it("several problems land on the summary; a summary link focuses exactly that field", async () => {
    render(<QuoteFlow />);
    vehicle("SUV / Crossover");
    cont();
    click(check(/Another vehicle/));
    cont(); // no service, no second vehicle: several problems
    const summary = screen.getByTestId("quote-error-summary");
    await waitFor(() => expect(summary).toHaveFocus());
    click(screen.getByRole("link", { name: /^Service:/ }));
    await waitFor(() => {
      const wrap = document.querySelector('[data-field="service"]')!;
      expect(wrap.contains(document.activeElement)).toBe(true);
    });
  });

  it("one problem goes straight to its field", async () => {
    render(<QuoteFlow />);
    vehicle("SUV / Crossover");
    cont();
    cont(); // no service: one problem
    expect(screen.getByTestId("quote-error-summary").querySelectorAll("li")).toHaveLength(1);
    await waitFor(() => {
      const wrap = document.querySelector('[data-field="service"]')!;
      expect(wrap.contains(document.activeElement)).toBe(true);
    });
  });
});

describe("quote journey: acknowledgment (demo)", () => {
  it("starts with the exact received message and says it is not a booking", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    vehicle("SUV / Crossover");
    cont();
    cont();
    cont();
    typeInto("First name", "Sam");
    typeInto("Last name", "Lee");
    typeInto("Phone number", "(770) 555-0100");
    click(radio("Text"));
    fireEvent.submit(document.getElementById("quote-form")!);
    const ok = await screen.findByTestId("quote-success");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toMatch(
      /^Thanks, .+! Your booking request has been received\.$/,
    );
    expect(ok).toHaveTextContent("Demonstration · nothing was sent");
    expect(ok).toHaveTextContent(
      "He contacts you to confirm the details, the final price and a time that suits you.",
    );
    expect(ok.textContent).not.toMatch(/within \d|hours|minutes|has received your photos/i);
  });
});
