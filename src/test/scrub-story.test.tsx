import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScrubStory } from "@/components/site/ScrubStory";
import { SAMPLE_LABEL } from "@/config/demo";
import { readFileSync } from "node:fs";

const beats = [
  { image: "/demo-assets/foam-truck.webp", alt: "Foam on a pickup", caption: "Foam" },
  { image: "/demo-assets/interior-refresh.webp", alt: "Wiping a dashboard", caption: "Inside" },
  { image: "/demo-assets/truck-driveway.webp", alt: "A clean truck", caption: "Finished" },
];

describe("ScrubStory", () => {
  it("puts every beat, its alt text and caption in the document (nothing hidden), and labels samples", () => {
    render(<ScrubStory beats={beats} sample />);
    for (const b of beats) {
      expect(screen.getByAltText(b.alt)).toBeInTheDocument();
      expect(screen.getByText(b.caption)).toBeVisible();
    }
    expect(screen.getByText(SAMPLE_LABEL)).toBeInTheDocument();
    expect(document.querySelector("[hidden], [inert], [aria-hidden='true']")).toBeNull();
  });

  it("does not label real photos as samples", () => {
    render(<ScrubStory beats={beats} sample={false} />);
    expect(screen.queryByText(SAMPLE_LABEL)).toBeNull();
  });

  it("renders nothing for fewer than two beats or a beat with no approved photo", () => {
    const { container, rerender } = render(<ScrubStory beats={beats.slice(0, 1)} sample />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ScrubStory beats={[...beats.slice(0, 2), { image: "", alt: "x", caption: "y" }]} sample />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("is enhanced only with scroll-driven animation support AND no reduced-motion preference, and animates only opacity/transform", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const block = css.slice(css.indexOf(".scrub-stage {"), css.indexOf("/* Quiet photo hover"));
    expect(block).toMatch(
      /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*@supports \(animation-timeline: view\(\)\)/,
    );
    const keyframes = [...block.matchAll(/@keyframes scrub-[a-z]+ \{([\s\S]*?)\n\}\n/g)].map(
      (m) => m[1],
    );
    expect(keyframes.length).toBeGreaterThanOrEqual(3);
    for (const k of keyframes) expect(k).not.toMatch(/(width|height|top|left|margin)\s*:/);
  });
});
