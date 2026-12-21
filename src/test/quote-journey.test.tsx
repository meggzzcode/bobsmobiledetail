import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import { CONCERN_CHOICES } from "@/features/quote/options";
import { EMPTY_FORM, concernChoicesFor, validateStep, type QuoteForm } from "@/features/quote/flow";
import { getPublicPricing } from "@/features/quote/pricing-client";
import { HELP_ME_CHOOSE } from "@/shared/pricing";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const config = getPublicPricing().config;
const radio = (name: string | RegExp) => screen.getByRole("radio", { name });
// The optional notes for Bob fold away once a service is chosen; open them when a test needs a chip inside.
const openMore = () => {
  const b = screen.queryByRole("button", { name: /Add details for Bob/ });
  if (b && b.getAttribute("aria-expanded") === "false") fireEvent.click(b);
};
const check = (name: string | RegExp) => {
  const el = screen.queryByRole("checkbox", { name });
  if (el) return el;
  openMore();
  return screen.getByRole("checkbox", { name });
};
const click = (el: HTMLElement) => fireEvent.click(el);
const cont = () => click(screen.getByRole("button", { name: /Continue/ }));
const heading = () => screen.getByTestId("step-heading");
const typeInto = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });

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

  it("does not ask what to help with again: Continue works with no concern ticked", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    expect(heading()).toHaveTextContent("Service");
    expect(radio(/Interior Refresh/)).toBeChecked();
    expect(screen.getByTestId("price-interior-refresh")).toHaveTextContent("$145");
    cont();
    expect(heading()).toHaveTextContent("Contact");
    expect(screen.queryByTestId("quote-error-summary")).toBeNull();
  });

  it("concerns stay required without a service, and with Help me choose", () => {
    expect(validateStep(2, EMPTY_FORM, config).concerns).toBeTruthy();
    const help: QuoteForm = { ...EMPTY_FORM, vehicle: "suv", serviceId: HELP_ME_CHOOSE };
    expect(validateStep(2, help, config).concerns).toBeTruthy();
    expect(validateStep(2, { ...help, concerns: ["unsure"] }, config).concerns).toBeUndefined();
    const known: QuoteForm = { ...EMPTY_FORM, vehicle: "suv", serviceId: "interior-refresh" };
    expect(validateStep(2, known, config).concerns).toBeUndefined();
  });
});

describe("quote journey: step 2 order (C-04)", () => {
  it("services, then the estimate, then extras, then the folded optional notes (concerns, condition, interests)", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    const services = document.querySelector('[data-field="service"]')!;
    const estimate = screen.getByTestId("estimate-panel");
    // Everything that only helps Bob prepare is folded away until opened.
    expect(document.querySelector('[data-field="concerns"]')).toBeNull();
    openMore();
    const concerns = document.querySelector('[data-field="concerns"]')!;
    const condition = document.querySelector('[data-field="condition"]')!;
    const extras = screen.getByTestId("extras");
    const interests = document.querySelector('[data-field="interests"]')!;
    expect(before(services, estimate)).toBe(true);
    expect(before(estimate, extras)).toBe(true);
    expect(before(extras, concerns)).toBe(true);
    expect(before(concerns, condition)).toBe(true);
    expect(before(condition, interests)).toBe(true);
    expect(screen.getByTestId("estimate-compact")).toHaveTextContent("Estimated subtotal");
  });

  it("Help me choose shows the concerns right under the choice, before the estimate", () => {
    render(<QuoteFlow />);
    click(radio("SUV / Crossover"));
    cont();
    click(radio(/Help me choose/));
    const services = document.querySelector('[data-field="service"]')!;
    const concerns = document.querySelector('[data-field="concerns"]')!;
    expect(before(services, concerns)).toBe(true);
    click(check(/Pet hair/));
    expect(screen.getByTestId("recommendation")).toHaveTextContent("Interior Refresh");
    expect(radio(/Interior Refresh/)).not.toBeChecked();
  });
});

describe("quote journey: no double decisions and no scope claims (C-09)", () => {
  it("hides the Pet hair concern while a pet-hair extra is offered, unless already selected", () => {
    const extras = [{ name: "Pet hair removal" }];
    expect(concernChoicesFor(CONCERN_CHOICES, extras).some((c) => c.id === "pet-hair")).toBe(false);
    expect(
      concernChoicesFor(CONCERN_CHOICES, extras, ["pet-hair"]).some((c) => c.id === "pet-hair"),
    ).toBe(true);
    expect(concernChoicesFor(CONCERN_CHOICES, []).some((c) => c.id === "pet-hair")).toBe(true);
  });

  it("with a service chosen, Pet hair is only a priced extra, never also a concern", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    expect(screen.getAllByRole("checkbox", { name: /Pet hair/ })).toHaveLength(1);
    expect(screen.getByTestId("extras")).toHaveTextContent("+$40");
    expect(check(/Pet hair removal/)).not.toBeChecked(); // never preselected
  });

  it("the alternative-package panel is neutral: no 'more thorough' claim, asks Bob", () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    const up = screen.getByTestId("upgrade");
    expect(up.textContent).not.toMatch(/more thorough|deeper|better|best/i);
    expect(up).toHaveTextContent("Ask Bob how the two differ");
    expect(up).toHaveTextContent("$55 more than Interior Refresh");
  });
});

describe("quote journey: browser Back moves between steps (C-07)", () => {
  it("Back from step 3 shows step 2, then step 1, with every answer intact", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    click(check(/Dirty interior/));
    cont();
    typeInto("City", "Hiram");
    expect(heading()).toHaveTextContent("Contact");
    act(() => window.history.back());
    await waitFor(() => expect(heading().textContent).toBe("Service"));
    expect(check(/Dirty interior/)).toBeChecked();
    expect(radio(/Interior Refresh/)).toBeChecked();
    act(() => window.history.back());
    await waitFor(() => expect(heading()).toHaveTextContent("Vehicle"));
    expect(radio("SUV / Crossover")).toBeChecked();
    act(() => window.history.forward());
    await waitFor(() => expect(heading().textContent).toBe("Service"));
    act(() => window.history.forward());
    await waitFor(() => expect(heading()).toHaveTextContent("Contact"));
    expect(screen.getByLabelText(/^City/)).toHaveValue("Hiram");
  });

  it("the in-page Back button keeps the browser history in step", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    expect(heading()).toHaveTextContent("Service");
    click(screen.getByRole("button", { name: /Back/ }));
    expect(heading()).toHaveTextContent("Vehicle");
    await waitFor(() => expect(window.history.state?.bmdQuoteStep ?? 1).toBe(1));
  });

  it("Back after jumping from step 3 to step 2 (summary Edit) goes to step 1, not back to step 3", async () => {
    render(<QuoteFlow initialService="interior-refresh" />);
    click(radio("SUV / Crossover"));
    cont();
    cont();
    expect(heading()).toHaveTextContent("Contact");
    // "Edit" on the service line of the summary is a forward jump to step 2 (a new history entry).
    click(screen.getAllByRole("button", { name: /Edit/ })[1]!);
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
    click(radio("SUV / Crossover"));
    cont();
    cont(); // no concern, no service: two problems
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
    click(radio("SUV / Crossover"));
    cont();
    click(check(/Dirty interior/)); // a concern but no service: one problem
    cont();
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
    click(radio("SUV / Crossover"));
    cont();
    cont();
    typeInto("City", "Hiram");
    typeInto("ZIP code", "30141");
    typeInto("First name", "Sam");
    typeInto("Phone number", "(770) 555-0100");
    click(radio("Text"));
    fireEvent.submit(document.getElementById("quote-form")!);
    const ok = await screen.findByTestId("quote-success");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toMatch(
      /^Thanks, .+! Your quote request has been received\.$/,
    );
    expect(ok).toHaveTextContent("Demonstration · nothing was sent");
    expect(ok).toHaveTextContent(
      "He contacts you to confirm the details, the final price and a time that suits you.",
    );
    expect(ok).toHaveTextContent("Photos help Bob quote accurately.");
    expect(ok.textContent).not.toMatch(/within \d|hours|minutes|has received your photos/i);
  });
});
