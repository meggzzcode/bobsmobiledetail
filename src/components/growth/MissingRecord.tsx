import { Link } from "@tanstack/react-router";

/** Shown when a static detail page is opened without a valid ?id= (a stale or hand-typed link). */
export function MissingRecord({ what }: { what: "partnership" | "visit" }) {
  return (
    <div className="space-y-3" data-testid="missing-record">
      <p className="text-ink">That {what} link is incomplete, so there is nothing to show.</p>
      <Link
        to="/manager/growth"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
      >
        Back to Grow My Business
      </Link>
    </div>
  );
}
