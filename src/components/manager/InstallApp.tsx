import { useState } from "react";
import { Bell, Check, Compass, Share, Smartphone, SquarePlus } from "lucide-react";
import { useInstall, usePush } from "@/features/manager/pwa";

/** The iPhone steps as pictures, with the Android route underneath. */
export function InstallGuide() {
  const steps = [
    [Compass, "Open this page in Safari"],
    [Share, "Tap the Share button"],
    [SquarePlus, "Tap Add to Home Screen"],
    [Smartphone, "Open the new icon and sign in"],
  ] as const;
  return (
    <div className="space-y-2" data-testid="install-guide">
      <p className="text-sm font-semibold text-ink">iPhone</p>
      <ol className="space-y-2">
        {steps.map(([Icon, text], i) => (
          <li key={text} className="flex items-center gap-3 rounded-md bg-stone p-3">
            <Icon className="size-8 shrink-0 text-teal-deep" aria-hidden="true" />
            <span className="text-ink">
              {i + 1}. {text}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-slate">Android: in Chrome, tap the menu, then Install app.</p>
    </div>
  );
}

/** Top of Manager Home: a slim bar to add the app to the phone, then (once installed) notifications. */
export function HomeAppPrompt() {
  const app = useInstall();
  const push = usePush(app.ready && app.standalone);
  const [guide, setGuide] = useState(false);
  if (!app.ready) return null;
  const bar =
    "flex items-center gap-2 rounded-md border border-teal-deep bg-white py-1 pr-1 pl-3 lg:col-span-2";
  const act =
    "inline-flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold text-teal-deep";
  if (app.standalone)
    return push.state === "off" ? (
      <div className={bar}>
        <Bell className="size-4 shrink-0 text-teal-deep" aria-hidden="true" />
        <button type="button" onClick={push.enable} className={`${act} flex-1 px-0`}>
          Turn on notifications
        </button>
      </div>
    ) : null;
  if (app.done) return null;
  return (
    <section aria-labelledby="install-h" className="space-y-2 lg:col-span-2">
      <div className={bar}>
        <Smartphone className="size-4 shrink-0 text-teal-deep" aria-hidden="true" />
        <h2 id="install-h" className="min-w-0 flex-1 text-sm font-semibold text-ink">
          Add to your phone
        </h2>
        {app.install ? (
          <button type="button" onClick={app.install} aria-label="Add to phone" className={act}>
            Add
          </button>
        ) : (
          <button
            type="button"
            aria-expanded={guide}
            onClick={() => setGuide((v) => !v)}
            className={act}
          >
            Show me how
          </button>
        )}
        <button
          type="button"
          onClick={app.markDone}
          aria-label="I’ve done this"
          className="grid size-11 shrink-0 place-items-center rounded-md text-slate"
        >
          <Check className="size-4" aria-hidden="true" />
        </button>
      </div>
      {guide && !app.install && <InstallGuide />}
    </section>
  );
}
