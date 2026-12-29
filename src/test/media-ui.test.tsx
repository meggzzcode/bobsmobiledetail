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
    usableVideo: (
      s: string | undefined,
      m?: Parameters<typeof real.usableVideo>[1],
      r?: Parameters<typeof real.usableVideo>[2],
      a?: (x: string) => boolean,
    ) =>
      real.usableVideo(
        s,
        m,
        r,
        a ??
          ((x) =>
            fx.approve ? fx.approve(x) : (real.isApprovedImage as (x: string) => boolean)(x)),
      ),
    isApprovedImage: (s: string, ...rest: unknown[]) =>
      fx.approve
        ? fx.approve(s)
        : (real.isApprovedImage as (...a: unknown[]) => boolean)(s, ...rest),
  };
});

// Review-only photos are not content: these tests count the owner's photos.
vi.mock("@/content/review-photos", () => ({ REVIEW_PHOTOS: null }));
import { Route as WorkRoute } from "@/routes/our-work";
import { Photo } from "@/components/site/Photo";
import { ClickToPlayVideo } from "@/components/site/ClickToPlayVideo";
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

describe("Photo framing", () => {
  const tile = (container: HTMLElement) => container.querySelector("figure")!;
  const inner = (container: HTMLElement) => container.querySelector("figure > div") as HTMLElement;
  it("has no blurred backdrop layer anywhere", () => {
    imageManifest[RM] = { w: 6000, h: 1500, v: [] };
    const { container } = render(<Photo src={RM} alt="x" fit="natural" />);
    expect(container.querySelector("img[aria-hidden]")).toBeNull();
    expect(container.querySelector("img")!.className).not.toMatch(/blur/);
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });
  it("shows a portrait tile at its own shape, uncropped", () => {
    imageManifest[RM] = { w: 3024, h: 4032, v: [] };
    const { container } = render(<Photo src={RM} alt="Car" fit="natural" />);
    expect(tile(container).dataset["fit"]).toBe("natural");
    expect(Number(inner(container).style.aspectRatio)).toBeCloseTo(0.75);
    expect(container.querySelector("img")!.className).toContain("object-cover");
  });
  it("shows a landscape tile at its own shape", () => {
    imageManifest[RM] = { w: 4032, h: 3024, v: [] };
    const { container } = render(<Photo src={RM} alt="Car" fit="natural" />);
    expect(Number(inner(container).style.aspectRatio)).toBeCloseTo(4 / 3);
  });
  it("contains a panorama in a clean frame (whole photo, neutral stone)", () => {
    imageManifest[RM] = { w: 6000, h: 1500, v: [] };
    const { container } = render(<Photo src={RM} alt="Wide" fit="natural" />);
    expect(tile(container).dataset["fit"]).toBe("framed");
    expect(tile(container).className).toContain("bg-stone");
    expect(container.querySelector("img")!.className).toContain("object-contain");
    expect(Number(inner(container).style.aspectRatio)).toBeCloseTo(16 / 9);
  });
  it("never shows a tiny photo wider than its own pixels", () => {
    imageManifest[RM] = { w: 225, h: 300, v: [] };
    const { container } = render(<Photo src={RM} alt="Tiny" fit="natural" />);
    expect(inner(container).style.maxWidth).toBe("225px");
  });
  it("unknown size: a 4:5 cover frame", () => {
    const { container } = render(<Photo src={RM} alt="x" fit="natural" />);
    expect(tile(container).dataset["fit"]).toBe("cover");
    expect(Number(inner(container).style.aspectRatio)).toBeCloseTo(0.8);
  });
  it("fixed frames keep object-cover and their ratio", () => {
    imageManifest[RM] = { w: 400, h: 200 };
    const { container } = render(<Photo src={RM} alt="x" ratio="4 / 5" />);
    expect(container.querySelector("img")!.className).toContain("object-cover");
    expect(tile(container).style.aspectRatio).toBe("4 / 5");
  });
  it("the viewer shows the whole photo (contain), capped at its own width", () => {
    imageManifest[RM] = { w: 400, h: 200 };
    const { container } = render(<Photo src={RM} alt="x" ratio="4 / 5" fit="contain" />);
    expect(container.querySelector("img")!.className).toContain("object-contain");
    expect((container.querySelector("figure > div") as HTMLElement).style.maxWidth).toBe("400px");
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
    expect(v.hasAttribute("autoplay")).toBe(false);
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
