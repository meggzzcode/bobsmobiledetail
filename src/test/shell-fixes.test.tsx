import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vitest";
import { Header } from "@/components/site/Shell";
import { ContactAction, ContactProvider } from "@/components/site/contact";

afterEach(cleanup);

function makeRouter(path = "/") {
  const root = createRootRoute({
    component: () => (
      <>
        <Header />
        <Link to="/services" data-testid="go">
          go
        </Link>
        <Outlet />
      </>
    ),
  });
  const mk = (p: string) =>
    createRoute({ getParentRoute: () => root, path: p, component: () => <p>{p}</p> });
  return createRouter({
    routeTree: root.addChildren([mk("/"), mk("/services"), mk("/about")]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
}

describe("header menu (N-01)", () => {
  it("a menu opened natively BEFORE hydration stays open when React takes over", async () => {
    const router = makeRouter();
    await router.load();
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(<RouterProvider router={router} />);
    const details = container.querySelector<HTMLDetailsElement>("details[data-menu]")!;
    details.open = true; // the visitor's first tap, before any script ran
    await act(async () => {
      hydrateRoot(container, <RouterProvider router={router} />);
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector<HTMLDetailsElement>("details[data-menu]")!.open).toBe(true);
    container.remove();
  });

  it("still closes when the route actually changes, and on Escape", async () => {
    const router = makeRouter();
    render(<RouterProvider router={router} />);
    await screen.findByTestId("go");
    const details = document.querySelector<HTMLDetailsElement>("details[data-menu]")!;
    details.open = true;
    await act(async () => {
      await router.navigate({ to: "/services" });
    });
    expect(details.open).toBe(false);
    details.open = true;
    fireEvent.keyDown(document, { key: "Escape" });
    expect(details.open).toBe(false);
  });
});

describe("header layout and logo (N-02, axe)", () => {
  const shell = readFileSync("src/components/site/Shell.tsx", "utf8");
  const logo = readFileSync("src/components/site/Logo.tsx", "utf8");
  it("the header row can shrink and wrap instead of overflowing at large text sizes", () => {
    expect(shell).toMatch(/min-h-\[4\.25rem\] flex-wrap/);
    expect(shell).not.toMatch(/wrap flex h-\[4\.25rem\]/);
  });
  it("the logo link has no aria-label overriding its visible wording; the wordmark has none either", async () => {
    expect(shell).not.toMatch(/aria-label=\{`\$\{business\.name\} — home`\}/);
    expect(logo).not.toMatch(/aria-label=\{business\.logoWording\}/);
    const { container } = render(<RouterProvider router={makeRouter()} />);
    await screen.findByTestId("go");
    const home = container.querySelector<HTMLAnchorElement>("header a[href='/']")!;
    expect(home.hasAttribute("aria-label")).toBe(false);
    expect(home.textContent).toMatch(/— home$/);
  });
});

describe("demo Call/Text dialog (N-03)", () => {
  it("returns focus to the button that opened it", async () => {
    render(
      <ContactProvider>
        <ContactAction kind="call">Call Bob</ContactAction>
      </ContactProvider>,
    );
    const btn = screen.getByRole("button", { name: "Call Bob" });
    btn.focus();
    fireEvent.click(btn);
    const dlg = await screen.findByRole("dialog");
    expect(document.activeElement).not.toBe(btn);
    fireEvent.keyDown(dlg, { key: "Escape" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(btn);
  });
});
