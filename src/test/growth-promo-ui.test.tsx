import { fireEvent, screen, waitFor, within } from "@testing-library/react";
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
  it("community booking link, QR code and flyer carry the permanent published address", async () => {
    await renderAt("/manager/growth/?section=promote&partner=p-207");
    const intents = await screen.findByTestId("promote-intents");
    const url = `https://www.example.org/community/${DEMO_FIXTURE_COMMUNITY_ID}/`;
    fireEvent.click(
      within(intents).getByRole("button", { name: /Share the community booking link/ }),
    );
    const link = await screen.findByTestId("promote-link");
    expect((within(link).getByLabelText("Link") as HTMLInputElement).value).toBe(url);
    expect(within(link).queryByText(/Preview link \(not final\)/)).toBeNull();
    expect(within(link).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(within(link).getByText(/right here at Oak Ridge Commons/)).toBeInTheDocument();
    fireEvent.click(within(intents).getByRole("button", { name: /Get a QR code/ }));
    const qr = await screen.findByTestId("promote-qr");
    fireEvent.change(within(qr).getByLabelText("Where should the QR code lead?"), {
      target: { value: "community" },
    });
    expect(within(qr).getByRole("img", { name: /^QR code for/ })).toBeInTheDocument();
    expect(within(qr).getByTestId("qr-target")).toHaveTextContent(`Opens: ${url}`);
    fireEvent.click(within(intents).getByRole("button", { name: /Create a flyer/ }));
    const flyer = await screen.findByTestId("promote-flyer");
    expect(within(flyer).getByRole("button", { name: /Print flyer/ })).toBeInTheDocument();
    expect(within(flyer).getByRole("button", { name: /Download picture/ })).toBeInTheDocument();
  });

  it("promotes proposed and confirmed visits with state-aware wording, never the closed one", async () => {
    await renderAt("/manager/growth/?section=promote&partner=p-207&intent=visit");
    const panel = await screen.findByTestId("promote-visit");
    const select = within(panel).getByLabelText("Which visit?") as HTMLSelectElement;
    const labels = Array.from(select.options).map((o) => o.textContent ?? "");
    expect(labels.some((t) => /proposed/.test(t))).toBe(true);
    expect(labels.some((t) => /confirmed/.test(t))).toBe(true);
    expect(labels).toHaveLength(2); // the closed visit is not offered
    const textOf = () => panel.querySelector("pre")!.textContent ?? "";
    fireEvent.change(select, { target: { value: "visit:visit-fixture-proposed" } });
    expect(textOf()).toMatch(/Proposed community visit:/);
    expect((within(panel).getByLabelText("Link") as HTMLInputElement).value).toMatch(
      /^https:\/\/www\.example\.org\/community\/fixture-oak-ridge\/visit\/fixture-visit-proposed\/$/,
    );
    fireEvent.change(select, { target: { value: "visit:visit-fixture-confirmed" } });
    expect(textOf()).toMatch(/Confirmed: .+ will be at/);
    expect(textOf()).not.toMatch(/will not be going ahead/);
    // the flyer for a visit
    fireEvent.click(screen.getByRole("button", { name: /Create a flyer/ }));
    expect(await screen.findByRole("img", { name: /Flyer: visit at/ })).toBeInTheDocument();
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
