import { createFileRoute, Link } from "@tanstack/react-router";
import { faq } from "@/content";
import { btn } from "@/components/site/btn";
import { Arrow } from "@/components/site/Arrow";
import { TravelNote } from "@/components/site/travel-note";
import { pageHead } from "@/components/site/seo";

export const Route = createFileRoute("/questions")({
  head: () =>
    pageHead(
      "Questions",
      "Answers about location, pricing, pet hair, stains and how to book your detail.",
      "/questions",
    ),
  component: QuestionsPage,
});

function QuestionsPage() {
  // An entry without both a question and an answer is not published.
  const items = faq.filter((f) => f.q.trim() && f.a.trim());
  return (
    <section className="bg-paper py-8 sm:py-14">
      <div className="wrap max-w-3xl">
        <p className="eyebrow text-teal-deep">Questions</p>
        <h1 className="h-display mt-2 text-ink sm:mt-4">Good to know.</h1>
        <div className="mt-6 divide-y divide-line-light border-y border-line-light">
          {items.map((f) => (
            <div key={f.q} className="py-5">
              <h2 className="text-xl font-bold text-ink">{f.q}</h2>
              <p className="mt-2 text-slate">{f.a}</p>
            </div>
          ))}
        </div>
        <TravelNote className="mt-4" />
        <Link
          to="/request-quote"
          className={btn({ variant: "primary", size: "lg", className: "mt-6 w-full sm:w-auto" })}
        >
          Book your detail <Arrow />
        </Link>
      </div>
    </section>
  );
}
