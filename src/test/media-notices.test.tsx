import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GalleryCapacity, MediaNotices, mediaNoticeLines } from "@/components/manager/MediaNotices";
import type { MediaSnapshot, PlacementStatus } from "@/content";

afterEach(cleanup);

const place = (o: Partial<PlacementStatus> = {}): PlacementStatus => ({
  field: "heroImage",
  label: "Homepage photo",
  chosen: "/uploads/a.webp",
  shown: "/uploads/a.webp",
  tooSmall: false,
  pending: false,
  ...o,
});
const clean = (o: Partial<MediaSnapshot> = {}): MediaSnapshot => ({
  placements: [place()],
  cap: 12,
  used: 10,
  withheldPhotos: 0,
  withheldPairs: 0,
  videosWithheld: 0,
  featuredExtra: 0,
  pending: [],
  rejected: [],
  ...o,
});

describe("MediaNotices", () => {
  it("renders nothing at all when everything is fine (no counts, no approvals)", () => {
    const { container } = render(<MediaNotices snapshot={clean()} />);
    expect(container).toBeEmptyDOMElement();
    expect(mediaNoticeLines(clean({ used: 12 }))).toEqual([]); // a full gallery alone is not a warning
  });
  it("lists unsupported, unprocessable and over-limit files with a next step", () => {
    const lines = mediaNoticeLines(
      clean({
        rejected: [
          { path: "/uploads/big.mp4", reason: "This video is longer than 30 seconds." },
          { path: "/uploads/odd.webp", reason: "This photo could not be opened." },
        ],
      }),
    );
    expect(lines).toEqual([
      "big.mp4: This video is longer than 30 seconds. Choose a different photo or video.",
      "odd.webp: This photo could not be opened. Choose a different photo or video.",
    ]);
  });
  it("says a big placement photo is too small, in the owner's words", () => {
    render(<MediaNotices snapshot={clean({ placements: [place({ tooSmall: true })] })} />);
    expect(
      screen.getByText(
        "The photo you chose for the large homepage image (a.webp) is too small. Choose another photo.",
      ),
    ).toBeTruthy();
    expect(
      mediaNoticeLines(
        clean({ placements: [place({ field: "meetBobImage", tooSmall: true })] }),
      )[0],
    ).toBe(
      "The photo you chose for the Meet Bob photo (a.webp) is too small. Choose another photo.",
    );
  });
  it("explains an over-full gallery (pairs count as two photos)", () => {
    expect(mediaNoticeLines(clean({ used: 12, withheldPhotos: 1 }))[0]).toBe(
      "Your gallery has more than 12 photos, so 1 photo is not showing. Remove or hide a photo to show another.",
    );
    expect(mediaNoticeLines(clean({ withheldPairs: 1, withheldPhotos: 1 }))[0]).toContain(
      "3 photos are not showing",
    );
  });
  it("explains the video and homepage limits", () => {
    const l = mediaNoticeLines(clean({ videosWithheld: 1, featuredExtra: 2 }));
    expect(l[0]).toBe("Only 2 videos can show on your website. 1 video is hidden.");
    expect(l[1]).toBe(
      "Only 3 photos can lead the homepage row. 2 other photos keep the usual order.",
    );
  });
  it("tells the owner a new photo is still being prepared", () => {
    expect(mediaNoticeLines(clean({ pending: ["/uploads/new.webp"] }))).toEqual([
      "A new photo is still being prepared. It will appear on your website when ready.",
    ]);
    expect(mediaNoticeLines(clean({ pending: ["/uploads/a.webp", "/uploads/b.webp"] }))[0]).toBe(
      "New photos are still being prepared. They will appear on your website when ready.",
    );
  });
  it("contains no approval, permission, rating or score wording in any state", () => {
    const all = mediaNoticeLines(
      clean({
        rejected: [{ path: "/uploads/x.mp4", reason: "Too long." }],
        placements: [place({ tooSmall: true })],
        withheldPhotos: 2,
        videosWithheld: 1,
        featuredExtra: 1,
        pending: ["/uploads/p.webp"],
      }),
    ).join(" ");
    expect(all).not.toMatch(/approv|permission|waiting for your OK|score|rating|tick/i);
  });
});

describe("GalleryCapacity", () => {
  it("shows a plain count", () => {
    render(<GalleryCapacity used={10} />);
    expect(screen.getByTestId("gallery-capacity").textContent).toBe("10 of 12 photos");
  });
  it("says when the gallery is full", () => {
    render(<GalleryCapacity used={12} />);
    expect(screen.getByTestId("gallery-capacity").textContent).toBe(
      "12 of 12 photos Your gallery is full. Replace or remove a photo to add another.",
    );
  });
  it("never shows more than the cap", () => {
    render(<GalleryCapacity used={15} />);
    expect(screen.getByTestId("gallery-capacity").textContent).toContain("12 of 12");
  });
});
