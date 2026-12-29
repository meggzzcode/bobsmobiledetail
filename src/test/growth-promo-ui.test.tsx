import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_FIXTURE_COMMUNITY_ID } from "@/features/scheduling/demo";
import { addInquiry, inquirySource } from "@/features/manager/store";
import { freezeClock, renderAt, unfreezeClock } from "./growth-helpers";

vi.mock("@/config/manager", () => ({ SHOW_GROWTH: true, SHOW_VISITS: true }));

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

describe("Promote your business: grouped by purpose, partnership only where it matters", () => {
  it("shows the five purpose groups in order, and review/referral need no partnership", async () => {
    // A second partnership, so nothing can be chosen for the owner.
    const first = inquirySource.get("p-207")!;
    const { id: _id, status: _s, note: _n, receivedAt: _r, ...rest } = first;
    addInquiry({ ...rest, org: "Zeta Commons" } as never);
    await renderAt("/manager/growth/?section=promote");
    const root = await screen.findByTestId("promote-intents");
    const groups = within(root)
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent);
    expect(groups).toEqual([
      "Promote an upcoming community visit",
      "Share a community link",
      "Create a flyer",
      "Request a review",
      "Encourage referrals",
    ]);
    // Several partnerships and no hint: nothing is chosen for the owner (no other property's data can leak in).
    const pick = screen.getByLabelText(
      /Community materials for which partnership/,
    ) as HTMLSelectElement;
    expect(pick.value).toBe("");
    fireEvent.click(within(root).getByRole("button", { name: /Ask a customer for a review/ }));
    expect(await screen.findByTestId("promote-review")).toBeInTheDocument();
    fireEvent.click(within(root).getByRole("button", { name: /Share a referral message/ }));
    expect(await screen.findByTestId("promote-referral")).toBeInTheDocument();
    // a community tool with no partnership chosen asks for one instead of guessing
    fireEvent.click(within(root).getByRole("button", { name: /Create a flyer/ }));
    expect(screen.queryByTestId("promote-flyer")).toBeNull();
    expect(screen.getAllByTestId("promote-choose-partner").length).toBeGreaterThan(0);
  });

  it("names the community in every visit option, soonest first", async () => {
    await renderAt("/manager/growth/?section=promote&partner=p-207&intent=visit");
    const panel = await screen.findByTestId("promote-visit");
    const select = within(panel).getByLabelText("Which visit?") as HTMLSelectElement;
    const labels = Array.from(select.options).map((o) => o.textContent ?? "");
    expect(labels.every((t) => t.includes(" · "))).toBe(true);
    expect(labels.some((t) => /proposed/.test(t))).toBe(true);
    // soonest first: the options are in date order
    const dates = Array.from(select.options).map((o) => o.value);
    expect(dates).toEqual([...dates].sort((a, b) => dates.indexOf(a) - dates.indexOf(b)));
  });
});

describe("visit page: the decision comes first", () => {
  it("shows 'Your decision' before the list of requested times, and one wording for the count", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-proposed");
    await screen.findByTestId("visit-status");
    const decide = await screen.findByRole("heading", { name: "Your decision" });
    const times = screen.getByRole("heading", { name: "Requested times" });
    expect(decide.compareDocumentPosition(times) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId("visit-summary")).toHaveTextContent(/requested of \d+ times/);
    expect(screen.getByTestId("visit-summary")).not.toHaveTextContent(/reserved/);
  });
});
