import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuoteFlow } from "@/components/quote/QuoteFlow";
import { phoneUploadUrl } from "@/components/quote/PhotoUploader";
import { RecentWork } from "@/components/site/RecentWork";
import { Included } from "@/components/site/blocks";
import type { PhotoApi } from "@/features/photos/client";
import type { InquirySubmitter, SubmitOutcome } from "@/features/inquiry/submit";

vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const TOKEN = "t".repeat(43);
const click = (el: HTMLElement) => fireEvent.click(el);
const cont = () => click(screen.getByRole("button", { name: /Continue/ }));
const typeInto = (label: string, v: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

function fakeApi(): PhotoApi {
  let n = 0;
  return {
    phoneHandoff: true,
    session: async () => ({ token: TOKEN, expiresIn: 3600 }),
    upload: async () => ({ id: `p${++n}` }),
    list: async (_t, have) => have.map((id) => ({ id })),
    remove: async () => true,
  };
}

function toDetails(
  submit = vi.fn(async (_i: unknown) => ({ ok: true, mode: "demo" }) as SubmitOutcome),
) {
  render(
    <QuoteFlow
      submitter={{ submit } as InquirySubmitter}
      photoOptions={{ api: fakeApi(), compress: async () => "abcd" }}
    />,
  );
  typeInto("Street address", "12 Sample St");
  typeInto("City", "Hiram");
  typeInto("ZIP code", "30141");
  cont();
  click(screen.getByRole("radio", { name: "SUV / Crossover" }));
  cont();
  click(screen.getByRole("radio", { name: /Interior Refresh/ }));
  cont();
  cont();
  typeInto("First name", "Sam");
  typeInto("Last name", "Lee");
  typeInto("Phone number", "(770) 555-0100");
  return submit;
}

describe("recent work and what is included", () => {
  it("is a row the visitor moves: captions, arrow buttons, nothing autoplays", () => {
    render(<RecentWork items={[{ image: "/a.jpg", alt: "A seat", caption: "Seats" }] as never} />);
    const row = screen.getByTestId("recent-work");
    expect(row).toHaveTextContent("Seats");
    expect(row.querySelector("video")).toBeNull();
    expect(screen.getByRole("button", { name: "More photos" })).toBeInTheDocument();
  });

  it("lists only the included items the content has", () => {
    const { container } = render(
      <Included s={{ id: "x", name: "Wash", inclusions: [] } as never} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("photos on the booking form", () => {
  it("adds up to four, removes one, and sends only the upload token with the request", async () => {
    const submit = toDetails();
    const files = [1, 2, 3, 4, 5].map((i) => new File(["x"], `${i}.jpg`, { type: "image/jpeg" }));
    fireEvent.change(screen.getByTestId("photo-input"), { target: { files } });
    await waitFor(() => expect(screen.getAllByAltText(/^Your photo/)).toHaveLength(4));
    expect(screen.queryByTestId("photo-input")).toBeNull();
    click(screen.getByRole("button", { name: "Remove photo 1" }));
    await waitFor(() => expect(screen.getAllByAltText(/^Your photo/)).toHaveLength(3));
    fireEvent.submit(document.getElementById("quote-form")!);
    expect(await screen.findByTestId("success-photos")).toHaveTextContent("3 photos sent");
    expect(submit.mock.calls[0]![0]).toMatchObject({ photoToken: TOKEN });
  });

  it("a request without photos carries no token", async () => {
    const submit = toDetails();
    fireEvent.submit(document.getElementById("quote-form")!);
    await screen.findByTestId("quote-success");
    expect(submit.mock.calls[0]![0]).not.toHaveProperty("photoToken");
  });

  it("puts the phone link's token after # so it is never sent in an address", () => {
    expect(phoneUploadUrl(TOKEN)).toBe(`${window.location.origin}/add-photos/#${TOKEN}`);
  });
});
