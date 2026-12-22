import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuickPrice } from "@/components/site/quick-price";
import { getPublicPricing, selectableServices } from "@/features/quote/pricing-client";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, ...p }: { children: React.ReactNode }) => <a {...(p as object)}>{children}</a>,
}));

afterEach(cleanup);

describe("QuickPrice (hero price box)", () => {
  it("shows nothing while prices are hidden, otherwise the same estimate as the form", () => {
    const { config } = getPublicPricing();
    render(<QuickPrice />);
    if (!config.showPrices) {
      expect(screen.queryByTestId("quick-price")).toBeNull();
      return;
    }
    const svc = selectableServices(config)[0]!;
    expect(screen.getByTestId("quick-price-result")).toHaveTextContent(/No contact details needed/);
    fireEvent.change(screen.getByLabelText("Vehicle"), { target: { value: "suv" } });
    fireEvent.change(screen.getByLabelText("Service"), { target: { value: svc.id } });
    expect(screen.getByTestId("quick-price-result")).toHaveTextContent(/\$\d/);
    expect(screen.getByTestId("quick-price-result")).toHaveTextContent(/Bob confirms/);
  });
});
