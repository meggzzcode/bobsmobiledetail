import { createFileRoute, Link } from "@tanstack/react-router";
import { BellRing, ChevronRight, Image, TrendingUp } from "lucide-react";
import { resetManager, updateSettings, useManager } from "@/features/manager/store";
import { DemoPill, Panel, formatWhen, managerHead } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { signOut, usePush } from "@/features/manager/pwa";
import { useRetentionSettings } from "@/features/manager/source";
import { HealthCard, RetentionCard } from "@/components/manager/SettingsCards";
import { ExportButton } from "@/components/manager/ExportButton";

export const Route = createFileRoute("/manager/more")({
  head: () => managerHead("More"),
  component: MorePage,
});

const STEPS = [
  "Open your Business Manager.",
  "Add it to your phone's home screen.",
  "Turn on inquiry notifications.",
  "Review customer requests as they arrive.",
  "Edit your website whenever you need to.",
];

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex min-h-14 items-center justify-between gap-4 px-4">
      <span className="font-medium text-ink">{label}</span>
      <span className="flex items-center gap-2 text-sm text-muted-ink">
        {checked ? "On" : "Off"}
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="size-6 accent-[var(--teal-deep)]"
        />
      </span>
    </label>
  );
}

const PUSH_COPY = {
  unsupported:
    "This browser can't receive notifications yet. On iPhone, first add the app to your Home Screen (Share → Add to Home Screen), then open it from there.",
  denied:
    "Notifications are blocked for this app. Turn them on in your phone's Settings, then come back.",
  error: "We couldn't change notifications just now. Check your connection and try again.",
  off: "Notifications are off on this phone.",
  on: "Notifications are on for this phone.",
  busy: "Checking…",
} as const;

/** Real notification control (production). Asks permission only when the owner taps the button. */
function LivePush() {
  const { state, enable, disable } = usePush();
  return (
    <div className="space-y-3 rounded-lg border border-line-light bg-white p-4">
      <p role="status" className="text-ink">
        {PUSH_COPY[state]}
      </p>
      <p className="text-sm text-muted-ink">
        A notification only tells you something is waiting. Open the app to read the details —
        customer names and numbers are never shown on your lock screen.
      </p>
      <div className="flex flex-wrap gap-2">
        {state === "on" ? (
          <button
            type="button"
            onClick={disable}
            className={btn({ variant: "outlineLight", size: "sm" })}
          >
            Turn off on this phone
          </button>
        ) : (
          <button
            type="button"
            onClick={enable}
            disabled={state === "busy" || state === "unsupported" || state === "denied"}
            className={btn({ variant: "primary", size: "sm" })}
          >
            Turn on notifications
          </button>
        )}
      </div>
    </div>
  );
}

/** Customer records: export, deletion and how long records are kept. */
function RecordsPanel() {
  const retention = useRetentionSettings().settings;
  const keep =
    retention === null
      ? ""
      : retention.mode === "indefinite"
        ? "Finished inquiries are kept until you delete them."
        : `Completed and closed inquiries are deleted automatically after ${retention.days} days.`;
  return (
    <Panel title="Customer records" action={DEMO_MODE ? <DemoPill /> : undefined}>
      <div className="space-y-4 rounded-lg border border-line-light bg-white p-4">
        <div className="space-y-2">
          <h3 className="font-semibold text-ink">Download a copy</h3>
          <p className="text-sm text-muted-ink">
            A spreadsheet (CSV) of every inquiry, with your private notes and any service details
            you recorded. It contains customer details, so keep it private.
          </p>
          <ExportButton />
        </div>
        <div className="space-y-1 border-t border-line-light pt-4">
          <h3 className="font-semibold text-ink">Delete a customer's record</h3>
          <p className="text-sm text-muted-ink">
            Open the inquiry and tap <strong>Delete this inquiry</strong>. You are asked to confirm
            first, and it cannot be undone.
          </p>
        </div>
        {keep && <p className="border-t border-line-light pt-4 text-sm text-muted-ink">{keep}</p>}
      </div>
    </Panel>
  );
}

function MorePage() {
  const notifications = useManager((s) => s.notifications);
  const settings = useManager((s) => s.settings);
  return (
    <div className="space-y-10">
      <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">More</h1>

      <div className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-x-10">
        <div className="min-w-0 space-y-10">
          <div id="notifications" className="scroll-mt-24 space-y-5">
            <Panel title="Notifications" action={DEMO_MODE ? <DemoPill /> : undefined}>
              {!DEMO_MODE && <LivePush />}
              {DEMO_MODE && (
                <>
                  <div className="rounded-lg border border-line-light bg-white">
                    <p className="border-b border-line-light px-4 py-3 text-sm text-muted-ink">
                      What a notification on your phone will look like
                    </p>
                    <div className="m-4 flex gap-3 rounded-xl bg-ink p-4 text-white">
                      <BellRing className="mt-0.5 size-5 shrink-0 text-teal" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">New detailing quote request</p>
                        <p className="text-sm text-mist">
                          A new customer inquiry is waiting. Tap to review the details.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="divide-y divide-line-light rounded-lg border border-line-light bg-white">
                    <Toggle
                      id="n-quotes"
                      label="New customer inquiries"
                      checked={settings.quotes}
                      onChange={(v) => updateSettings({ quotes: v })}
                    />
                    <Toggle
                      id="n-partners"
                      label="New partnership inquiries"
                      checked={settings.partnerships}
                      onChange={(v) => updateSettings({ partnerships: v })}
                    />
                    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-ink">
                        Phone notifications:{" "}
                        <strong>
                          {settings.permission === "demo-enabled"
                            ? "On (demo)"
                            : "Not turned on yet"}
                        </strong>
                      </p>
                      <button
                        type="button"
                        onClick={() => updateSettings({ permission: "demo-enabled" })}
                        disabled={settings.permission === "demo-enabled"}
                        className={btn({ variant: "primary", size: "sm" })}
                      >
                        Enable notifications
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-ink">
                    Demonstration only: your phone isn't asked for permission and no notifications
                    are sent.
                  </p>
                </>
              )}
              {DEMO_MODE && (
                <>
                  <h3 className="pt-2 font-display text-[1.4rem] font-bold text-ink">Recent</h3>
                  {notifications.length ? (
                    <ul className="space-y-2">
                      {notifications.map((n) => (
                        <li key={n.id}>
                          <Link
                            to="/manager/inquiries/$id"
                            params={{ id: n.inquiryId }}
                            className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg border border-line-light bg-white p-4 hover:border-ink/40"
                          >
                            <span
                              aria-hidden="true"
                              className={`mt-2 size-2 rounded-full ${n.read ? "bg-line-light" : "bg-teal"}`}
                            />
                            <span className="min-w-0">
                              <span className="block font-semibold text-ink">
                                {n.title}
                                {!n.read && (
                                  <span className="ml-2 text-xs font-semibold text-teal-deep">
                                    Unread
                                  </span>
                                )}
                              </span>
                              <span className="block text-sm text-slate">{n.body}</span>
                              <span className="block text-xs text-muted-ink">
                                {formatWhen(n.at)}
                              </span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line-light bg-white p-6 text-center text-slate">
                      No notifications yet.
                    </p>
                  )}
                </>
              )}
            </Panel>
          </div>

          <div id="website-photos" className="scroll-mt-24">
            <Link
              to="/manager/website"
              data-testid="website-photos-link"
              className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-lg border border-line-light bg-white p-4 hover:border-ink/40"
            >
              <Image className="size-6 text-teal-deep" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-display text-[1.35rem] font-bold leading-tight text-ink">
                  Edit my website photos
                </span>
                <span className="block text-sm text-slate">
                  Add or change the photos and videos on your website.
                </span>
              </span>
              <ChevronRight className="size-5 text-muted-ink" aria-hidden="true" />
            </Link>
          </div>

          <div id="grow" className="scroll-mt-24">
            <Link
              to="/manager/growth"
              data-testid="growth-link"
              className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-lg bg-ink p-4 text-white hover:bg-ink-2"
            >
              <span className="grid size-12 place-items-center rounded-full bg-teal/15">
                <TrendingUp className="size-6 text-teal" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-[1.5rem] font-bold leading-tight">
                  Grow my business
                </span>
                <span className="block text-sm text-mist">
                  Find local partners, copy ready-to-use messages, and turn a prospect into a
                  record.
                </span>
              </span>
              <ChevronRight className="size-5 text-teal" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="min-w-0 space-y-10">
          <div id="records" className="scroll-mt-24">
            <RecordsPanel />
          </div>

          <div id="settings" className="scroll-mt-24 space-y-10">
            <Panel title="Data retention" action={DEMO_MODE ? <DemoPill /> : undefined}>
              <RetentionCard />
            </Panel>
            <div id="health" className="scroll-mt-24">
              <Panel title="System health" action={DEMO_MODE ? <DemoPill /> : undefined}>
                <HealthCard />
              </Panel>
            </div>
          </div>

          <div id="help" className="scroll-mt-24">
            <Panel title="Settings & help">
              <ol className="space-y-2">
                {STEPS.map((s, i) => (
                  <li
                    key={s}
                    className="flex items-center gap-4 rounded-lg border border-line-light bg-white p-4"
                  >
                    <span className="font-display text-3xl font-bold text-teal-deep">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="text-ink">{s}</span>
                  </li>
                ))}
              </ol>
              {DEMO_MODE ? (
                <>
                  <p className="text-sm text-muted-ink">
                    Adding to your home screen and phone notifications will be set up in the
                    finished app.
                  </p>
                  <button
                    type="button"
                    onClick={resetManager}
                    className={btn({ variant: "outlineLight", size: "sm" })}
                  >
                    Reset demo data
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-ink">
                    iPhone: open this page in Safari, tap Share, then Add to Home Screen. Android:
                    open in Chrome, tap the menu, then Install app.
                  </p>
                  <button
                    type="button"
                    onClick={signOut}
                    className={btn({ variant: "outlineLight", size: "sm" })}
                  >
                    Sign out
                  </button>
                </>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
