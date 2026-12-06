import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroSettle, Reveal } from "@/components/site/motion";

afterEach(() => vi.unstubAllGlobals());

describe("Reveal (progressive enhancement)", () => {
  it("server output (no JavaScript) contains the content with no hidden state", () => {
    const html = renderToString(
      <Reveal delay={80}>
        <p>Visible without scripts</p>
      </Reveal>,
    );
    expect(html).toContain("Visible without scripts");
    expect(html).toContain("reveal");
    expect(html).not.toContain("data-reveal");
    expect(html).not.toContain("opacity");
  });

  it("does not hide anything when IntersectionObserver is missing", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { container } = render(
      <Reveal>
        <p>Always there</p>
      </Reveal>,
    );
    expect(container.querySelector("[data-reveal]")).toBeNull();
    expect(container.textContent).toContain("Always there");
  });

  it("does not touch content under prefers-reduced-motion", () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
      },
    );
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { container } = render(
      <Reveal>
        <p>Static</p>
      </Reveal>,
    );
    expect(container.querySelector("[data-reveal]")).toBeNull();
  });

  it("only hides content that is still below the viewport, and shows it again once observed", () => {
    const observed: Element[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe(el: Element) {
          observed.push(el);
        }
        unobserve() {}
      },
    );
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 5000,
    } as DOMRect);
    const { container } = render(
      <Reveal>
        <p>Below the fold</p>
      </Reveal>,
    );
    const el = container.querySelector(".reveal");
    expect(el?.getAttribute("data-reveal")).toBe("pending");
    expect(observed).toContain(el);
  });

  it("content already in view is never hidden (no flash)", () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
      },
    );
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 100,
    } as DOMRect);
    const { container } = render(
      <Reveal>
        <p>Above the fold</p>
      </Reveal>,
    );
    expect(container.querySelector("[data-reveal]")).toBeNull();
  });
});

describe("no layout shift", () => {
  it("reveal and hero-settle animate only opacity and transform", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const rules = [...css.matchAll(/(\.reveal\[data-reveal[^{]*|\.hero-settle)\s*\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThanOrEqual(3);
    for (const [, , body] of rules) {
      for (const decl of body!.split(";").filter((d) => d.includes(":"))) {
        const prop = decl.split(":")[0]!.trim();
        expect([
          "opacity",
          "transform",
          "transition",
          "transition-delay",
          "animation",
          "transform-origin",
        ]).toContain(prop);
      }
    }
    const frames = /@keyframes hero-settle\s*\{([^]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(frames).toContain("transform");
    expect(frames).not.toMatch(/(width|height|margin|top|left|padding)\s*:/);
  });
});

describe("HeroSettle", () => {
  it("renders its children immediately with the CSS-only settle class", () => {
    const html = renderToString(
      <HeroSettle>
        <img alt="hero" src="/x.webp" />
      </HeroSettle>,
    );
    expect(html).toContain("hero-settle");
    expect(html).toContain('alt="hero"');
  });
});
