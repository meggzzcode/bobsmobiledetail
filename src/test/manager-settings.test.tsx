import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { HealthCard, RetentionCard } from "@/components/manager/SettingsCards";
import { DEMO_HEALTH, healthRows, type HealthReport } from "@/features/manager/health";
import { resetManager } from "@/features/manager/store";
import { seedToManualInput } from "@/features/manager/convert";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import { toPartnershipSeed } from "@/features/toolkit/fill";
import { addManual, inquirySource } from "@/features/manager/store";

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );

afterEach(() => resetManager());

describe("retention card (demo parity)", () => {
  it("shows the default and saves a new number of days", async () => {
    wrap(<RetentionCard />);
    expect(await screen.findByTestId("retention-source")).toHaveTextContent(
      "deleted after 365 days",
    );
    expect(screen.getByTestId("retention-source")).toHaveTextContent("default from your website");
    const days = screen.getByLabelText("Days to keep finished inquiries");
    const save = screen.getByRole("button", { name: "Save retention setting" });
    expect(save).toBeDisabled(); // nothing changed yet
    fireEvent.change(days, { target: { value: "10" } });
    expect(screen.getByText(/Enter a whole number from 30 to 3650/)).toBeInTheDocument();
    expect(save).toBeDisabled();
    fireEvent.change(days, { target: { value: "90" } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.getByTestId("retention-source")).toHaveTextContent("deleted after 90 days"),
    );
    expect(screen.getByTestId("retention-source")).toHaveTextContent("You chose this");
  });

  it("indefinite keeping warns and needs an explicit approval tick", async () => {
    wrap(<RetentionCard />);
    await screen.findByTestId("retention-source");
    fireEvent.click(screen.getByLabelText(/Keep history indefinitely/));
    expect(screen.getByText(/stay stored until you delete each record yourself/)).toBeVisible();
    const save = screen.getByRole("button", { name: "Save retention setting" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/I approve keeping customer history indefinitely/));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.getByTestId("retention-source")).toHaveTextContent("kept indefinitely"),
    );
  });
});

describe("system health", () => {
  it("renders every check in words and says a set key is not proof it is valid", async () => {
    wrap(<HealthCard />);
    expect(await screen.findByTestId("health-summary")).toBeInTheDocument();
    for (const id of ["database", "schema", "turnstile-secret", "turnstile-verify", "submissions"])
      expect(screen.getByTestId(`health-${id}`)).toBeInTheDocument();
    expect(
      screen.getAllByText(/does not mean valid|not that it is correct/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Check again/ })).toBeInTheDocument();
    // Never a secret value
    expect(document.body.textContent).not.toMatch(/sk_|0x4AAAA|BEGIN PRIVATE/);
  });

  it("flags problems in plain wording", () => {
    const bad: HealthReport = {
      ...DEMO_HEALTH,
      ok: false,
      checks: {
        ...DEMO_HEALTH.checks,
        database: false,
        schema: { version: 6, required: 8, ok: false },
        turnstileSecret: "missing",
        turnstileVerify: "last-failed",
        submissionsEnabled: true,
        pushConfigured: { vapidPublic: true, vapidPrivate: false, subject: true },
      },
    };
    const rows = Object.fromEntries(healthRows(bad).map((r) => [r.id, r]));
    expect(rows["database"]).toMatchObject({ tone: "bad", value: "Not reachable" });
    expect(rows["schema"]?.value).toBe("Needs updating");
    expect(rows["schema"]?.value).not.toMatch(/v\d/);
    expect(rows["turnstile-secret"]).toMatchObject({ tone: "bad", value: "Not set up" });
    expect(rows["turnstile-verify"]).toMatchObject({ tone: "bad", value: "Failed" });
    expect(rows["push"]?.value).toBe("Partly set up");
    const ok = Object.fromEntries(healthRows(DEMO_HEALTH).map((r) => [r.id, r]));
    // "Set" is information only, never a green "all good" for a key.
    expect(ok["turnstile-secret"]?.tone).toBe("info");
    expect(ok["turnstile-secret"]?.help).toMatch(/does not prove it works/);
  });
});

describe("Growth Toolkit -> manual partnership record", () => {
  const ID = "7f9c24e8-3b1a-4d6e-9a52-0f1e2d3c4b5a";
  it("builds a prospect-stage manual record from public facts only", () => {
    const p = SAMPLE_PACK.prospects[0]!;
    const input = seedToManualInput(toPartnershipSeed(p), ID);
    expect(input).not.toBeNull();
    expect(input).toMatchObject({
      kind: "partnership",
      stage: "prospect",
      leadSource: "other",
      leadSourceNote: "Outbound research",
      org: p.organization,
    });
    expect(input!.note.length).toBeLessThanOrEqual(1000);
    expect(input!.note).toContain("Not yet contacted");
  });

  it("leaves the phone empty when the pack has no single reliable number", () => {
    const p = { ...SAMPLE_PACK.prospects[0]!, publicPhone: null, publicEmail: null };
    const input = seedToManualInput(toPartnershipSeed(p), ID)!;
    expect(input.phone).toBe("");
    expect(input.email).toBe("");
  });

  it("creates the record in the demo store (stage Prospect, nothing sent)", () => {
    const input = seedToManualInput(toPartnershipSeed(SAMPLE_PACK.prospects[0]!), ID)!;
    const rec = addManual(input);
    expect(rec).not.toBe("invalid");
    if (rec === "invalid") return;
    expect(inquirySource.get(rec.id)?.addedBy).toBe("manual");
    expect(rec.kind === "partnership" && rec.extras?.stage).toBe("prospect");
  });
});
