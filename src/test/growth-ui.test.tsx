import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoOwnerScheduling as owner } from "@/features/scheduling/demo";
import { CLOSED_TEXT } from "@/features/toolkit/promo/wording";
import { freezeClock, renderAt, unfreezeClock } from "./growth-helpers";

vi.mock("@/config/manager", () => ({ SHOW_GROWTH: true, SHOW_VISITS: true }));

beforeEach(() => freezeClock());
afterEach(() => unfreezeClock());

const headings = (level: number) =>
  screen.getAllByRole("heading", { level }).map((h) => h.textContent?.trim());

describe("Growth overview and its three views", () => {
  it("is a short overview with three numbered entries and the decision that is waiting", async () => {
    await renderAt("/manager/growth/");
    await screen.findByRole("heading", { level: 1, name: "Grow My Business" });
    for (const t of ["growth-partnerships", "growth-find", "growth-promote"])
      expect(await screen.findByTestId(t)).toBeInTheDocument();
    expect(screen.getByTestId("growth-find")).toHaveTextContent(/2 researched places/);
    const attention = await screen.findByTestId("growth-attention");
    expect(within(attention).getByText("Review Friday's proposed visit")).toBeInTheDocument();
    // nothing from the three views is rendered on the overview
    expect(screen.queryAllByTestId("prospect")).toHaveLength(0);
    expect(screen.queryByText(/calculator|chatgpt|AI prompt/i)).toBeNull();
  });

  it("My partnerships: attention first, then proposed, confirmed, conversations; history collapsed", async () => {
    await renderAt("/manager/growth/?section=partnerships");
    await screen.findByRole("heading", { level: 1, name: "My partnerships" });
    const attention = await screen.findByTestId("needs-attention");
    expect(within(attention).getByText("Review Friday's proposed visit")).toBeInTheDocument();
    const order = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent?.replace(/\s*\(\d+\)$/, ""));
    expect(order[0]).toBe("Needs your attention");
    const previous = screen.getByText(/Previous visits and results/).closest("details")!;
    expect(previous.open).toBe(false);
    // no research on the list
    expect(screen.queryByText(/Why it may be relevant/)).toBeNull();
    expect(screen.queryByTestId("prospect")).toBeNull();
  });

  it("researched prospects never claim interest, show a short card, and keep details behind one control", async () => {
    await renderAt("/manager/growth/?section=find");
    const cards = await screen.findAllByTestId("prospect");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText("Researched · not contacted")).toBeInTheDocument();
    expect(within(cards[0]!).getAllByText(/Why it may be relevant:/)).toHaveLength(2); // card + full text in details
    expect(within(cards[0]!).getByText(/Next step:/)).toBeInTheDocument();
    const details = within(cards[0]!).getByTestId("prospect-details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText(/Who to ask for:/)).toBeInTheDocument();
    expect(within(details).getByText(/Things to confirm first/)).toBeInTheDocument();
    // a disputed phone is never chosen for the owner
    expect(within(cards[1]!).getByText(/Phone not confirmed/)).toBeInTheDocument();
    expect(within(cards[1]!).queryByRole("link", { name: /^Call/ })).toBeNull();
    const research = within(cards[0]!)
      .getByText(/Research details and dates checked/)
      .closest("details")!;
    expect(research.open).toBe(false);
    fireEvent.click(within(cards[0]!).getByRole("button", { name: "Save to My partnerships" }));
    await waitFor(() =>
      expect(within(cards[0]!).getByText(/Saved to My partnerships/)).toBeInTheDocument(),
    );
    expect(within(cards[0]!).queryByRole("button", { name: "Save to My partnerships" })).toBeNull();
  });

  it("a saved prospect appears under Saved prospects in My partnerships", async () => {
    const { router } = await renderAt("/manager/growth/?section=find");
    const cards = await screen.findAllByTestId("prospect");
    fireEvent.click(within(cards[0]!).getByRole("button", { name: "Save to My partnerships" }));
    await waitFor(() =>
      expect(within(cards[0]!).getByText(/Saved to My partnerships/)).toBeInTheDocument(),
    );
    await router.navigate({ to: "/manager/growth", search: { section: "partnerships" } });
    expect(
      await screen.findByRole("heading", { level: 2, name: "Saved prospects (1)" }),
    ).toBeInTheDocument();
  });

  it("adding a potential partner needs only a name", async () => {
    await renderAt("/manager/growth/?section=find");
    // researched opportunities come first; manual entry is one compact action
    const researched = await screen.findByRole("heading", { name: "Researched near you" });
    const toggle = screen.getByRole("button", { name: "Add partner" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Organization name")).toBeNull();
    expect(
      researched.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(toggle);
    const add = await screen.findByRole("button", { name: "Add to My partnerships" });
    fireEvent.click(add);
    expect(await screen.findByText("Enter the name of the organization.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Organization name"), {
      target: { value: "Sample Auto Repair" },
    });
    fireEvent.click(add);
    await waitFor(() =>
      expect(screen.queryByText("Enter the name of the organization.")).toBeNull(),
    );
    expect(
      await screen.findByRole("link", { name: "Open Sample Auto Repair" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Organization name")).toBeNull(); // form closes after saving
  });

  it("categories are compact; choosing one shows its public search links and guidance", async () => {
    await renderAt("/manager/growth/?section=find");
    await screen.findByText("Who to look for");
    for (const c of [
      "Apartment communities",
      "HOAs and neighborhoods",
      "Rental home communities",
      "Workplaces and office parks",
      "Small fleets",
      "Complementary automotive businesses",
      "Local businesses",
    ])
      expect(screen.getByRole("button", { name: c })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryAllByRole("link", { name: /Local map search/ })).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Small fleets" }));
    expect(screen.getByRole("button", { name: "Small fleets" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByRole("link", { name: /Local map search/ })).toHaveLength(1);
  });

  it("Promote is organized by intent and shows a preview marker (not final) with no public address", async () => {
    await renderAt("/manager/growth/?section=promote");
    await screen.findByRole("heading", { level: 1, name: "Promote your business" });
    const intents = await screen.findByTestId("promote-intents");
    for (const t of [
      "Share an upcoming community visit",
      "Create a flyer",
      "Share the community booking link",
      "Get a QR code",
      "Ask a customer for a review",
      "Share a referral message",
    ])
      expect(within(intents).getByRole("button", { name: new RegExp(t) })).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    fireEvent.click(within(intents).getByRole("button", { name: /Get a QR code/ }));
    expect(await screen.findByText(/Preview link \(not final\)/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^QR code/ })).toBeNull();
    fireEvent.click(within(intents).getByRole("button", { name: /Create a flyer/ }));
    expect(screen.queryByRole("button", { name: /Print flyer/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Download picture/ })).toBeNull();
  });

  it("Promote: the visit link and message come from the selected partnership's visit", async () => {
    await renderAt("/manager/growth/?section=promote&partner=p-207&intent=visit");
    const panel = await screen.findByTestId("promote-visit");
    const link = within(panel).getByLabelText("Link") as HTMLInputElement;
    expect(link.value).toMatch(/\/community\/[^/]+\/visit\/[^/]+\/$/);
    // the wording carries the same published address as the link field
    expect(panel.querySelector("pre")!.textContent).toContain(link.value);
  });

  it("Promote: review and referral messages need no partnership and invent no review link", async () => {
    await renderAt("/manager/growth/?section=promote&intent=review");
    const items = await screen.findAllByTestId("resource");
    expect(items.map((r) => r.textContent).join(" ")).toMatch(/Review request/);
    expect(screen.getAllByText(/\{\{reviewUrl\}\}/).length).toBeGreaterThan(0);
  });
});

describe("Partnership workspace", () => {
  it("shows the sections in order, with private fields labelled owner-only", async () => {
    await renderAt("/manager/partner/?id=p-207");
    await screen.findByRole("heading", { level: 1, name: "Sample Oaks Apartments" });
    const order = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent)
      .filter((t) =>
        [
          "What to do next",
          "Community visits",
          "Your link and sharing",
          "Contact and property",
          "Previous visits and customers",
          "Results so far",
        ].includes(t ?? ""),
      );
    expect(order).toEqual([
      "What to do next",
      "Community visits",
      "Your link and sharing",
      "Contact and property",
      "Previous visits and customers",
      "Results so far",
    ]);
    expect(screen.getByTestId("relationship-status")).toHaveTextContent(/Community visits on/);
    expect(
      screen.getByText("Review Friday's proposed visit", { selector: "p" }),
    ).toBeInTheDocument();
    const contact = screen
      .getByRole("heading", { level: 2, name: "Contact and property" })
      .closest("section")!;
    expect(within(contact).getAllByText("Only you can see this").length).toBeGreaterThanOrEqual(3);
    const notes = screen.getByTestId("notes-settings") as HTMLDetailsElement;
    expect(notes.open).toBe(false);
    // results are facts only
    expect(screen.getByTestId("results")).toHaveTextContent(/Amounts you recorded/);
    expect(screen.getByText(/Nothing is estimated/)).toBeInTheDocument();
  });

  it("community features appear only when enabled", async () => {
    await renderAt("/manager/partner/?id=p-188");
    await screen.findByRole("heading", { level: 1, name: /sample\s+OAKS apartments/i });
    expect(screen.queryByRole("heading", { level: 2, name: "Community visits" })).toBeNull();
    expect(screen.getByTestId("community-off")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Arrange a visit/ })).toBeNull();
  });

  it("offers messages that fit the stage", async () => {
    await renderAt("/manager/partner/?id=p-188");
    const t = await screen.findByTestId("stage-templates");
    expect(within(t).getAllByText("Reconnect later").length).toBeGreaterThan(0);
  });
});

describe("Arrange a visit", () => {
  it("needs the deadline to be before the visit, then publishes a PROPOSED visit", async () => {
    const { router } = await renderAt("/manager/visit-new/?partnerId=p-207");
    await screen.findByRole("heading", { level: 1, name: "Arrange a visit" });
    const date = await screen.findByLabelText("Date");
    fireEvent.change(date, { target: { value: "2026-12-17" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "12:00" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "16:00" } });
    // prefilled from the previous visit: service, price, length
    expect((screen.getByLabelText("Service") as HTMLInputElement).value).toMatch(/^Express/);
    expect(screen.getByLabelText("Price per vehicle ($)")).toHaveValue("65");
    expect(screen.getByLabelText("Appointment length (minutes)")).toHaveValue("45");
    // deadline on/after the visit is refused
    fireEvent.change(screen.getByLabelText("Deadline date"), { target: { value: "2026-12-17" } });
    fireEvent.change(screen.getByLabelText("Deadline time"), { target: { value: "13:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish proposed visit" }));
    expect(
      await screen.findAllByText("Your decision deadline must be before the visit."),
    ).not.toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Deadline date"), { target: { value: "2026-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Adjust visit details" }));
    fireEvent.change(screen.getByLabelText(/Setup before the first car/), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByLabelText(/Packing after the last car/), {
      target: { value: "0" },
    });
    // the live review lists the generated times and has no earnings wording
    const review = await screen.findByTestId("visit-review");
    await waitFor(() => expect(review).toHaveTextContent("12:00 PM, 1:00 PM, 2:00 PM, 3:00 PM"));
    expect(review).toHaveTextContent("Total appointments4");
    expect(review).toHaveTextContent("Conflicts");
    expect(review.textContent).not.toMatch(
      /earn|profit|worth|minimum|\$\s?\d+\s*(per hour|total)/i,
    );
    fireEvent.click(screen.getByRole("button", { name: "Publish proposed visit" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/manager\/visit\/?$/));
    expect(router.state.location.search).toMatchObject({ id: expect.stringMatching(/^visit-/) });
    expect(await screen.findByTestId("visit-status")).toHaveTextContent("Proposed");
  });

  it("'Adjust visit details' holds buffer, setup, packing and arrival text", async () => {
    await renderAt("/manager/visit-new/?partnerId=p-207");
    const btn = await screen.findByRole("button", { name: "Adjust visit details" });
    expect(screen.queryByLabelText(/Buffer between cars/)).toBeNull();
    fireEvent.click(btn);
    expect(screen.getByLabelText(/Buffer between cars/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Setup before the first car/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Packing after the last car/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Arrival and parking text/)).toBeInTheDocument();
  });

  it("asks to turn community visits on first when a partnership has them off", async () => {
    await renderAt("/manager/visit-new/?partnerId=p-188");
    expect(await screen.findByText(/Turn on the community page for/)).toBeInTheDocument();
  });
});

describe("Visit review", () => {
  it("proposed: slot list, empty slots say Available, exactly two decisions", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-proposed");
    await screen.findByTestId("visit-status");
    expect(screen.getByTestId("visit-status")).toHaveTextContent("Proposed");
    const slots = screen.getAllByTestId("slot");
    expect(slots).toHaveLength(4);
    expect(within(slots[0]!).getByText("Riley Sample")).toBeInTheDocument();
    expect(within(slots[0]!).getByRole("link", { name: /Call/ })).toBeInTheDocument();
    expect(within(slots[0]!).getByRole("link", { name: /Text/ })).toBeInTheDocument();
    expect(within(slots[2]!).getByText("Available.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm visit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close without confirming" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add reservation" })).toBeInTheDocument();
    // it has requests, so the details cannot be edited
    expect(screen.queryByRole("button", { name: "Change visit details" })).toBeNull();
    expect(screen.getByText(/close it and arrange a new visit/)).toBeInTheDocument();
  });

  it("confirm: brief review with no low-demand warning, then the communication section", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-proposed");
    fireEvent.click(await screen.findByRole("button", { name: "Confirm visit" }));
    const panel = await screen.findByRole("group", { name: "Confirm this visit?" });
    expect(panel).toHaveTextContent("Requests so far: 2");
    expect(panel).toHaveTextContent("Remaining times: 2");
    expect(panel.textContent).not.toMatch(/low|demand|interest|enough|few/i);
    fireEvent.click(within(panel).getByRole("button", { name: "Confirm visit" }));
    await waitFor(() => expect(screen.getByTestId("visit-status")).toHaveTextContent("Confirmed"));
    const comm = await screen.findByTestId("announcement");
    expect(comm).toHaveTextContent(/^Announcement\s*Confirmed:/);
    expect(screen.getByRole("button", { name: /Copy announcement/ })).toBeInTheDocument();
    const affected = screen.getByTestId("affected");
    expect(within(affected).getAllByRole("link", { name: /Call/ })).toHaveLength(2);
    expect(within(affected).getAllByRole("link", { name: /Text/ })).toHaveLength(2);
    // property directions appear once, at the top (not per resident)
    expect(screen.getAllByTestId("directions")).toHaveLength(1);
    expect(screen.getByTestId("directions")).toHaveTextContent("Gate code 0000 (fictional)");
  });

  it("closing uses the exact closure wording and lists the affected people", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-proposed");
    fireEvent.click(await screen.findByRole("button", { name: "Close without confirming" }));
    const panel = await screen.findByRole("group", { name: "Close without confirming?" });
    fireEvent.click(within(panel).getByRole("button", { name: "Close visit" }));
    await waitFor(() =>
      expect(screen.getByTestId("visit-status")).toHaveTextContent("Closed without confirming"),
    );
    expect(screen.getByTestId("announcement")).toHaveTextContent(CLOSED_TEXT);
    expect(screen.getByTestId("announcement").textContent).not.toMatch(/insufficient|interest/i);
    expect(
      within(screen.getByTestId("affected")).getAllByRole("link", { name: /Call/ }),
    ).toHaveLength(2);
  });

  it("a proposed visit past its deadline reads 'Closed: deadline passed' and cannot be confirmed", async () => {
    const v = await owner.createVisit({
      partnerId: "p-207",
      localDate: "2026-12-17",
      startTime: "12:00",
      endTime: "16:00",
      deadlineLocalDate: "2026-12-15",
      deadlineTime: "12:00",
      service: {
        name: "Express Refresh",
        description: "",
        suitability: "",
        priceCents: 6500,
        durationMin: 45,
        bufferMin: 15,
        setupMin: 0,
        packMin: 0,
      },
      idempotencyKey: "late",
    });
    vi.setSystemTime(new Date("2026-12-16T18:00:00.000Z")); // after the Dec 15 noon deadline
    await renderAt(`/manager/visit/?id=${v.id}`);
    await screen.findByTestId("visit-status");
    expect(screen.getByTestId("visit-status")).toHaveTextContent("Closed: deadline passed");
    expect(screen.queryByRole("button", { name: "Confirm visit" })).toBeNull();
  });

  it("confirmed: per-appointment actions, and cancelling the visit needs a clear confirmation", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-confirmed");
    await screen.findByTestId("visit-status");
    expect(screen.getByTestId("visit-status")).toHaveTextContent("Confirmed");
    const slot = screen
      .getAllByTestId("slot")
      .find((s) => s.textContent?.includes("Jordan Sample"))!;
    expect(within(slot).getByText("Kia Sorento")).toBeInTheDocument();
    for (const name of [/Call/, /Text/])
      expect(within(slot).getByRole("link", { name })).toBeInTheDocument();
    expect(within(slot).getByRole("button", { name: "Move to another slot" })).toBeInTheDocument();
    expect(within(slot).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel this visit" }));
    const panel = await screen.findByRole("group", { name: "Cancel this whole visit?" });
    expect(panel).toHaveTextContent(/cannot undo/);
    expect(within(panel).getByRole("button", { name: "Cancel visit" })).toBeInTheDocument();
  });

  it("manual reservations follow the same rules", async () => {
    await renderAt("/manager/visit/?id=visit-fixture-proposed");
    fireEvent.click(await screen.findByRole("button", { name: "Add reservation" }));
    fireEvent.click(screen.getByRole("button", { name: "Save reservation" }));
    expect(await screen.findByText("Choose an available time.")).toBeInTheDocument();
    expect(screen.getByText("Enter a 10-digit phone number.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Customer name"), {
      target: { value: "Sample Walk-in" },
    });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "(770) 555-0199" } });
    fireEvent.change(screen.getByLabelText("Vehicle"), { target: { value: "Fictional Truck" } });
    fireEvent.click(screen.getByRole("button", { name: "Save reservation" }));
    await waitFor(() => expect(screen.getByText("Sample Walk-in")).toBeInTheDocument());
  });
});
