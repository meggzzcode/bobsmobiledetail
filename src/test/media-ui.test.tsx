import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GalleryItem } from "@/content";

const fx = vi.hoisted(() => ({
  gallery: [] as unknown[],
  approve: null as null | ((s: string) => boolean),
}));

vi.mock("@/content", async (orig) => {
  const real = await orig<typeof import("@/content")>();
  return {
    ...real,
    get gallery() {
      return fx.gallery;
    },
    get comparisons() {
      return [];
    },
    isApprovedImage: (s: string, ...rest: unknown[]) =>
      fx.approve
        ? fx.approve(s)
        : (real.isApprovedImage as (...a: unknown[]) => boolean)(s, ...rest),
  };
});

import { Route as WorkRoute } from "@/routes/our-work";
import { Photo } from "@/components/site/Photo";
import { ClickToPlayVideo } from "@/components/site/ClickToPlayVideo";
import { PhotoCheck } from "@/components/manager/PhotoCheck";
import { imageManifest, videoManifest, rejectedMedia } from "@/lib/media";

const RM = "/demo-assets/smart-test.webp";

beforeEach(() => {
  fx.gallery = [];
  fx.approve = null;
});
afterEach(() => {
  cleanup();
  delete imageManifest[RM];
  delete videoManifest["/uploads/clip.mp4"];
  rejectedMedia.length = 0;
});

describe("Photo fit=smart", () => {
  it("covers by default and for unknown dimensions (no blurred copy)", () => {
    const { container } = render(<Photo src={RM} alt="x" ratio="4 / 5" fit="smart" />);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")!.className).toContain("object-cover");
  });
  it("shows a landscape photo whole over a blurred decorative copy of the same URL", () => {
    imageManifest[RM] = { w: 400, h: 200, v: [] };
    const { container } = render(<Photo src={RM} alt="Car" ratio="4 / 5" fit="smart" />);
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs).toHaveLength(2);
    const blur = imgs.find((i) => i.getAttribute("aria-hidden") === "true")!;
    const main = imgs.find((i) => i.getAttribute("alt") === "Car")!;
    expect(blur.getAttribute("alt")).toBe("");
    expect(blur.getAttribute("src")).toBe(main.getAttribute("src"));
    expect(main.className).toContain("object-contain");
    // Never wider than the photo's own pixels.
    expect((main.parentElement as HTMLElement).style.maxWidth).toBe("400px");
    // Frame keeps its aspect box (no layout shift).
    expect(container.querySelector("figure")!.style.aspectRatio).toBe("4 / 5");
  });
  it("plain cover callers are unchanged even for odd photos", () => {
    imageManifest[RM] = { w: 400, h: 200 };
    const { container } = render(<Photo src={RM} alt="x" ratio="4 / 5" />);
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });
  it("uses a per-breakpoint frame", () => {
    imageManifest[RM] = { w: 800, h: 1000 };
    const { container } = render(
      <Photo src={RM} alt="x" ratio="" fit="smart" fitFrame={{ base: "16 / 10", sm: "4 / 5" }} />,
    );
    const main = container.querySelector('img[alt="x"]')!;
    expect(main.className).toContain("object-contain");
    expect(main.className).toContain("sm:object-cover");
  });
});

describe("ClickToPlayVideo", () => {
  const manifest = {
    "/uploads/clip.mp4": { poster: "/uploads/clip-poster.webp", w: 1080, h: 1920 },
  };
  it("has no <video> and no video src before the tap; mounts one after", () => {
    fx.approve = () => true;
    const { container } = render(
      <ClickToPlayVideo
        src="/uploads/clip.mp4"
        label="Foam bath"
        manifest={manifest}
        rejected={[]}
      />,
    );
    expect(container.querySelector("video")).toBeNull();
    expect(container.innerHTML).not.toContain("clip.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Play video: Foam bath" }));
    const v = container.querySelector("video")!;
    expect(v.getAttribute("src")).toBe("/uploads/clip.mp4");
    expect(v.getAttribute("preload")).toBe("none");
    expect(v.hasAttribute("controls")).toBe(true);
    expect(v.hasAttribute("playsinline") || (v as HTMLVideoElement).playsInline).toBe(true);
    expect(v.hasAttribute("loop")).toBe(false);
  });
  it("renders nothing when missing from the manifest, unapproved, or rejected", () => {
    fx.approve = () => true;
    const a = render(
      <ClickToPlayVideo src="/uploads/clip.mp4" label="x" manifest={{}} rejected={[]} />,
    );
    expect(a.container.innerHTML).toBe("");
    a.unmount();
    fx.approve = () => false;
    const b = render(
      <ClickToPlayVideo src="/uploads/clip.mp4" label="x" manifest={manifest} rejected={[]} />,
    );
    expect(b.container.innerHTML).toBe("");
    b.unmount();
    fx.approve = () => true;
    const c = render(
      <ClickToPlayVideo
        src="/uploads/clip.mp4"
        label="x"
        manifest={manifest}
        rejected={[{ path: "/uploads/clip.mp4", reason: "Too long." }]}
      />,
    );
    expect(c.container.innerHTML).toBe("");
  });
});

describe("Our Work with media", () => {
  const item = (o: Partial<GalleryItem> & { image: string }): GalleryItem => ({
    alt: "alt",
    caption: o.image,
    category: "interiors",
    service: "",
    featured: false,
    visible: true,
    illustrative: false,
    ...o,
  });
  function renderWork() {
    const Page = (WorkRoute.options as unknown as { component: () => React.ReactElement })
      .component;
    const root = createRootRoute({ component: () => <Outlet /> });
    const page = createRoute({ getParentRoute: () => root, path: "/our-work", component: Page });
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ["/our-work"] }),
    });
    return render(<RouterProvider router={router} />);
  }
  it("renders with zero and with one photo", async () => {
    fx.gallery = [];
    const a = renderWork();
    expect(await screen.findByText(/New photos are on the way/)).toBeTruthy();
    a.unmount();
    fx.gallery = [item({ image: "/demo-assets/hero-foam-suv.webp", caption: "Only one" })];
    renderWork();
    expect(await screen.findByRole("button", { name: /View larger: Only one/ })).toBeTruthy();
  });
  it("marks a tile with a usable video and plays it only after the tap in the viewer", async () => {
    fx.approve = () => true;
    videoManifest["/uploads/clip.mp4"] = { poster: "/uploads/clip-poster.webp" };
    fx.gallery = [
      item({
        image: "/demo-assets/hero-foam-suv.webp",
        caption: "Foam",
        video: "/uploads/clip.mp4",
      }),
    ];
    const { container } = renderWork();
    const tile = await screen.findByRole("button", { name: "View larger: Foam (video)" });
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(tile);
    const play = await screen.findByRole("button", { name: "Play video: Foam" });
    expect(document.querySelector("video")).toBeNull();
    fireEvent.click(play);
    expect(document.querySelector("video")?.getAttribute("preload")).toBe("none");
  });
  it("ignores a video that is not in the manifest and keeps the still photo", async () => {
    fx.approve = () => true;
    fx.gallery = [
      item({
        image: "/demo-assets/hero-foam-suv.webp",
        caption: "Foam",
        video: "/uploads/missing.mp4",
      }),
    ];
    renderWork();
    expect(await screen.findByRole("button", { name: "View larger: Foam" })).toBeTruthy();
  });
});

describe("Manager Photo check", () => {
  const ok = {
    field: "aboutImage" as const,
    label: "About page photo",
    chosen: "/demo-assets/a.webp",
    shown: "/demo-assets/a.webp",
    tooSmall: false,
  };
  it("says Looking good, or the too-small explanation with the previous photo showing", () => {
    render(
      <PhotoCheck
        checks={[
          ok,
          {
            field: "heroImage",
            label: "Homepage photo",
            chosen: "/uploads/tiny.webp",
            shown: "/demo-assets/hero-foam-suv.webp",
            tooSmall: true,
          },
          {
            field: "meetBobImage",
            label: "Meet Bob photo",
            chosen: "",
            shown: "",
            tooSmall: false,
          },
        ]}
        summary={{ published: 1, waiting: 3 }}
        rejected={[]}
      />,
    );
    expect(screen.getByText("Looking good")).toBeTruthy();
    expect(
      screen.getByText(
        "This photo is too small for this spot, so your previous photo is showing. Pick a larger one in Edit my website.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Not in use")).toBeTruthy();
    expect(screen.getByText(/1 photo is showing/)).toBeTruthy();
    expect(
      screen.getByText(/3 photos waiting for your OK \(tick the permission box\)/),
    ).toBeTruthy();
    expect(screen.queryByText("Photos and videos we could not use")).toBeNull();
  });
  it("lists every rejected file with its reason; hides the waiting line at zero", () => {
    render(
      <PhotoCheck
        checks={[ok]}
        summary={{ published: 0, waiting: 0 }}
        rejected={[
          { path: "/uploads/big.mp4", reason: "This video is longer than 30 seconds." },
          { path: "/uploads/odd.webp", reason: "This photo could not be opened." },
        ]}
      />,
    );
    expect(screen.getByText("This video is longer than 30 seconds.")).toBeTruthy();
    expect(screen.getByText("This photo could not be opened.")).toBeTruthy();
    expect(screen.getAllByText("Pick a different photo or video.")).toHaveLength(2);
    expect(screen.queryByText(/waiting for your OK/)).toBeNull();
  });
});
