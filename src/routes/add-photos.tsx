import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PhotoUploader } from "@/components/quote/PhotoUploader";
import { pageHead } from "@/components/site/seo";
import { usePhotos } from "@/features/photos/use-photos";
import { PHOTO_TOKEN_RE } from "@/shared/photo";

export const Route = createFileRoute("/add-photos")({
  head: () => {
    const h = pageHead(
      "Add photos to your booking",
      "Add photos of your car to the booking you started on your computer.",
      "/add-photos",
    );
    return { ...h, meta: [...(h.meta ?? []), { name: "robots", content: "noindex, nofollow" }] };
  },
  component: AddPhotosPage,
});

/** Opened on a phone from the QR code on the booking form. */
export function AddPhotosPage() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const t = window.location.hash.slice(1);
    setToken(PHOTO_TOKEN_RE.test(t) ? t : "");
  }, []);
  const state = usePhotos({ initialToken: token ?? "" });
  const { sync, token: session } = state;
  useEffect(() => {
    void sync();
  }, [session, sync]);
  return (
    <section className="bg-paper py-8 sm:py-12">
      <div className="wrap max-w-xl space-y-5">
        <h1 className="h-section text-ink">Add photos.</h1>
        {token === null ? null : session ? (
          <>
            <PhotoUploader state={state} desktop={false} />
            <p className="text-ink">
              When you're done, go back to your computer and press “Book Your Detail”. Photos are
              only sent to Bob with that request.
            </p>
          </>
        ) : (
          <p className="text-ink" role="status">
            {state.message ||
              "This link isn't valid. On your computer, open the booking form and scan the QR code again."}
          </p>
        )}
      </div>
    </section>
  );
}
