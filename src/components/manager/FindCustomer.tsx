import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useInquirySearch } from "@/features/manager/source";
import { STATUS_LABELS, type Inquiry } from "@/features/manager/types";
import { formatPhone } from "@/features/manager/home";
import { InquiryLink, inquiryTitle } from "@/components/manager/ui";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * What tells two similar rows apart: phone (one format), vehicle or organization, status and the date it
 * came in. Two records that look like the same person are listed separately: nothing is merged.
 */
const received = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  });

function detailLine(i: Inquiry): string {
  return [
    i.phone && formatPhone(i.phone),
    i.kind === "quote" ? i.makeModel || i.vehicle : i.org,
    STATUS_LABELS[i.status],
    `Received ${received(i.receivedAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Home: find a customer by name, phone or email (the same search the Inquiries page uses). The text stays in
 * component state only. When the owner starts typing, the box moves to the top of the screen so the results
 * are never left behind the bottom navigation or the keyboard.
 */
export function FindCustomer() {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const q = useDebounced(text.trim(), 250);
  const settling = text.trim() !== q;
  const source = useInquirySearch({ q, filter: "all", kind: "all" });
  const seen = new Set<string>();
  const shown = source.inquiries
    .filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .slice(0, 5);

  const active = text.trim() !== "";
  useEffect(() => {
    if (!active) return;
    const calm =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.scrollIntoView?.({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, [active]);

  return (
    <div ref={box} className="scroll-mt-20 space-y-2" data-testid="find-customer">
      <label htmlFor={id} className="sr-only">
        Find a customer
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-ink"
          aria-hidden="true"
        />
        <input
          id={id}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={80}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Find a customer: name, phone or email"
          className="block min-h-12 w-full rounded-md border border-input bg-white pr-11 pl-10 text-base text-ink placeholder:text-muted-ink focus:border-teal-deep [&::-webkit-search-cancel-button]:appearance-none"
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setText("")}
            className="absolute top-1/2 right-1 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-slate"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
      <div role="status" aria-live="polite">
        {q && !settling && source.state === "ready" && (
          <>
            {shown.length ? (
              <ul className="space-y-2" data-testid="customer-results">
                {shown.map((i) => (
                  <li key={i.id}>
                    <InquiryLink
                      id={i.id}
                      className="block min-h-14 rounded-md border border-line-light bg-white px-3.5 py-2 hover:border-ink/40"
                    >
                      <span className="block truncate font-semibold text-ink">
                        {inquiryTitle(i)}
                      </span>
                      <span className="block truncate text-sm text-slate">{detailLine(i)}</span>
                    </InquiryLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed border-input bg-white p-4 text-center text-sm text-slate">
                No customers match that. Try part of a name or the phone number.
              </p>
            )}
            {source.total > shown.length && (
              <Link
                to="/manager/inquiries"
                hash="search"
                className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
              >
                See all {source.total} in Inquiries
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}
