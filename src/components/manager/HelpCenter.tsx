import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  ChevronDown,
  Globe,
  LifeBuoy,
  Search,
  Smartphone,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type {
  HelpCategory,
  HelpDestination,
  HelpIcon,
  HelpLink,
  HelpTopic,
} from "@/features/manager/help-types";

const ICONS: Record<HelpIcon, LucideIcon> = {
  users: Users,
  calendar: CalendarDays,
  globe: Globe,
  growth: TrendingUp,
  phone: Smartphone,
  fix: LifeBuoy,
};

/** One place that maps a Help destination to a real Manager route (the route files are checked by a test). */
function DestLink({ link, className }: { link: HelpLink; className: string }) {
  const d: HelpDestination = link.to;
  switch (d) {
    case "home":
      return (
        <Link to="/manager" className={className}>
          {link.label}
        </Link>
      );
    case "inquiries":
      return (
        <Link to="/manager/inquiries" className={className}>
          {link.label}
        </Link>
      );
    case "inquiries-new":
      return (
        <Link to="/manager/inquiries/new" className={className}>
          {link.label}
        </Link>
      );
    case "schedule":
      return (
        <Link to="/manager/schedule" className={className}>
          {link.label}
        </Link>
      );
    case "website":
      return (
        <Link to="/manager/website" className={className}>
          {link.label}
        </Link>
      );
    case "growth":
      return (
        <Link to="/manager/growth" className={className}>
          {link.label}
        </Link>
      );
    case "growth-partnerships":
      return (
        <Link to="/manager/growth" search={{ section: "partnerships" }} className={className}>
          {link.label}
        </Link>
      );
    case "growth-find":
      return (
        <Link to="/manager/growth" search={{ section: "find" }} className={className}>
          {link.label}
        </Link>
      );
    case "growth-promote":
      return (
        <Link to="/manager/growth" search={{ section: "promote" }} className={className}>
          {link.label}
        </Link>
      );
    case "more":
      return (
        <Link to="/manager/more" className={className}>
          {link.label}
        </Link>
      );
    case "more-notifications":
      return (
        <Link to="/manager/more" hash="notifications" className={className}>
          {link.label}
        </Link>
      );
    case "more-records":
      return (
        <Link to="/manager/more" hash="records" className={className}>
          {link.label}
        </Link>
      );
    case "more-retention":
      return (
        <Link to="/manager/more" hash="retention" className={className}>
          {link.label}
        </Link>
      );
    case "more-health":
      return (
        <Link to="/manager/more" hash="health" className={className}>
          {link.label}
        </Link>
      );
    case "more-settings":
      return (
        <Link to="/manager/more" hash="phone" className={className}>
          {link.label}
        </Link>
      );
  }
}

const LINK =
  "inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ");

function topicText(t: HelpTopic): string {
  return norm(
    [t.q, t.keywords ?? "", ...(t.body ?? []), ...(t.steps ?? []), t.note ?? ""].join(" "),
  );
}

function TopicView({ t, open, onToggle }: { t: HelpTopic; open: boolean; onToggle: () => void }) {
  return (
    <li id={`help-${t.id}`} className="scroll-mt-24 border-t border-line-light first:border-t-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`help-${t.id}-panel`}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left font-semibold text-ink"
        >
          <span>{t.q}</span>
          <ChevronDown
            aria-hidden="true"
            className={`size-5 shrink-0 text-teal-deep transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      <div id={`help-${t.id}-panel`} hidden={!open} className="space-y-3 pb-4 text-ink">
        {t.body?.map((p) => (
          <p key={p} className="text-slate">
            {p}
          </p>
        ))}
        {t.steps && (
          <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-teal-deep">
            {t.steps.map((s) => (
              <li key={s} className="pl-1 text-slate">
                {s}
              </li>
            ))}
          </ol>
        )}
        {t.note && (
          <p className="rounded-md border-l-4 border-teal bg-paper p-3 text-sm text-ink">
            {t.note}
          </p>
        )}
        {t.links && t.links.length > 0 && (
          <p className="flex flex-wrap gap-x-5">
            {t.links.map((l) => (
              <DestLink key={l.label + l.to} link={l} className={LINK} />
            ))}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * Help & Support: six collapsed categories, each with short questions that open to plain steps. Searching opens every
 * category that has a match. An address like /manager/help#website opens a category and /manager/help#help-<topic> a topic.
 */
export function HelpCenter({ categories }: { categories: HelpCategory[] }) {
  const [query, setQuery] = useState("");
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const [openTopics, setOpenTopics] = useState<Set<string>>(new Set());

  const q = norm(query).trim();
  const words = q ? q.split(/\s+/).filter(Boolean) : [];

  const visible = useMemo(
    () =>
      categories
        .map((c) => ({
          c,
          topics: words.length
            ? c.topics.filter((t) => {
                const text = topicText(t) + " " + norm(c.title);
                return words.every((w) => text.includes(w));
              })
            : c.topics,
        }))
        .filter((x) => x.topics.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categories, q],
  );

  // Open what an address asks for (#website opens a category, #help-<topic> a topic), now and when it changes.
  useEffect(() => {
    const go = () => {
      const h = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (!h) return;
      const cat = categories.find((c) => c.id === h);
      const topic = categories
        .flatMap((c) => c.topics.map((t) => ({ c, t })))
        .find((x) => `help-${x.t.id}` === h);
      if (cat) setOpenCats((s) => new Set(s).add(cat.id));
      if (topic) {
        setOpenCats((s) => new Set(s).add(topic.c.id));
        setOpenTopics((s) => new Set(s).add(topic.t.id));
        window.setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: "start" }), 50);
      } else if (cat) {
        window.setTimeout(
          () => document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ block: "start" }),
          50,
        );
      }
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [categories]);

  const toggleCat = (id: string) =>
    setOpenCats((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const toggleTopic = (id: string) =>
    setOpenTopics((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  return (
    <div className="space-y-6 lg:max-w-3xl" data-testid="help-center">
      <div className="space-y-2">
        <Link
          to="/manager/more"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
        >
          ← Back to Settings
        </Link>
        <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">
          Help &amp; Support
        </h1>
        <p className="text-slate">Quick answers for running your business and your website.</p>
      </div>

      <div className="relative">
        <label htmlFor="help-search" className="sr-only">
          Search help
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-ink"
        />
        <input
          id="help-search"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, for example “follow-up”"
          className="min-h-12 w-full rounded-md border border-line-light bg-white pl-10 pr-11 text-base text-ink placeholder:text-muted-ink"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center text-muted-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <p
          role="status"
          data-testid="help-empty"
          className="rounded-lg border border-dashed border-line-light bg-white p-6 text-center text-slate"
        >
          Nothing matches “{query}”. Try one word, such as “price”, “photo” or “appointment”, or
          clear the search to browse every topic.
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map(({ c, topics }) => {
            const Icon = ICONS[c.icon];
            const open = words.length > 0 || openCats.has(c.id);
            return (
              <li
                key={c.id}
                id={c.id}
                className="scroll-mt-24 overflow-hidden rounded-lg border border-line-light bg-white"
              >
                <h2 id={`cat-${c.id}`} className="scroll-mt-24">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`${c.id}-panel`}
                    onClick={() => toggleCat(c.id)}
                    className="flex min-h-16 w-full items-center gap-3 p-4 text-left"
                  >
                    <Icon aria-hidden="true" className="size-6 shrink-0 text-teal-deep" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[1.3rem] font-bold leading-tight text-ink">
                        {c.title}
                      </span>
                      <span className="block text-sm text-muted-ink">{c.blurb}</span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`size-5 shrink-0 text-teal-deep transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                </h2>
                <div
                  id={`${c.id}-panel`}
                  hidden={!open}
                  className="border-t border-line-light px-4"
                >
                  <ul>
                    {topics.map((t) => (
                      <TopicView
                        key={t.id}
                        t={t}
                        open={words.length > 0 ? true : openTopics.has(t.id)}
                        onToggle={() => toggleTopic(t.id)}
                      />
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
