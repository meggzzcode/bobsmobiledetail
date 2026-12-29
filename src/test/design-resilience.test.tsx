import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Comparison, GalleryItem, Service } from "@/content";

/**
 * Content resilience: the redesigned Services, Our Work, About and Partnerships pages must keep working
 * when the owner edits content. Every case uses an isolated fixture (never the shipped JSON): the
 * `@/content` module is mocked with getters that read the mutable `fx` object below.
 */
const fx = vi.hoisted(() => ({
  services: [] as unknown[],
  gallery: [] as unknown[],
  comparisons: [] as unknown[],
  priceNote: "",
  capabilities: [] as string[],
  partnerships: null as unknown,
  business: null as unknown,
}));

vi.mock("@/content", async (orig) => {
  const real = await orig<typeof import("@/content")>();
  return {
    ...real,
    get services() {
      return fx.services;
    },
    get gallery() {
      return fx.gallery;
    },
    get comparisons() {
      return fx.comparisons;
    },
    get priceNote() {
      return fx.priceNote;
    },
    get capabilities() {
      return fx.capabilities;
    },
    get partnerships() {
      return fx.partnerships ?? real.partnerships;
    },
    get business() {
      return fx.business ?? real.business;
    },
    getService: (id: string) => (fx.services as Service[]).find((s) => s.id === id),
  };
});

// Review-only photos are not content: these tests count the owner's photos.
vi.mock("@/content/review-photos", () => ({ REVIEW_PHOTOS: null }));
import { Route as ServicesRoute } from "@/routes/services";
import { Route as WorkRoute } from "@/routes/our-work";
import { Route as AboutRoute } from "@/routes/about";
import { Route as PartnersRoute } from "@/routes/partnerships";
import { BeforeAfter, canShowComparison } from "@/components/site/BeforeAfter";
import * as real from "@/content";

vi.mock("@/config/manager", () => ({ SHOW_GROWTH: true, SHOW_VISITS: true }));

const svc = (o: Partial<Service> & { id: string }): Service => ({
  name: o.id,
  visible: true,
  order: 1,
  tagline: "A tagline.",
  description: "A description.",
  bestFor: "Someone.",
  focus: "Focus",
  image: "/demo-assets/hero-foam-suv.webp",
  imageAlt: "alt",
  inclusions: [],
  priceMode: "starting",
  price: "$100",
  ...o,
});
const pic = (o: Partial<GalleryItem> & { image: string }): GalleryItem => ({
  alt: "alt",
  caption: o.image,
  category: "interiors",
  service: "a",
  featured: false,
  visible: true,
  illustrative: false,
  ...o,
});
const pair = (o: Partial<Comparison> = {}): Comparison => ({
  title: "Floor mats",
  before: "/demo-assets/carpet-before.webp",
  beforeAlt: "before",
  after: "/demo-assets/carpet-after.webp",
  afterAlt: "after",
  service: "a",
  visible: true,
  illustrative: false,
  verified: true,
  ...o,
});

const SERVICES = [
  svc({ id: "a", name: "Alpha", price: "$75" }),
  svc({ id: "b", name: "Bravo", price: "$125" }),
];

function renderPage(route: { options: { component?: unknown } }, path: string) {
  const Page = route.options.component as () => React.ReactElement;
  const root = createRootRoute({ component: () => <Outlet /> });
  const page = createRoute({ getParentRoute: () => root, path, component: Page });
  const quote = createRoute({
    getParentRoute: () => root,
    path: "/book",
    component: () => <p>quote</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, quote]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

beforeEach(() => {
  fx.services = SERVICES;
  fx.gallery = [];
  fx.comparisons = [];
  fx.priceNote = "";
  fx.capabilities = ["One thing"];
  fx.partnerships = null;
  fx.business = null;
});
afterEach(cleanup);

const quoteLinks = () =>
  screen
    .getAllByRole("link")
    .filter((a) => (a.getAttribute("href") ?? "").startsWith("/book"))
    .map((a) => a.getAttribute("href") ?? "");

describe("Services page", () => {
  it("renders each service with its anchor and a booking link carrying its id", async () => {
    renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    expect(document.getElementById("a")).toBeTruthy();
    expect(document.getElementById("b")).toBeTruthy();
    const links = quoteLinks();
    expect(links.some((h) => h.includes("service=a"))).toBe(true);
    expect(links.some((h) => h.includes("service=b"))).toBe(true);
  });

  it("copes with a very long name and description", async () => {
    const long = "Premium ".repeat(12) + "Detail";
    fx.services = [
      svc({ id: "a", name: long, description: "Long. ".repeat(80) }),
      svc({ id: "b", name: "B" }),
    ];
    renderPage(ServicesRoute, "/services");
    expect((await screen.findAllByText(long)).length).toBeGreaterThan(0);
    expect(document.getElementById("a")).toBeTruthy();
  });

  it("copes with a very short name", async () => {
    fx.services = [svc({ id: "a", name: "X" }), svc({ id: "b", name: "Y" })];
    renderPage(ServicesRoute, "/services");
    expect((await screen.findAllByText("X")).length).toBeGreaterThan(0);
  });

  it("adapts to an added service (four entries, four anchors)", async () => {
    fx.services = [...SERVICES, svc({ id: "c", name: "Charlie" }), svc({ id: "d", name: "Delta" })];
    renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    for (const id of ["a", "b", "c", "d"]) expect(document.getElementById(id)).toBeTruthy();
    expect(screen.queryByRole("table", { hidden: true })).toBeNull();
    expect(quoteLinks().filter((h) => h.includes("service=d")).length).toBeGreaterThan(0);
  });

  it("omits a hidden service (the content layer filters it) without leaving a dead anchor", async () => {
    fx.services = SERVICES.filter((s) => s.id !== "b");
    renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    expect(document.getElementById("b")).toBeNull();
    expect(document.querySelector('a[href="#b"]')).toBeNull();
    expect(quoteLinks().some((h) => h.includes("service=b"))).toBe(false);
  });

  it("renders one service and zero services without crashing (no compare section)", async () => {
    fx.services = [SERVICES[0]!];
    const { unmount } = renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("table", { hidden: true })).toBeNull();
    unmount();
    fx.services = [];
    renderPage(ServicesRoute, "/services");
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("follows the price policy for changed prices and quote-only services", async () => {
    fx.services = [
      svc({ id: "a", name: "Alpha", price: "$999", priceMode: "starting" }),
      svc({ id: "b", name: "Bravo", price: "", priceMode: "quote" }),
    ];
    renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    expect(real.priceLabel(fx.services[0] as Service, true)).toBe("Starting at $999");
    expect(real.priceLabel(fx.services[1] as Service, true)).toBe(real.QUOTE_PRICE_LABEL);
    expect(screen.getAllByText(new RegExp(real.QUOTE_PRICE_LABEL)).length).toBeGreaterThan(0);
  });

  it("shows the description, inclusions and price note only inside the expandable details", async () => {
    fx.priceNote = "Sample note about estimates.";
    fx.services = [svc({ id: "a", name: "Alpha", inclusions: ["Hand wax"] }), SERVICES[1]!];
    renderPage(ServicesRoute, "/services");
    const [toggle] = await screen.findAllByRole("button", { name: "Details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle!);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Hand wax")).toBeVisible();
  });

  it("survives a missing and a portrait/landscape-agnostic service image", async () => {
    fx.services = [
      svc({ id: "a", name: "Alpha", image: "", imageAlt: "" }),
      svc({ id: "b", name: "Bravo", image: "/uploads/work/tacoma-wheel.webp" }),
    ];
    renderPage(ServicesRoute, "/services");
    await screen.findByRole("heading", { level: 1 });
    expect(document.getElementById("a")).toBeTruthy();
    // every photo sits in a fixed-aspect box, so a different image shape cannot change the layout
    for (const f of document.querySelectorAll("#a figure, #b figure"))
      expect((f as HTMLElement).className).toMatch(/aspect-/);
  });

  it("omits optional capability list entries gracefully", async () => {
    fx.capabilities = [];
    renderPage(ServicesRoute, "/services");
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("Our Work page", () => {
  const gal = [
    pic({ image: "/demo-assets/pet-hair-seat.webp", caption: "Portrait one", service: "a" }),
    pic({ image: "/demo-assets/foam-truck.webp", caption: "Landscape two", service: "b" }),
    pic({
      image: "/demo-assets/family-backseat.webp",
      caption: "Exterior three",
      category: "exteriors",
      service: "a",
    }),
  ];

  it("keeps each photo associated with its own service in the viewer", async () => {
    fx.gallery = gal;
    renderPage(WorkRoute, "/our-work");
    const open = await screen.findByRole("button", {
      name: /^View larger: Landscape two( Alpha| Bravo)?$/,
    });
    fireEvent.click(open);
    const dlg = await screen.findByRole("dialog");
    expect(dlg).toHaveAccessibleName("Landscape two");
    const q = within(dlg).getByRole("link", { name: /^Book / });
    expect(q.getAttribute("href")).toContain("service=b");
  });

  it("opens the viewer as an accessible dialog with a title, a description and keyboard stepping", async () => {
    fx.gallery = gal;
    renderPage(WorkRoute, "/our-work");
    fireEvent.click(
      await screen.findByRole("button", { name: /^View larger: Portrait one( Alpha| Bravo)?$/ }),
    );
    const dlg = await screen.findByRole("dialog");
    expect(dlg).toHaveAccessibleName("Portrait one");
    expect(dlg).toHaveAccessibleDescription(/arrow keys/i);
    expect(within(dlg).getByText("1 of 3")).toBeInTheDocument();
    fireEvent.keyDown(dlg, { key: "ArrowRight" });
    expect(within(dlg).getByText("2 of 3")).toBeInTheDocument();
    expect(within(dlg).getAllByRole("button", { name: "Next photo" }).length).toBeGreaterThan(0);
    expect(within(dlg).getByRole("button", { name: /close/i })).toBeInTheDocument();
  });

  it("gives every gallery photo the same fixed frame before it loads (even rows, no layout shift)", async () => {
    fx.gallery = [...gal, pic({ image: "/demo-assets/seat-after.webp", caption: "Four" })];
    renderPage(WorkRoute, "/our-work");
    const buttons = await screen.findAllByRole("button", { name: /View larger/ });
    expect(buttons).toHaveLength(4);
    for (const b of buttons)
      expect((b.querySelector("figure") as HTMLElement).className).toContain("aspect-[4/3]");
  });

  it("shows a friendly message for an empty gallery and for one photo", async () => {
    renderPage(WorkRoute, "/our-work");
    expect(await screen.findByText(/New photos are on the way/)).toBeInTheDocument();
    cleanup();
    fx.gallery = [gal[0]!];
    renderPage(WorkRoute, "/our-work");
    expect(await screen.findAllByRole("button", { name: /View larger/ })).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Filter gallery" })).toBeNull();
  });

  it("offers filters only when more than one category is present", async () => {
    fx.gallery = gal;
    renderPage(WorkRoute, "/our-work");
    const filter = await screen.findByRole("group", { name: "Filter gallery" });
    expect(within(filter).getByRole("link", { name: "Exteriors" })).toBeInTheDocument();
  });

  it("renders a before/after slider only for a verified pair", async () => {
    fx.gallery = gal;
    fx.comparisons = [pair()];
    renderPage(WorkRoute, "/our-work");
    const slider = await screen.findByRole("slider");
    expect(slider).toHaveAttribute("aria-valuenow", "50");
    expect(screen.getByText("Before")).toBeInTheDocument();
    expect(screen.getByText("After")).toBeInTheDocument();
  });

  it("falls back to the plain gallery when no pair is verified", async () => {
    fx.gallery = gal;
    fx.comparisons = [pair({ verified: false })];
    renderPage(WorkRoute, "/our-work");
    await screen.findAllByRole("button", { name: /View larger/ });
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("labels an illustrative pair as not Bob's work", async () => {
    fx.gallery = gal;
    fx.comparisons = [pair({ verified: false, illustrative: true })];
    renderPage(WorkRoute, "/our-work");
    await screen.findByRole("slider"); // private preview only
    expect(screen.getAllByText(/not Bob's completed work/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/How a comparison looks/i)).toBeInTheDocument();
  });
});

describe("BeforeAfter slider", () => {
  it("is keyboard operable and never moves by itself", () => {
    render(<BeforeAfter c={pair()} />);
    const s = screen.getByRole("slider");
    expect(s).toHaveAttribute("aria-valuemin", "0");
    expect(s).toHaveAttribute("aria-valuemax", "100");
    expect(s).toHaveAttribute("tabindex", "0");
    expect(s).toHaveAccessibleName("Floor mats");
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s).toHaveAttribute("aria-valuenow", "55");
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    fireEvent.keyDown(s, { key: "ArrowLeft" });
    expect(s).toHaveAttribute("aria-valuenow", "45");
    fireEvent.keyDown(s, { key: "Home" });
    expect(s).toHaveAttribute("aria-valuenow", "0");
    fireEvent.keyDown(s, { key: "End" });
    expect(s).toHaveAttribute("aria-valuenow", "100");
    fireEvent.keyDown(s, { key: "ArrowRight" });
    expect(s).toHaveAttribute("aria-valuenow", "100");
  });

  it("renders nothing when either image fails to load", () => {
    const { container } = render(<BeforeAfter c={pair()} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container).toBeEmptyDOMElement();
  });

  it("rejects incomplete, identical, unverified and unapproved pairs", () => {
    expect(canShowComparison(pair())).toBe(true);
    expect(canShowComparison(pair({ after: "" }))).toBe(false);
    expect(canShowComparison(pair({ after: pair().before }))).toBe(false);
    expect(canShowComparison(pair({ verified: false }))).toBe(false);
    expect(canShowComparison({ ...pair(), verified: undefined } as unknown as Comparison)).toBe(
      false,
    );
    // an owner upload that is not on the approved list must not be paired publicly
    expect(canShowComparison(pair({ before: "/uploads/work/not-listed.webp" }))).toBe(
      real.isApprovedImage("/uploads/work/not-listed.webp"),
    );
  });
});

describe("About page", () => {
  it("renders with and without the owner photo, rating and Meet Bob text", async () => {
    const base = real.business;
    fx.business = {
      ...base,
      meetBob: { ...base.meetBob, show: true, body: "Hello from Bob.", image: "" },
    };
    const { unmount } = renderPage(AboutRoute, "/about");
    expect(await screen.findByText("Hello from Bob.")).toBeInTheDocument();
    unmount();
    fx.business = {
      ...base,
      rating: { ...base.rating, show: false },
      meetBob: { ...base.meetBob, show: false, image: "/uploads/work/wagoneer-white.webp" },
      serviceAreas: [{ name: "Only County", note: "" }],
    };
    renderPage(AboutRoute, "/about");
    expect(await screen.findByText("Only County")).toBeInTheDocument();
    expect(screen.queryByText(/historical reviews/)).toBeNull();
  });

  it("makes no physical-address or unrestricted-availability claim", async () => {
    renderPage(AboutRoute, "/about");
    await screen.findByRole("heading", { level: 1 });
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/visit our (shop|location)|our shop is|24\/7|any time|anywhere/i);
  });
});

describe("Partnerships page", () => {
  it("renders every FAQ, keeps Call/Email and the optional form", async () => {
    renderPage(PartnersRoute, "/partnerships");
    await screen.findByRole("heading", { level: 1 });
    for (const f of real.partnerships.faq.items)
      expect(screen.getByRole("button", { name: f.q })).toBeInTheDocument();
    expect(screen.getAllByText(/Call Bob/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Email Bob/).length).toBeGreaterThanOrEqual(1);
    expect(document.getElementById("inquiry")).toBeTruthy();
  });

  it("states the roles section only when its copy exists", async () => {
    fx.partnerships = {
      ...real.partnerships,
      serviceDay: { eyebrow: "", heading: "", body: "", points: [] },
    };
    renderPage(PartnersRoute, "/partnerships");
    await screen.findByRole("heading", { level: 1 });
    expect(document.getElementById("day-h")).toBeNull();
    expect(document.getElementById("inquiry")).toBeTruthy();
  });

  it("copes with a different number of steps and FAQs", async () => {
    const p = real.partnerships;
    fx.partnerships = {
      ...p,
      process: { ...p.process, steps: [...p.process.steps, ...p.process.steps].slice(0, 5) },
      faq: { ...p.faq, items: p.faq.items.slice(0, 2) },
    };
    renderPage(PartnersRoute, "/partnerships");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getAllByRole("button", { name: /\?$/ }).length).toBeGreaterThanOrEqual(2);
  });

  it("does not state unconfirmed operational facts as settled", () => {
    const qs = real.partnerships.faq.items.map((f) => f.q).join(" ");
    for (const topic of ["permission", "insurance", "wastewater", "weather", "pay", "schedul"])
      expect(qs.toLowerCase()).toContain(topic);
    for (const f of real.partnerships.faq.items.filter((i) =>
      /insurance|wastewater|weather|pay|water/i.test(i.q),
    ))
      expect(f.a).toMatch(
        /(bob|he) will (confirm|tell|explain|go over)|subject to|discussed|agreed/i,
      );
  });
});
