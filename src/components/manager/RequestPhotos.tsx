import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DEMO_MODE } from "@/config/demo";
import { API_BASE } from "@/config/runtime";
import { photoSrc } from "@/features/photos/client";

async function load(id: string): Promise<{ id: string; data: string }[]> {
  const res = await fetch(`${API_BASE}/api/owner/inquiries/${encodeURIComponent(id)}/photos`, {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return ((await res.json()) as { photos: { id: string; data: string }[] }).photos;
}

/** The photos the customer added to this request. Held in memory only; nothing shows when there are none. */
export function RequestPhotos({ inquiryId }: { inquiryId: string }) {
  const q = useQuery({
    queryKey: ["owner", "photos", inquiryId],
    queryFn: () => load(inquiryId),
    enabled: !DEMO_MODE,
    gcTime: 60_000,
    retry: 1,
  });
  const [open, setOpen] = useState("");
  if (q.isError)
    return (
      <p role="alert" className="text-sm font-semibold text-destructive">
        This customer's photos couldn't be loaded.{" "}
        <button type="button" onClick={() => void q.refetch()} className="min-h-11 underline">
          Try again
        </button>
      </p>
    );
  if (!q.data?.length) return null;
  return (
    <section aria-labelledby="photos-h" data-testid="request-photos" className="space-y-2">
      <h2 id="photos-h" className="font-display text-[1.25rem] font-bold text-ink">
        Customer photos
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {q.data.map((p, i) => (
          <li key={p.id} className={open === p.id ? "col-span-full" : ""}>
            <button
              type="button"
              aria-expanded={open === p.id}
              aria-label={`${open === p.id ? "Shrink" : "Enlarge"} photo ${i + 1}`}
              onClick={() => setOpen(open === p.id ? "" : p.id)}
              className="block w-full"
            >
              <img
                src={photoSrc(p.data)}
                alt={`Customer photo ${i + 1}`}
                className={`w-full rounded-md ${open === p.id ? "" : "aspect-square object-cover"}`}
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
