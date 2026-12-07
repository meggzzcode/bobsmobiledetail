import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoOwnerScheduling as owner } from "@/features/scheduling/demo";
import { CLOSED_TEXT } from "@/features/toolkit/promo/wording";
import { freezeClock, renderAt, unfreezeClock } from "./growth-helpers";

beforeEach(() => freezeClock());
afterEach(() => unfreezeClock());

const headings = (level: number) =>
  screen.getAllByRole("heading", { level }).map((h) => h.textContent?.trim());

describe("Growth home", () => {
  it("has exactly three sections, and surfaces the visit that needs a decision", async () => {
    await renderAt("/manager/growth/");
    await screen.findByRole("heading", { level: 2, name: "My partnerships" });
    expect(
      headings(2).filter((h) =>
        ["My partnerships", "Find new partners", "Promote your business"].includes(h ?? ""),
      ),
    ).toEqual(["My partnerships", "Find new partners", "Promote your business"]);
    // no fourth top-level section
    const mainH2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(mainH2).toEqual(["My partnerships", "Find new partners", "Promote your business"]);
    const attention = await screen.findByTestId("needs-attention");
    expect(within(attention).getByText("Review Friday's proposed visit")).toBeInTheDocument();
    expect(screen.queryByText(/calculator|chatgpt|AI prompt/i)).toBeNull();
  });

  it("researched prospects never claim interest, hide a disputed phone, and save once", async () => {
    await renderAt("/manager/growth/");
    const cards = await screen.findAllByTestId("prospect");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText("Researched · not contacted")).toBeInTheDocument();
    expect(within(cards[0]!).getByText(/Who to ask for:/)).toBeInTheDocument();
    expect(within(cards[0]!).getByText(/Why it may be relevant:/)).toBeInTheDocument();
    expect(within(cards[0]!).getByText(/Next step:/)).toBeInTheDocument();
    expect(within(cards[0]!).getByText(/Things to confirm first/)).toBeInTheDocument();
    expect(within(cards[1]!).getByText(/Phone not confirmed/)).toBeInTheDocument();
    expect(within(cards[1]!).queryByRole("link", { name: /^Call/ })).toBeNull();
    // verification dates exist but are collapsed
    const details = within(cards[0]!)
      .getByText(/Research details and dates checked/)
      .closest("details")!;
    expect(details.open).toBe(false);
    fireEvent.click(within(cards[0]!).getByRole("button", { name: "Save to My partnerships" }));
    await waitFor(() =>
      expect(within(cards[0]!).getByText(/Saved to My partnerships/)).toBeInTheDocument(),
    );
    expect(within(cards[0]!).queryByRole("button", { name: "Save to My partnerships" })).toBeNull();
    // it now appears under My partnerships as a prospect
    expect(
      await screen.findByRole("heading", { level: 3, name: "Prospects (1)" }),
    ).toBeInTheDocument();
  });

  it("adding a potential partner needs only a name", async () => {
    await renderAt("/manager/growth/");
    const add = await screen.findByRole("button", { name: "Add to My partnerships" });
    fireEvent.click(add);
    expect(await screen.findByText("Enter the name of the organization.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Organization name"), {
      target: { value: "Sample Auto Repair" },
    });
    fireEvent.click(add);
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /Sample Auto Repair/ })).toBeInTheDocument(),
    );
  });

  it("lists the partner categories with public search links and no invented contacts", async () => {
    await renderAt("/manager/growth/");
    await screen.findByText("Who to look for");
    for (const c of [
      "Apartment communities",
      "HOAs and neighborhoods",
      "Workplaces and office parks",
      "Small fleets",
      "Complementary automotive businesses",
    ])
      expect(screen.getByText(c)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Local map search/ }).length).toBeGreaterThan(5);
  });

  it("shows a preview marker (not final) instead of print/download when no public address is set", async () => {
    await renderAt("/manager/growth/");
    const summary = await screen.findByText("Sample Oaks Apartments", { selector: "summary" });
    fireEvent.click(summary);
    const panel = (await screen.findAllByTestId("promo-panel"))[0]!;
    expect(within(panel).getByText(/Preview link \(not final\)/)).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Print flyer/ })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /Download picture/ })).toBeNull();
    expect(within(panel).queryByRole("img", { name: /^QR code/ })).toBeNull();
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
