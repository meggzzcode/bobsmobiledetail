import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_FIXTURE_COMMUNITY_ID } from "@/features/scheduling/demo";
import { freezeClock, renderAt, unfreezeClock } from "./growth-helpers";

vi.mock("@/config/runtime", async (orig) => ({
  ...(await orig<typeof import("@/config/runtime")>()),
  SITE_URL: "https://www.example.org",
}));

beforeEach(() => freezeClock());
afterEach(() => unfreezeClock());

describe("promotional materials with a final public address", () => {
  it("shows the permanent link, QR code, flyer and print/download for the community page", async () => {
    await renderAt("/manager/partner/?id=p-207");
    const panels = await screen.findAllByTestId("promo-panel");
    const community = panels[0]!;
    const link = within(community).getByLabelText("Link") as HTMLInputElement;
    expect(link.value).toBe(`https://www.example.org/community/${DEMO_FIXTURE_COMMUNITY_ID}/`);
    expect(within(community).queryByText(/Preview link \(not final\)/)).toBeNull();
    expect(within(community).getByRole("img", { name: /^QR code for/ })).toBeInTheDocument();
    expect(within(community).getByRole("button", { name: /Print flyer/ })).toBeInTheDocument();
    expect(within(community).getByRole("button", { name: /Download picture/ })).toBeInTheDocument();
    expect(within(community).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(within(community).getByText(/visits Oak Ridge Commons/)).toBeInTheDocument();
  });

  it("promotes proposed and confirmed visits with state-aware wording, never the closed one", async () => {
    await renderAt("/manager/partner/?id=p-207");
    const panels = await screen.findAllByTestId("promo-panel");
    const text = panels.map((p) => p.textContent ?? "");
    expect(text.some((t) => /Proposed community visit:/.test(t))).toBe(true);
    expect(text.some((t) => /Confirmed: .+ will be at/.test(t))).toBe(true);
    expect(text.some((t) => /will not be going ahead/.test(t))).toBe(false);
    const visitPanel = panels.find((p) => /Proposed community visit:/.test(p.textContent ?? ""))!;
    expect((within(visitPanel).getByLabelText("Link") as HTMLInputElement).value).toMatch(
      /^https:\/\/www\.example\.org\/community\/fixture-oak-ridge\/visit\/fixture-visit-proposed\/$/,
    );
    expect(within(visitPanel).getByRole("img", { name: /Flyer: visit at/ })).toBeInTheDocument();
  });

  it("a closed visit is not promoted; the permanent link is offered instead", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-closed");
    await screen.findByTestId("visit-status");
    expect(screen.queryByText(/Promote this visit/)).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("announcement")).toHaveTextContent(
        `https://www.example.org/community/${DEMO_FIXTURE_COMMUNITY_ID}/`,
      ),
    );
  });
});
