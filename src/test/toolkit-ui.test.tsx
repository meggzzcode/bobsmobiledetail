import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadToolkitPack, ToolkitLoadError } from "@/features/toolkit/source";
import { SAMPLE_PACK } from "@/features/toolkit/sample-pack";
import { toolkitPackSchema } from "@/features/toolkit/types";
import { ToolkitApp } from "@/features/toolkit/ui/ToolkitApp";
import { mailtoHref } from "@/features/toolkit/ui/clipboard";

afterEach(() => vi.restoreAllMocks());

describe("loadToolkitPack", () => {
  it("returns the fictional sample in demo mode without fetching", async () => {
    const f = vi.fn();
    const p = await loadToolkitPack({ demo: true, fetchImpl: f as unknown as typeof fetch });
    expect(p.isSample).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("fetches /api/owner/toolkit with credentials and no-store in live mode", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(SAMPLE_PACK), { status: 200 }));
    const p = await loadToolkitPack({
      demo: false,
      fetchImpl: f as unknown as typeof fetch,
      base: "",
    });
    expect(toolkitPackSchema.safeParse(p).success).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/owner/toolkit");
    expect(init.credentials).toBe("include");
    expect(init.cache).toBe("no-store");
  });

  it.each([
    [401, "auth"],
    [403, "auth"],
    [500, "network"],
  ])("maps %i to %s", async (status, kind) => {
    const f = vi.fn(async () => new Response("", { status }));
    await expect(
      loadToolkitPack({ demo: false, fetchImpl: f as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind });
  });

  it("rejects malformed and unreachable responses", async () => {
    const bad = vi.fn(async () => new Response(JSON.stringify({ nope: 1 }), { status: 200 }));
    await expect(
      loadToolkitPack({ demo: false, fetchImpl: bad as unknown as typeof fetch }),
    ).rejects.toBeInstanceOf(ToolkitLoadError);
    const down = vi.fn(async () => {
      throw new TypeError("offline");
    });
    await expect(
      loadToolkitPack({ demo: false, fetchImpl: down as unknown as typeof fetch }),
    ).rejects.toMatchObject({ kind: "network" });
  });
});

describe("ToolkitApp", () => {
  it("labels prospects as potential, separates facts from assumptions, and converts via callback", () => {
    const onConvert = vi.fn();
    render(<ToolkitApp pack={SAMPLE_PACK} onConvert={onConvert} />);
    expect(screen.getAllByText(/Potential opportunity — not a customer or partner/)).toHaveLength(
      2,
    );
    expect(screen.getAllByText(/Verified facts/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Assumptions \(not verified\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Details to verify before outreach/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText("Create partnership record")[0] as HTMLElement);
    expect(onConvert).toHaveBeenCalledOnce();
    expect(onConvert.mock.calls[0]?.[0]).toMatchObject({
      organization: "Example Apartments",
      source: "Outbound research",
      stage: "prospect_identified",
      contactPerson: "",
    });
  });

  it("hides the convert button when no callback is injected", () => {
    render(<ToolkitApp pack={SAMPLE_PACK} />);
    expect(screen.queryByText("Create partnership record")).toBeNull();
  });

  it("prompt tab copies the prompt and opens ChatGPT safely without prefill", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ToolkitApp pack={SAMPLE_PACK} />);
    fireEvent.click(screen.getByRole("tab", { name: "AI prompt" }));
    const link = screen.getByRole("link", { name: /Open ChatGPT/ });
    expect(link.getAttribute("href")).toBe("https://chatgpt.com/");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(/Nothing is sent/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Copy prompt/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain("Example Apartments");
    expect((writeText.mock.calls[0] as unknown as [string])[0]).not.toContain("PRIVATE sample");
    await waitFor(() => expect(screen.getAllByText("Copied").length).toBeGreaterThan(0));
  });

  it("messages tab fills from the prospect and email links only compose in the owner's app", () => {
    render(<ToolkitApp pack={SAMPLE_PACK} />);
    fireEvent.click(screen.getByRole("tab", { name: "Messages" }));
    expect(screen.getAllByText(/Example Apartments/).length).toBeGreaterThan(0);
    const link = screen.getAllByRole("link", {
      name: /Open in my email app/,
    })[0] as HTMLAnchorElement;
    expect(link.getAttribute("href")).toMatch(/^mailto:/);
  });

  it("calculator shows the permanent estimate note and field errors", () => {
    render(<ToolkitApp pack={SAMPLE_PACK} />);
    fireEvent.click(screen.getByRole("tab", { name: "Calculator" }));
    expect(screen.getByText(/Projected numbers are estimates, not recorded results/)).toBeTruthy();
    expect(screen.getByTestId("calc-results").textContent).toContain("Estimate");
    fireEvent.change(screen.getByLabelText(/Average service price/), { target: { value: "0" } });
    expect(screen.getByText("Must be more than zero.")).toBeTruthy();
    expect(screen.getByText(/Projected numbers are estimates/)).toBeTruthy();
  });
});

describe("mailto helper", () => {
  it("encodes and never includes an auto-send mechanism", () => {
    const h = mailtoHref("a@b.com", "Hi & bye", "Line1\nLine2");
    expect(h).toBe("mailto:a@b.com?subject=Hi%20%26%20bye&body=Line1%0ALine2");
  });
});
