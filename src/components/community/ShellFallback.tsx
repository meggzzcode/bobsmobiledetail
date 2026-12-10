import { business } from "@/content";
import { btn } from "@/components/site/btn";
import { ContactAction } from "@/components/site/contact";

/**
 * The ONE prerendered shell serves every /community/* path, so before JavaScript arrives (slow network, blocked
 * script) the page cannot know which community, visit or appointment was asked for. It must still be useful:
 * Bob's name and a way to reach him (through the same contact config and demo-mode handling as everywhere else),
 * and a plain message when scripts are off. It never contains visit, price or personal details. It is also the
 * first client render, so it is identical on the server and in the browser (hydration always matches). Kept
 * dependency-light: it is imported by the route file, outside the lazy community chunk.
 */
export default function ShellFallback({ heading = false }: { heading?: boolean }) {
  const Title = heading ? "h1" : "p";
  return (
    <section className="bg-paper py-12 sm:py-16" aria-busy="true">
      <div className="wrap max-w-3xl">
        <p className="eyebrow text-teal-deep">{business.name}</p>
        <div role="status">
          <Title className="mt-3 text-lg font-normal text-ink">Loading your community page</Title>
        </div>
        <div aria-hidden="true" className="mt-5 space-y-3">
          <div className="h-8 w-2/3 animate-pulse rounded bg-stone motion-reduce:animate-none" />
          <div className="h-16 animate-pulse rounded bg-stone motion-reduce:animate-none" />
        </div>
        <p className="mt-6 text-slate">
          Taking a while? You can call or text Bob at{" "}
          <span className="font-semibold text-ink">{business.phoneDisplay}</span>.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <ContactAction kind="call" className={btn({ variant: "outlineLight" })}>
            Call Bob
          </ContactAction>
          <ContactAction kind="text" className={btn({ variant: "outlineLight" })}>
            Text Bob
          </ContactAction>
        </div>
        <noscript>
          <p className="mt-6 font-semibold text-ink">
            This page needs JavaScript to show visit times and to request an appointment. Please
            turn it on and reload, or call or text Bob at {business.phoneDisplay}.
          </p>
        </noscript>
      </div>
    </section>
  );
}
