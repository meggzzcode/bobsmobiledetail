import { Link } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { useInquirySearch } from "@/features/manager/source";
import type { Inquiry } from "@/features/manager/types";
import { InquiryLink, inquiryTitle } from "@/components/manager/ui";
import { field, labelCls } from "./Sheet";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Same search the Inquiries page uses (name, phone, email). The text stays in component state only. */
function useCustomerMatches(text: string, kind: "all" | "quote") {
  const q = useDebounced(text.trim(), 250);
  const source = useInquirySearch({ q, filter: "all", kind });
  return { q, source, settling: text.trim() !== q };
}

const sub = (i: Inquiry) =>
  [i.phone, i.kind === "quote" ? i.makeModel || i.vehicle : i.org].filter(Boolean).join(" · ");

function SearchBox({
  id,
  label,
  text,
  setText,
  placeholder,
}: {
  id: string;
  label: string;
  text: string;
  setText: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-ink"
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
          placeholder={placeholder}
          className={`${field} pl-10 pr-12 [&::-webkit-search-cancel-button]:hidden`}
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setText("")}
            className="absolute right-0 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-slate"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Home: find a customer by name, phone or email. Nothing about the search goes into the address bar. */
export function CustomerSearch() {
  const id = useId();
  const [text, setText] = useState("");
  const { q, source, settling } = useCustomerMatches(text, "all");
  const shown = source.inquiries.slice(0, 5);
  return (
    <div className="space-y-2">
      <SearchBox
        id={`${id}-search`}
        label="Find a customer"
        text={text}
        setText={setText}
        placeholder="Name, phone or email"
      />
      <div role="status" aria-live="polite">
        {q && !settling && source.state === "ready" && (
          <>
            {shown.length ? (
              <ul className="space-y-2" data-testid="customer-results">
                {shown.map((i) => (
                  <li key={i.id}>
                    <InquiryLink
                      id={i.id}
                      className="block min-h-14 rounded-md border border-line-light bg-white px-3.5 py-2.5 hover:border-ink/40"
                    >
                      <span className="block truncate font-semibold text-ink">
                        {inquiryTitle(i)}
                      </span>
                      <span className="block truncate text-sm text-slate">{sub(i)}</span>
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

/** Appointment form: choose an existing customer, or say "new customer". */
export function CustomerPicker({
  onPick,
  onNew,
}: {
  onPick: (i: Inquiry) => void;
  onNew: () => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const { source } = useCustomerMatches(text, "quote");
  const shown = source.inquiries.slice(0, 5);
  return (
    <div className="space-y-3">
      <SearchBox
        id={`${id}-pick`}
        label="Who is it for?"
        text={text}
        setText={setText}
        placeholder="Search name, phone or email"
      />
      {source.state === "ready" && shown.length > 0 && (
        <ul className="space-y-2" aria-label="Customers">
          {shown.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => onPick(i)}
                className="block min-h-14 w-full rounded-md border border-line-light bg-white px-3.5 py-2.5 text-left hover:border-ink/40"
              >
                <span className="block truncate font-semibold text-ink">{inquiryTitle(i)}</span>
                <span className="block truncate text-sm text-slate">{sub(i)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {source.state === "ready" && text.trim() && shown.length === 0 && (
        <p className="text-sm text-slate">No customer matches that.</p>
      )}
      <button
        type="button"
        onClick={onNew}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md border-2 border-teal-deep px-4 font-semibold text-teal-deep"
      >
        <UserPlus className="size-5" aria-hidden="true" /> New customer
      </button>
    </div>
  );
}
