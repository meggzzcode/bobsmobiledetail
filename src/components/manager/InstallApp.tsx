import { useState } from "react";
import { Compass, Share, Smartphone, SquarePlus } from "lucide-react";
import { btn } from "@/components/site/btn";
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

/** Top of Manager Home: add the app to the phone, then (once installed) turn notifications on. */
export function HomeAppPrompt() {
  const app = useInstall();
  const push = usePush(app.ready && app.standalone);
  const [guide, setGuide] = useState(false);
  if (!app.ready) return null;
  if (app.standalone)
    return push.state === "off" ? (
      <button
        type="button"
        onClick={push.enable}
        className={btn({ variant: "outlineLight", size: "sm", className: "self-start" })}
      >
        Turn on notifications
      </button>
    ) : null;
  if (app.done) return null;
  return (
    <section
      aria-labelledby="install-h"
      className="space-y-3 rounded-lg border-2 border-teal-deep bg-white p-4 lg:col-span-2"
    >
      <h2 id="install-h" className="h-sub text-ink">
        Add to your phone
      </h2>
      <p className="text-slate">Open your Manager from its own icon and get new-request alerts.</p>
      <div className="flex flex-wrap gap-2">
        {app.install ? (
          <button type="button" onClick={app.install} className={btn({ size: "sm" })}>
            Add to phone
          </button>
        ) : (
          <button
            type="button"
            aria-expanded={guide}
            onClick={() => setGuide((v) => !v)}
            className={btn({ size: "sm" })}
          >
            Show me how
          </button>
        )}
        <button
          type="button"
          onClick={app.markDone}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          I’ve done this
        </button>
      </div>
      {guide && !app.install && <InstallGuide />}
    </section>
  );
}
