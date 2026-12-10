import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ShellFallback from "@/components/community/ShellFallback";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_FIXTURE_COMMUNITY_ID as CID,
  DEMO_FIXTURE_PUBLIC_VISITS as VISITS,
  DEMO_FIXTURE_TOKENS as TOKENS,
  demoPublicScheduling,
  resetDemoScheduling,
  setDemoClock,
} from "@/features/scheduling/demo";
import { SchedulingApiError } from "@/features/scheduling/types";
import { resetManager } from "@/features/manager/store";
import { partnerships, business } from "@/content";
import CommunityApp from "@/components/community/CommunityApp";
import CommunityPage from "@/components/community/CommunityPage";
import VisitPage from "@/components/community/VisitPage";
import StatusPage from "@/components/community/StatusPage";
import {
  deadlineSentence,
  parseCommunityPath,
  privateQuoteHref,
  statusHref,
  validateRequest,
  EMPTY_REQUEST,
} from "@/components/community/lib";
import { Route as ShellRoute } from "@/routes/community.$";
import { Route as PrivacyRoute } from "@/routes/privacy";

const NOW = new Date("2026-12-07T15:00:00.000Z"); // Monday 10:00 in Georgia
let mutableNow = NOW;

const shell = (ui: ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {ui}
  </QueryClientProvider>
);
const mount = (ui: ReactElement) => render(shell(ui));

beforeEach(() => {
  mutableNow = NOW;
  setDemoClock(() => mutableNow);
  resetManager();
  resetDemoScheduling();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setDemoClock(null);
});

const text = () => document.body.textContent ?? "";

describe("path parsing", () => {
  it.each([
    ["/community", { kind: "index" }],
    ["/community/", { kind: "index" }],
    ["/community/fixture-oak-ridge", { kind: "community", communityId: "fixture-oak-ridge" }],
    ["/community/fixture-oak-ridge/", { kind: "community", communityId: "fixture-oak-ridge" }],
    ["/community/abc/visit/v-1", { kind: "visit", communityId: "abc", visitId: "v-1" }],
    ["/community/abc/visit/v-1/", { kind: "visit", communityId: "abc", visitId: "v-1" }],
    ["/community/status", { kind: "status" }],
    ["/community/status/", { kind: "status" }],
    ["/community/status/#secret", { kind: "status" }],
    ["/community/abc?x=1", { kind: "community", communityId: "abc" }],
    ["/community/abc/visit", { kind: "not-found" }],
    ["/community/abc/visit/v/extra", { kind: "not-found" }],
    ["/community/abc/other/v", { kind: "not-found" }],
    ["/community/status/extra", { kind: "not-found" }],
    ["/community/bad id", { kind: "not-found" }],
    ["/community/%E0%A4%A", { kind: "not-found" }],
    ["/community/" + "a".repeat(65), { kind: "not-found" }],
    ["/elsewhere/abc", { kind: "not-found" }],
  ])("%s", (path, expected) => {
    expect(parseCommunityPath(path)).toEqual(expected);
  });

  it("builds the status link with the token only in the fragment", () => {
    const link = statusHref("tok_abcdef12", "https://x.test");
    expect(link).toBe("https://x.test/community/status/#tok_abcdef12");
    expect(new URL(link).search).toBe("");
    expect(new URL(link).pathname).not.toContain("tok_");
  });

  it("keeps attribution in the existing ?ref= shape only for well-formed partner codes", () => {
    expect(privateQuoteHref("ABCDEFGHJK")).toBe("/request-quote?ref=ABCDEFGHJK");
    expect(privateQuoteHref(CID)).toBe("/request-quote");
    expect(privateQuoteHref()).toBe("/request-quote");
  });

  it("formats the decision deadline in Georgia time", () => {
    // Wed Dec 9 2026 17:00 Georgia (EST) = 22:00Z
    // Always weekday AND date, however near the deadline is
    expect(deadlineSentence("2026-12-09T22:00:00.000Z")).toBe(
      "Decision by Wednesday, December 9 at 5 PM.",
    );
    expect(deadlineSentence("2026-12-24T22:30:00.000Z")).toContain(
      "Thursday, December 24 at 5:30 PM",
    );
  });
});

describe("pre-hydration shell", () => {
  it("shows Bob's name and a way to reach him, a no-script message, and no visit or personal details", () => {
    const html = renderToStaticMarkup(
      <>
        <ShellFallback heading />
      </>,
    );
    expect(html).toContain(business.name.replace("'", "&#x27;"));
    expect(html).toContain(business.phoneDisplay);
    expect(html).toMatch(/Call Bob/);
    expect(html).toMatch(/Text Bob/);
    expect(html).toMatch(/needs JavaScript/);
    // neutral: the one shell serves status pages too, so it must not claim a "community page" or visit times
    expect(html).toContain("Loading this page");
    expect(html).not.toMatch(/community page|visit times|request an appointment/i);
    expect(html).not.toMatch(/\$\d|Decision by|Request a time|Reference/);
  });
  it("the route prerenders the app eagerly and keeps the lazy browser chunk", () => {
    const src = readFileSync("src/routes/community.$.tsx", "utf8");
    expect(src).toMatch(/import\.meta\.env\.SSR \? CommunityAppEager : CommunityAppLazy/);
  });
});

describe("router shell", () => {
  it("is noindex, nofollow and no-referrer in every environment", () => {
    const meta = (ShellRoute.options.head as unknown as () => { meta: Record<string, string>[] })()
      .meta;
    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    expect(meta).toContainEqual({ name: "referrer", content: "no-referrer" });
  });

  it("renders the right page for the current path (and a friendly not-found for others)", async () => {
    window.history.replaceState(null, "", `/community/${CID}`);
    const a = mount(<CommunityApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /Oak Ridge Commons/ }),
    ).toBeVisible();
    a.unmount();

    window.history.replaceState(null, "", "/community/does-not-exist");
    mount(<CommunityApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /couldn't find that community page/i }),
    ).toBeVisible();
  });

  it("shows a friendly page for a malformed path and the index", async () => {
    window.history.replaceState(null, "", "/community/a/b/c/d");
    mount(<CommunityApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /couldn't find that page/i }),
    ).toBeVisible();
    cleanup();
    window.history.replaceState(null, "", "/community/");
    mount(<CommunityApp />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Community detailing" }),
    ).toBeVisible();
  });
});

describe("community page", () => {
  it("lists proposed and confirmed visits in date order with exact public details", async () => {
    mount(<CommunityPage communityId={CID} />);
    await screen.findByRole("heading", { level: 1, name: /Oak Ridge Commons/ });
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByText("Proposed")).toBeVisible();
    expect(within(cards[1]!).getByText("Confirmed")).toBeVisible();
    expect(within(cards[0]!).getByText(/\$65 per vehicle · about 45 min/)).toBeVisible();
    expect(within(cards[0]!).getByText("Decision by")).toBeVisible();
    expect(within(cards[0]!).getByText("Wednesday, December 9 at 12 PM")).toBeVisible();
    expect(text()).not.toMatch(/Confirmed by/);
    expect(within(cards[0]!).getByRole("link", { name: /Request a time/ })).toHaveAttribute(
      "href",
      `/community/${CID}/visit/${VISITS.proposed}`,
    );
    // confirmed: going ahead, the action directly books
    expect(within(cards[1]!).getByText("Book by")).toBeVisible();
    // the explanation of proposed vs confirmed is said ONCE above the list, not repeated on every card
    expect(within(cards[1]!).queryByText(/This visit is going ahead/)).toBeNull();
    expect(within(cards[0]!).queryByText(/provisional/i)).toBeNull();
    const key = screen.getByTestId("visit-key");
    expect(key).toHaveTextContent(/Proposed:.*provisional/);
    expect(key).toHaveTextContent(/Confirmed:.*going ahead/);
    expect(within(cards[1]!).getByRole("link", { name: /Book a time/ })).toHaveAttribute(
      "href",
      `/community/${CID}/visit/${VISITS.confirmed}`,
    );
    expect(within(cards[1]!).queryByRole("link", { name: /Request a time/ })).toBeNull();
    expect(text()).toMatch(/Rear of the clubhouse parking lot/);
    expect(text()).not.toMatch(/fixture-visit-closed/);
  });

  it("shows the inactive state, with no waiting list or notify-me form", async () => {
    await demoPublicScheduling.getCommunity(CID); // seed
    mutableNow = new Date("2027-02-01T15:00:00.000Z");
    mount(<CommunityPage communityId={CID} />);
    const box = await screen.findByTestId("community-inactive");
    expect(box).toHaveTextContent(
      "Our next community detailing date will be posted here when available.",
    );
    expect(box).toHaveTextContent("Need your vehicle detailed sooner? Request a private detail.");
    expect(within(box).getByRole("link", { name: "Request a private detail" })).toHaveAttribute(
      "href",
      "/request-quote",
    );
    expect(document.querySelector("form, input[type=email], input[type=tel]")).toBeNull();
    expect(text()).not.toMatch(/notify|waiting list|waitlist|subscribe/i);
    expect(text()).toContain(business.phoneDisplay);
  });

  it("never shows resident personal details", async () => {
    mount(<CommunityPage communityId={CID} />);
    await screen.findAllByRole("article");
    expect(text()).not.toMatch(/Riley|Casey|Jordan|Morgan|Sample resident|555-014/);
  });
});

describe("visit page", () => {
  it("proposed: one clear sentence, deadline, details and large time chips", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    expect(await screen.findByTestId("visit-lead")).toHaveTextContent(
      "Choose a time that works for you. This visit is proposed, so your appointment is provisional.",
    );
    expect(screen.getByTestId("visit-deadline")).toHaveTextContent(
      "Decision by Wednesday, December 9 at 12 PM.",
    );
    expect(text()).toMatch(/Park in the marked spaces behind the clubhouse/);
    expect(text()).toMatch(/Express Interior Refresh/);
    expect(text()).toMatch(/Not suited to heavily soiled interiors/);
    expect(text()).toMatch(/\$65 per vehicle/);
    expect(text()).not.toMatch(/Your appointment is confirmed/);
  });

  it("slot chips: taken times are disabled with accessible text, free times are selectable", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    const group = await screen.findByRole("group", { name: /Choose your time/ });
    const radios = within(group).getAllByRole("radio");
    expect(radios.length).toBeGreaterThan(2);
    const taken = radios.filter((r) => (r as HTMLInputElement).disabled);
    expect(taken.length).toBe(2); // the two fixture requests
    // one clean phrase: "<time> Not available" (no stray comma, no duplicated "unavailable")
    expect(taken[0]).toHaveAccessibleName(/^\d{1,2}:\d{2} [AP]M Not available$/);
    const free = radios.find((r) => !(r as HTMLInputElement).disabled)!;
    fireEvent.click(free);
    expect((free as HTMLInputElement).checked).toBe(true);
  });

  it("confirmed visit says so unmistakably", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.confirmed} />);
    expect(await screen.findByTestId("visit-lead")).toHaveTextContent("This visit is going ahead.");
    expect(screen.getByTestId("visit-deadline")).toHaveTextContent(
      "Your appointment is confirmed as soon as you book.",
    );
    expect(screen.getAllByText("Confirmed").length).toBeGreaterThan(0);
    expect(text()).not.toMatch(/provisional|Decision by|proposed/i);
    // label, behaviour and stored status agree: "Book this time", never "Request this time"
    expect(screen.getByRole("button", { name: "Book this time" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Request this time/ })).toBeNull();
  });

  it("closed visit: respectful explanation, links to the community page and private quote, no form", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.closed} />);
    const box = await screen.findByTestId("visit-closed");
    expect(box).toHaveTextContent(
      "This proposed community visit will not be going ahead. You're welcome to request an individual detailing appointment or check the community page for future dates.",
    );
    expect(within(box).getByRole("link", { name: "Check the community page" })).toHaveAttribute(
      "href",
      `/community/${CID}`,
    );
    expect(within(box).getByRole("link", { name: "Request a private detail" })).toHaveAttribute(
      "href",
      "/request-quote",
    );
    expect(document.querySelector("form")).toBeNull();
  });

  it("expired visit (deadline passed): same explanation, no silent move to another date", async () => {
    await demoPublicScheduling.getCommunity(CID);
    mutableNow = new Date("2026-12-09T20:00:00.000Z"); // after the 12:00 deadline
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    const box = await screen.findByTestId("visit-expired");
    expect(box).toHaveTextContent("will not be going ahead");
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelector('a[href*="/visit/"]')).toBeNull(); // no link to another date
  });

  it("not found for unknown visits and communities", async () => {
    mount(<VisitPage communityId={CID} visitId="nope" />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /couldn't find that visit/i }),
    ).toBeVisible();
    cleanup();
    mount(<VisitPage communityId="nope" visitId={VISITS.proposed} />);
    expect(
      await screen.findByRole("heading", { level: 1, name: /couldn't find that visit/i }),
    ).toBeVisible();
  });

  it("states that online requests are not open when the visit is not bookable", async () => {
    const real = demoPublicScheduling.getVisit.bind(demoPublicScheduling);
    vi.spyOn(demoPublicScheduling, "getVisit").mockImplementation(async (c, v) => {
      const r = await real(c, v);
      return { ...r, visit: { ...r.visit, bookingOpen: false } };
    });
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    expect(await screen.findByText("Online requests are not open yet.")).toBeVisible();
    expect(document.querySelector("form")).toBeNull();
  });
});

describe("request validation", () => {
  const ok = {
    ...EMPTY_REQUEST,
    slotIndex: 2,
    name: "Pat Example",
    phone: "(770) 555-0199",
    vehicle: "Honda Civic",
    suitable: true,
  };
  it("accepts a complete request", () => {
    expect(validateRequest(ok, { needsSuitability: true })).toEqual({});
  });
  it("requires time, name, phone, vehicle, and suitability only when the service has text", () => {
    const e = validateRequest(EMPTY_REQUEST, { needsSuitability: true });
    expect(Object.keys(e).sort()).toEqual(["name", "phone", "slot", "suitable", "vehicle"]);
    expect(validateRequest({ ...ok, suitable: false }, { needsSuitability: false })).toEqual({});
  });
  it("checks phone, email and note length", () => {
    const e = validateRequest(
      { ...ok, phone: "12345", email: "nope", notes: "x".repeat(201) },
      { needsSuitability: false },
    );
    expect(Object.keys(e).sort()).toEqual(["email", "notes", "phone"]);
  });
});

async function fillForm(opts: { slotLabel?: RegExp } = {}) {
  const group = await screen.findByRole("group", { name: /Choose your time/ });
  const free = within(group)
    .getAllByRole("radio")
    .filter((r) => !(r as HTMLInputElement).disabled);
  fireEvent.click(
    opts.slotLabel ? free.find((r) => opts.slotLabel!.test(r.getAttribute("id") ?? ""))! : free[0]!,
  );
  fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: "Pat Example" } });
  fireEvent.change(screen.getByLabelText(/Mobile phone/), { target: { value: "(770) 555-0199" } });
  fireEvent.change(screen.getByLabelText(/Vehicle make and model/), {
    target: { value: "Honda Civic" },
  });
  fireEvent.click(screen.getByLabelText(/My vehicle is suitable for the maintenance service/));
  return free;
}
const submit = (name: RegExp = /Request this time/) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("request form", () => {
  it("shows an error summary and does not call the server when incomplete", async () => {
    const spy = vi.spyOn(demoPublicScheduling, "requestSlot");
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await screen.findByRole("group", { name: /Choose your time/ });
    submit();
    const summary = await screen.findByTestId("request-error-summary");
    expect(summary).toHaveTextContent(/answers need attention/);
    expect(within(summary).getByText(/Appointment time: Choose an appointment time/)).toBeVisible();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("request-result")).toBeNull();
  });

  it("has one qualifying checkbox, optional fields and no account/address/payment fields", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await screen.findByRole("group", { name: /Choose your time/ });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByLabelText(/Notes for Bob/)).toHaveAttribute("maxlength", "200");
    expect(text()).not.toMatch(/password|apartment|street address|card number/i);
    expect(screen.getAllByRole("link", { name: "Request a private detail" })[0]).toHaveAttribute(
      "href",
      "/request-quote",
    );
  });

  it("reserves only after success and shows a received (never booked) result with a private link", async () => {
    const spy = vi.spyOn(demoPublicScheduling, "requestSlot");
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await fillForm();
    expect(spy).not.toHaveBeenCalled();
    submit();
    const heading = await screen.findByTestId("result-heading");
    expect(heading).toHaveTextContent("Your request is received.");
    expect(spy).toHaveBeenCalledTimes(1);
    const result = screen.getByTestId("request-result");
    expect(result.textContent).not.toMatch(/booked|you're booked/i);
    expect(heading.textContent).not.toMatch(/confirmed/i);
    expect(screen.getByTestId("status-badge")).toHaveTextContent("Not confirmed yet");
    expect(result).toHaveTextContent("Requested time");
    expect(result).toHaveTextContent("not guaranteed");
    expect(screen.getByTestId("result-ref").textContent).toMatch(/^BMD-/);
    expect(result).toHaveTextContent("Oak Ridge Commons");
    expect(result).toHaveTextContent("$65");
    expect(result).toHaveTextContent("Decision by");
    expect(result).toHaveTextContent("not a confirmed appointment yet");
    expect(result).toHaveTextContent(business.phoneDisplay);
    const link = (screen.getByLabelText("Private status link") as HTMLInputElement).value;
    expect(link).toMatch(/\/community\/status\/#[A-Za-z0-9_-]+$/);
    expect(new URL(link).search).toBe("");
    expect(screen.getByTestId("status-link-guidance")).toHaveTextContent(
      "Save this link to check whether your appointment is confirmed. Keep it private—it gives access to your appointment details.",
    );
    expect(screen.getByRole("button", { name: "Copy private link" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open status page" })).toHaveAttribute(
      "rel",
      expect.stringContaining("noreferrer"),
    );
    expect(result.textContent).not.toMatch(
      /we('| ha)ve (sent|emailed|texted)|email(ed)? (you|sent)|text(ed)? you/i,
    );
    expect(result.textContent).not.toMatch(/Pat Example|555-0199|Honda Civic/); // no echo of typed details
    // the typed details are gone from the page
    expect(document.querySelector("form")).toBeNull();
  });

  it("says confirmed only when the returned status is confirmed", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.confirmed} />);
    await fillForm();
    submit(/Book this time/);
    expect(await screen.findByTestId("result-heading")).toHaveTextContent(
      "Your appointment is confirmed.",
    );
    const result = screen.getByTestId("request-result");
    expect(result).not.toHaveTextContent(/request is received|provisional|Decision by/i);
    expect(screen.getByTestId("status-link-guidance")).toHaveTextContent("Keep it private");
  });

  it("slot_taken keeps what was typed, marks the time unavailable and asks for another", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    const free = await fillForm();
    const chosen = free[0] as HTMLInputElement;
    // someone else takes it first (the page still shows it free)
    const v = (await demoPublicScheduling.getVisit(CID, VISITS.proposed)).visit;
    await demoPublicScheduling.requestSlot(CID, VISITS.proposed, {
      slotIndex: Number(chosen.id.replace("slot-", "")),
      name: "Other Person",
      phone: "(770) 555-0100",
      vehicle: "Car",
      suitableConfirmed: true,
      requestId: "other-1",
    });
    expect(v.slots.length).toBeGreaterThan(0);
    submit();
    const note = await screen.findByTestId("request-notice");
    expect(note).toHaveTextContent(
      "That time has just been taken. Please choose another available appointment.",
    );
    expect(screen.queryByTestId("request-result")).toBeNull();
    expect(screen.getByLabelText(/Your name/)).toHaveValue("Pat Example");
    expect(screen.getByLabelText(/Mobile phone/)).toHaveValue("(770) 555-0199");
    expect(screen.getByLabelText(/Vehicle make and model/)).toHaveValue("Honda Civic");
    expect((document.getElementById(chosen.id) as HTMLInputElement).disabled).toBe(true);
    expect((document.getElementById(chosen.id) as HTMLInputElement).checked).toBe(false);
  });

  it("a rate-limited booking (429) scrolls to and focuses the alert, and its wait matches the server's ten minutes", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await fillForm();
    vi.spyOn(demoPublicScheduling, "requestSlot").mockRejectedValue(
      new SchedulingApiError("rate_limited", ""),
    );
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    submit();
    const note = await screen.findByTestId("request-notice");
    expect(note).toHaveTextContent("Too many attempts. Please wait about ten minutes");
    expect(note.textContent).not.toMatch(/a minute/);
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(scroll).toHaveBeenCalled();
  });

  it("the booking wait follows a readable Retry-After (seconds), else about ten minutes", async () => {
    const { describeSchedulingError } = await import("@/features/scheduling");
    expect(describeSchedulingError(new SchedulingApiError("rate_limited", ""))).toContain(
      "about ten minutes",
    );
    expect(describeSchedulingError(new SchedulingApiError("rate_limited", "", 60))).toContain(
      "wait a minute",
    );
    expect(describeSchedulingError(new SchedulingApiError("rate_limited", "", 900))).toContain(
      "about 15 minutes",
    );
  });

  it("inline action links in the form and status pages are at least 44px tall targets", () => {
    for (const f of ["RequestForm", "StatusPage", "CommunityPage", "appointment"]) {
      const src = readFileSync(`src/components/community/${f}.tsx`, "utf8");
      for (const m of src.matchAll(/className="([^"]*underline underline-offset-4[^"]*)"/g))
        expect(m[1], `${f}: ${m[1]}`).toMatch(/min-h-11/);
    }
  });

  it("a failed submit moves focus to the error summary, and the time error is linkable to a selectable time", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await screen.findByRole("group", { name: /Choose your time/ });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    submit();
    const summary = await screen.findByTestId("request-error-summary");
    await waitFor(() => expect(document.activeElement).toBe(summary));
    expect(scroll).toHaveBeenCalled();
    // the "Appointment time" entry is a real link that lands on a time you can pick (not a disabled one)
    fireEvent.click(within(summary).getByRole("link", { name: /Appointment time/ }));
    const active = document.activeElement as HTMLInputElement;
    expect(active.name).toBe("slot");
    expect(active.disabled).toBe(false);
    // and a field error link focuses its field
    fireEvent.click(within(summary).getByRole("link", { name: /Your name:/ }));
    expect(document.activeElement).toBe(screen.getByLabelText(/Your name/));
  });

  it("when the LAST time is taken the form and typed details stay, with a specific message and other routes", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    const free = await fillForm();
    const chosen = free[0] as HTMLInputElement;
    // every other free time goes first, then the chosen one (the page still shows them free)
    for (const [i, r] of free.entries()) {
      await demoPublicScheduling.requestSlot(CID, VISITS.proposed, {
        slotIndex: Number(r.id.replace("slot-", "")),
        name: `Other ${i}`,
        phone: "(770) 555-0100",
        vehicle: "Car",
        suitableConfirmed: true,
        requestId: `other-${i}`,
      });
    }
    submit();
    const note = await screen.findByTestId("request-notice");
    expect(note).toHaveTextContent("That time has just been taken, and no other times are left");
    expect(screen.queryByTestId("request-result")).toBeNull();
    // typed details kept, form still there (not swapped for a bare "all booked" panel)
    expect(screen.getByLabelText(/Your name/)).toHaveValue("Pat Example");
    expect(screen.getByLabelText(/Mobile phone/)).toHaveValue("(770) 555-0199");
    expect(screen.getByLabelText(/Vehicle make and model/)).toHaveValue("Honda Civic");
    const none = await screen.findByTestId("request-no-times");
    expect(within(none).getByRole("link", { name: "Check the community page" })).toBeVisible();
    expect(within(none).getByRole("link", { name: "Request a private detail" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Request this time/ })).toBeDisabled();
    expect((document.getElementById(chosen.id) as HTMLInputElement).disabled).toBe(true);
  });

  it("a confirmed booking shows time, price, duration, parking, contact and the keep-details actions straight away", async () => {
    mount(<VisitPage communityId={CID} visitId={VISITS.confirmed} />);
    await fillForm();
    submit(/Book this time/);
    const result = await screen.findByTestId("request-result");
    expect(screen.getByTestId("status-badge")).toHaveTextContent("Confirmed");
    expect(result).toHaveTextContent("Your time");
    expect(result).not.toHaveTextContent("Requested time");
    expect(result).toHaveTextContent("Oak Ridge Commons");
    expect(result).toHaveTextContent("$65");
    expect(result).toHaveTextContent("About 45 min");
    expect(screen.getByTestId("where-to-park")).toHaveTextContent(/Park /);
    expect(result).toHaveTextContent("Contact Bob to make changes");
    expect(screen.getByRole("button", { name: "Copy details" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save details" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add to calendar" })).toBeVisible();
    expect(result).toHaveTextContent(/one-time copy[\s\S]*won't update/);
    expect(screen.getByRole("button", { name: "Copy private link" })).toBeVisible();
  });

  it("shows the disabled state and NO success screen when the server says disabled", async () => {
    vi.spyOn(demoPublicScheduling, "requestSlot").mockRejectedValue(
      new SchedulingApiError("disabled", "closed"),
    );
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await fillForm();
    submit();
    expect(await screen.findByTestId("request-notice")).toHaveTextContent(
      "Online requests are not open yet.",
    );
    expect(screen.queryByTestId("request-result")).toBeNull();
    expect(screen.getByRole("button", { name: /Request this time/ })).toBeDisabled();
    expect(screen.getByLabelText(/Your name/)).toHaveValue("Pat Example");
  });

  it("is duplicate-tap safe: one call while pending", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const real = demoPublicScheduling.requestSlot.bind(demoPublicScheduling);
    const spy = vi.spyOn(demoPublicScheduling, "requestSlot").mockImplementation(async (...a) => {
      await gate;
      return real(...a);
    });
    mount(<VisitPage communityId={CID} visitId={VISITS.proposed} />);
    await fillForm();
    submit();
    submit();
    submit();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /Sending your request/ })).toBeDisabled();
    await act(async () => release());
    await screen.findByTestId("request-result");
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("status page", () => {
  const open = (hashOrQuery: string) =>
    window.history.replaceState({ k: 1 }, "", `/community/status/${hashOrQuery}`);

  it("reads the token from the fragment and KEEPS it in the address bar (the address is the saved link)", async () => {
    window.sessionStorage.clear();
    open(`#${TOKENS.requested}`);
    const spy = vi.spyOn(demoPublicScheduling, "getStatus");
    mount(<StatusPage />);
    expect(await screen.findByTestId("status-requested")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your request is received.",
    );
    expect(text()).toMatch(/not a confirmed appointment yet\. Decision by .* at /);
    expect(text()).toMatch(/not guaranteed/);
    expect(text()).toContain(
      "Save this link to check whether your appointment is confirmed. Keep it private—it gives access to your appointment details.",
    );
    // the promise above is TRUE: the address bar still carries the token, nothing replaced it
    expect(window.location.hash).toBe(`#${TOKENS.requested}`);
    expect(window.history.state).toEqual({ k: 1 });
    expect(spy).toHaveBeenCalledWith(TOKENS.requested);
    expect(text()).not.toContain(TOKENS.requested);
    // never in browser storage
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.length).toBe(0);
  });

  it("Copy private link copies the exact address that reopens this appointment, and a reload keeps working", async () => {
    open(`#${TOKENS.requested}`);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    mount(<StatusPage />);
    await screen.findByTestId("status-requested");
    const field = screen.getByLabelText("Private status link") as HTMLInputElement;
    expect(field.value).toBe(`${window.location.origin}/community/status/#${TOKENS.requested}`);
    fireEvent.click(screen.getByRole("button", { name: "Copy private link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(field.value));
    expect(await screen.findByText("Private link copied.")).toBeVisible();
    // the copied address, opened in a fresh page, restores the appointment
    cleanup();
    open(`#${TOKENS.requested}`);
    mount(<StatusPage />);
    expect(await screen.findByTestId("status-requested")).toBeVisible();
  });

  it("another private link pasted into the same tab replaces the first at once", async () => {
    open(`#${TOKENS.requested}`);
    mount(<StatusPage />);
    expect(await screen.findByTestId("status-requested")).toBeVisible();
    window.history.replaceState(null, "", `/community/status/#${TOKENS.confirmed}`);
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(await screen.findByTestId("status-confirmed")).toBeVisible();
    expect(screen.queryByTestId("status-requested")).toBeNull();
    // and an unknown one never shows the previous reservation
    window.history.replaceState(null, "", "/community/status/#AAAAAAAAAAAAAAAAAAAA");
    act(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "We couldn't find that appointment." }),
    ).toBeVisible();
    expect(screen.queryByTestId("status-confirmed")).toBeNull();
  });

  it("a token in the path or query string is ignored (fragment only) and the page explains what is needed", async () => {
    const spy = vi.spyOn(demoPublicScheduling, "getStatus");
    window.history.replaceState(null, "", `/community/status/?token=${TOKENS.requested}`);
    mount(<StatusPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Open your private status link." }),
    ).toBeVisible();
    expect(text()).not.toMatch(/couldn't find/i); // guidance, not blame
    expect(spy).not.toHaveBeenCalled();
  });

  it("a status read that is rate limited says to try again shortly, not 'couldn't find'", async () => {
    open(`#${TOKENS.requested}`);
    vi.spyOn(demoPublicScheduling, "getStatus").mockRejectedValue(
      new SchedulingApiError("rate_limited", ""),
    );
    mount(<StatusPage />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Please try again shortly." }),
    ).toBeVisible();
    expect(text()).not.toMatch(/couldn't find that appointment/i);
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(text()).toMatch(/wait about ten minutes/);
    expect(text()).not.toMatch(/a minute/);
  });

  it("re-checks when the page comes back and on 'Check again', so an owner confirmation appears without a reload", async () => {
    open(`#${TOKENS.requested}`);
    const real = await demoPublicScheduling.getStatus(TOKENS.requested);
    const spy = vi.spyOn(demoPublicScheduling, "getStatus");
    mount(<StatusPage />);
    expect(await screen.findByTestId("status-requested")).toBeVisible();
    expect(spy).toHaveBeenCalledTimes(1);
    // owner confirms; the resident returns to the tab
    spy.mockResolvedValue({ ...real, status: "confirmed", visitStatus: "confirmed" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByTestId("status-confirmed")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your appointment is confirmed.",
    );
    expect(screen.getByTestId("status-badge")).toHaveTextContent("Confirmed");
    expect(screen.getByText("Update: your appointment is now confirmed.")).toBeInTheDocument();
    // the explicit control works too (and a failed re-check keeps the last answer, with an honest note)
    spy.mockRejectedValue(new SchedulingApiError("rate_limited", ""));
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText(/Too many checks just now/)).toBeVisible();
    expect(screen.getByText(/try again in about ten minutes/)).toBeVisible();
    expect(screen.getByTestId("status-confirmed")).toBeVisible();
  });

  it("confirmed: full public details, save, calendar and contact (no other residents)", async () => {
    open(`#${TOKENS.confirmed}`);
    mount(<StatusPage />);
    const box = await screen.findByTestId("status-confirmed");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Your appointment is confirmed.",
    );
    expect(box).toHaveTextContent("Oak Ridge Commons");
    expect(box).toHaveTextContent("Your time");
    expect(box).not.toHaveTextContent("Requested time");
    expect(screen.getByTestId("status-badge")).toHaveTextContent("Confirmed");
    expect(box).toHaveTextContent("About 45 min");
    expect(box).toHaveTextContent("Agreed price");
    expect(box).toHaveTextContent("$65");
    expect(box).toHaveTextContent("Park in the marked spaces behind the clubhouse");
    expect(box).toHaveTextContent(/BMD-/);
    expect(screen.getByRole("button", { name: "Copy details" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save details" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add to calendar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy private link" })).toBeVisible();
    expect(text()).toMatch(/won't update if anything changes/);
    expect(text()).toMatch(/Contact Bob to make changes/);
    expect(text()).not.toMatch(/Riley|Casey|Jordan|Morgan/);
  });

  it("invalid or unknown token: safe generic message, no detail about existence", async () => {
    open("#not-a-real-token-value");
    mount(<StatusPage />);
    await screen.findByRole("heading", { level: 1, name: "We couldn't find that appointment." });
    cleanup();
    open("#x"); // too short to be a token: never sent to the server
    const spy = vi.spyOn(demoPublicScheduling, "getStatus");
    mount(<StatusPage />);
    await screen.findByRole("heading", { level: 1, name: "We couldn't find that appointment." });
    expect(spy).not.toHaveBeenCalled();
  });

  it("visit not proceeding: respectful message with links, no other date", async () => {
    open(`#${TOKENS.requested}`);
    await demoPublicScheduling.getStatus(TOKENS.requested); // seed
    mutableNow = new Date("2026-12-09T20:00:00.000Z"); // past the deadline
    mount(<StatusPage />);
    const box = await screen.findByTestId("status-closed");
    expect(box).toHaveTextContent("will not be going ahead");
    expect(within(box).getByRole("link", { name: "Check the community page" })).toHaveAttribute(
      "href",
      `/community/${CID}`,
    );
    expect(within(box).getByRole("link", { name: "Request a private detail" })).toBeVisible();
  });
});

describe("privacy and partnerships copy", () => {
  it("privacy page describes the reservation workflow", () => {
    const Page = PrivacyRoute.options.component as () => ReactElement;
    render(<Page />);
    const t = text();
    expect(t).toContain("Community appointment requests");
    expect(t).toMatch(/name, mobile phone number and vehicle make and model/);
    expect(t).toMatch(/email address, vehicle color and a short note/);
    expect(t).toMatch(/private status link/);
    expect(t).toMatch(/reference number alone does not give access/);
    expect(t).toMatch(/retention setting/i);
    expect(t).toMatch(/does not automatically send residents emails or text messages/);
    expect(t).toMatch(/no analytics or tracking scripts/);
    expect(t).toMatch(/does not take payment/);
  });

  it("partnerships copy explains the model without making promises", () => {
    const all = JSON.stringify(partnerships);
    expect(all).toMatch(/dedicated (community )?page/i);
    expect(all).toMatch(/request an appointment time/i);
    expect(all).toMatch(/do(n't| not) manage bookings|no booking for your/i);
    expect(all).not.toMatch(
      /weekly|every (week|month)|guarantee|revenue|fully insured|compliant|compliance|we will be there/i,
    );
  });

  it("community components use no storage, analytics or third-party URLs", () => {
    for (const f of [
      "CommunityApp",
      "CommunityPage",
      "VisitPage",
      "RequestForm",
      "ResultPanel",
      "StatusPage",
      "parts",
      "lib",
      "appointment",
      "ShellFallback",
    ]) {
      const src = readFileSync(
        `src/components/community/${f}.${f === "lib" ? "ts" : "tsx"}`,
        "utf8",
      );
      expect(src, f).not.toMatch(/localStorage|indexedDB|document\.cookie/);
      // the private status token lives in the URL fragment only, never in browser storage
      expect(src, f).not.toMatch(/sessionStorage/);
      expect(src, f).not.toMatch(/history\.(replace|push)State/);
      expect(src, f).not.toMatch(/console\.(log|info|debug)/);
      expect(src, f).not.toMatch(/https?:\/\/(?!maps\.apple)/);
    }
  });
});
