import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  OPAQUE_ID,
  newVisitLink,
  opaqueIdParam,
  partnerLink,
  visitLink,
} from "@/features/manager/links";
import { freezeClock, renderAt, unfreezeClock } from "./growth-helpers";

describe("owner detail pages: opaque ids in the query string", () => {
  beforeEach(() => freezeClock());
  afterEach(() => unfreezeClock());

  it("accepts record codes and rejects anything that is not one", () => {
    for (const ok of ["p-207", "PM-7K3M9XQA", "V-ABCDEFGH", "visit-demo-3", "a".repeat(64)])
      expect(opaqueIdParam(ok), ok).toBe(ok);
    for (const bad of [
      "",
      "a".repeat(65),
      "../etc",
      "a b",
      "Jordan Sample",
      "a@b.co",
      "555-0100 ",
      "x?y",
      "x/y",
      "<b>",
      42,
      ["p-1"],
      undefined,
      null,
    ])
      expect(opaqueIdParam(bad), String(bad)).toBeUndefined();
    expect(OPAQUE_ID.test("p-207")).toBe(true);
  });

  it("builds links that carry the id in ?id= / ?partnerId= (never in the path)", () => {
    expect(partnerLink("p-207")).toEqual({ to: "/manager/partner", search: { id: "p-207" } });
    expect(visitLink("V-1")).toEqual({ to: "/manager/visit", search: { id: "V-1" } });
    expect(newVisitLink("p-207")).toEqual({
      to: "/manager/visit-new",
      search: { partnerId: "p-207" },
    });
  });

  it("opens each page straight from its address, with and without a trailing slash", async () => {
    for (const url of [
      "/manager/partner/?id=p-207",
      "/manager/partner?id=p-207",
      "/manager/visit/?id=visit-fixture-proposed",
      "/manager/visit-new/?partnerId=p-207",
    ]) {
      const { unmount } = await renderAt(url);
      expect(await screen.findByRole("heading", { level: 1 }), url).toBeInTheDocument();
      expect(screen.queryByTestId("missing-record"), url).toBeNull();
      unmount();
    }
  });

  it("explains a missing or malformed id instead of calling the API", async () => {
    for (const url of [
      "/manager/partner/",
      "/manager/partner/?id=../etc",
      "/manager/visit/?id=a%20b",
      "/manager/visit-new/",
      "/manager/visit-new/?partnerId=" + "x".repeat(65),
    ]) {
      const { unmount } = await renderAt(url);
      expect(await screen.findByTestId("missing-record"), url).toBeInTheDocument();
      unmount();
    }
  });

  it("no longer serves the old path-parameter URLs", async () => {
    const { router } = await renderAt("/manager/partners/p-207/");
    expect(router.state.matches.map((m) => m.routeId).join(" ")).not.toMatch(/partner|visit/);
  });
});
