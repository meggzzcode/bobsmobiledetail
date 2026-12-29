/** Each owner switch, flipped, takes the thing off the site. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import servicesRaw from "@/content/services.json";
import plansRaw from "@/content/plans.json";

type Plan = (typeof plansRaw.plans)[number];

function mockPlans(offered: boolean, each: (p: Plan) => boolean = () => true) {
  vi.doMock("@/content/plans.json", () => ({
    default: { offered, plans: plansRaw.plans.map((p) => ({ ...p, offered: each(p) })) },
  }));
}

const PET = {
  id: "pet-hair",
  name: "Pet hair removal",
  active: true,
  appliesTo: ["interior-refresh"],
  includedIn: [],
};

function mockExtras(over: object = {}) {
  vi.doMock("@/content/extras.json", () => ({ default: { extras: [{ ...PET, ...over }] } }));
}

function mockServices(over: object) {
  vi.doMock("@/content/services.json", () => ({
    default: {
      ...servicesRaw,
      services: servicesRaw.services.map((s) =>
        s.id === "interior-refresh" ? { ...s, ...over } : s,
      ),
    },
  }));
}

function live() {
  vi.doMock("@/config/demo", async () => ({
    ...(await vi.importActual<object>("@/config/demo")),
    DEMO_MODE: false,
  }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  for (const m of ["plans", "extras", "services"]) vi.doUnmock(`@/content/${m}.json`);
  vi.doUnmock("@/config/demo");
  vi.doUnmock("@tanstack/react-router");
  vi.doUnmock("@/features/members");
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function plansSection() {
  vi.resetModules();
  const { MaintenancePlans } = await import("@/components/site/plans");
  return render(<MaintenancePlans />);
}

describe("maintenance plan switches", () => {
  it("shows both plans and the text button when on", async () => {
    mockPlans(true);
    await plansSection();
    expect(screen.getByRole("heading", { name: "Monthly" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Twice a month" })).toBeInTheDocument();
    expect(screen.getByText("Text Bob about a plan")).toBeInTheDocument();
  });
  it("the main switch removes the whole section", async () => {
    mockPlans(false);
    const { container } = await plansSection();
    expect(container).toBeEmptyDOMElement();
  });
  it("one plan off removes only that plan; all off removes the section", async () => {
    mockPlans(true, (p) => p.id === "monthly");
    await plansSection();
    expect(screen.getByRole("heading", { name: "Monthly" })).toBeInTheDocument();
    expect(screen.queryByText("Twice a month")).toBeNull();
    cleanup();
    mockPlans(true, () => false);
    const { container } = await plansSection();
    expect(container).toBeEmptyDOMElement();
  });
  it("shows no amounts on the live site while prices are unconfirmed", async () => {
    vi.stubEnv("VITE_APP_ENV", "production");
    vi.stubEnv("VITE_DEMO_MODE", "false");
    mockPlans(true);
    const { container } = await plansSection();
    expect(container.textContent).toContain("Maintenance plans");
    expect(container.textContent).not.toContain("$");
  });
  it("Manager offers no new plan, but a member still shows and can be ended", async () => {
    live();
    mockPlans(false);
    let member: unknown = null;
    vi.doMock("@/features/members", () => ({
      getMember: async () => member,
      saveMember: async () => member,
    }));
    vi.resetModules();
    const { MemberCard } = await import("@/components/manager/MemberCard");
    const props = { id: "Q-AAAAAAAA", name: "Sam Sample", phone: "7705550100", stamp: "" };
    const { container } = render(<MemberCard {...props} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    cleanup();
    member = {
      plan: "Monthly",
      planId: "monthly",
      token: "t",
      visitsPerMonth: 1,
      visitsLeft: 1,
      next: null,
      paused: false,
    };
    render(<MemberCard {...props} />);
    expect(await screen.findByText("End plan")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("add-on and service switches", () => {
  async function advertised() {
    vi.resetModules();
    const { pricingConfig } = await import("@/content");
    const { advertisedExtras } = await import("@/shared/pricing");
    return advertisedExtras(pricingConfig).map((e) => e.id);
  }
  it.each([
    ["on", {}, {}, ["pet-hair"]],
    ["extra off", { active: false }, {}, []],
    ["its only service hidden", {}, { visible: false }, []],
    ["its only service paused", {}, { unavailable: true }, []],
  ])("advertised add-ons: %s", async (_, extra, service, ids) => {
    mockExtras(extra);
    mockServices(service);
    expect(await advertised()).toEqual(ids);
  });

  /** The returning page after a private link (`last` given) or a phone + name match. */
  async function returning(last?: { service: string; extraIds: string[] }) {
    live();
    Element.prototype.scrollIntoView = () => {};
    vi.doMock("@tanstack/react-router", () => ({
      createFileRoute: () => (options: object) => ({ options }),
      Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
    }));
    vi.doMock("@/features/scheduling/turnstile", () => ({ getTurnstileToken: async () => "tok" }));
    const visit = { vehicle: "car", ...last };
    vi.doMock("@/features/members", () => ({
      sendReturning: async () => {},
      lookupReturning: async () => ({
        firstName: "Sam",
        last: { service: "Interior Refresh", vehicle: "car", extraIds: ["pet-hair"] },
      }),
      getPublicPlan: async () => ({
        firstName: "Sam",
        last: { ...visit, date: "2026-12-01", also: "" },
      }),
    }));
    window.location.hash = last ? "#k=x" : "";
    vi.resetModules();
    const { Route } = await import("@/routes/returning-customer");
    const Page = (Route as unknown as { options: { component: ComponentType } }).options.component;
    render(<Page />);
    if (!last) {
      for (const [field, value] of [
        ["Phone number", "7705550100"],
        ["First name", "Sam"],
        ["Last name", "Sample"],
      ] as const)
        fireEvent.change(screen.getAllByLabelText(field)[0]!, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Find my last visit" }));
    }
    await screen.findByText("Welcome back, Sam.");
    window.location.hash = "";
  }

  it("greets a matched customer with the last service and one tap picks it again", async () => {
    mockExtras();
    await returning();
    const last = screen.getByText(/^Last time:/);
    expect(last.textContent).toContain("Interior Refresh, Car");
    fireEvent.click(screen.getByRole("button", { name: "Book it again" }));
    expect(screen.getByRole("radio", { name: /Interior Refresh/ })).toBeChecked();
  });
  it("starts with no vehicle and asks for it and the address before sending", async () => {
    mockExtras();
    live();
    vi.doMock("@tanstack/react-router", () => ({
      createFileRoute: () => (options: object) => ({ options }),
      Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
    }));
    const sendReturning = vi.fn();
    vi.doMock("@/features/members", () => ({ sendReturning }));
    vi.resetModules();
    const { Route } = await import("@/routes/returning-customer");
    const Page = (Route as unknown as { options: { component: ComponentType } }).options.component;
    render(<Page />);
    expect(screen.getByLabelText("Your vehicle")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Request visit" }));
    expect(screen.getByText("Choose your vehicle.")).toBeInTheDocument();
    expect(screen.getByText("Enter the service address or ZIP code.")).toBeInTheDocument();
    expect(sendReturning).not.toHaveBeenCalled();
  });
  it("a matched add-on that is now off is gone", async () => {
    mockExtras({ active: false });
    await returning();
    expect(screen.getByText(/^Last time:/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Pet hair");
  });
  it.each([{ visible: false }, { unavailable: true }])(
    "a matched or member's last service that is %o is not offered again",
    async (off) => {
      mockExtras();
      mockServices(off);
      await returning();
      expect(screen.queryByText("Book it again")).toBeNull();
      cleanup();
      await returning({ service: "Interior Refresh", extraIds: [] });
      expect(screen.queryByText("Book it again")).toBeNull();
      expect(document.body.textContent).not.toContain("Interior Refresh");
    },
  );
});
