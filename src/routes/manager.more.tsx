import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { BellRing, ChevronDown } from "lucide-react";
import { resetManager, updateSettings, useManager } from "@/features/manager/store";
import { managerHead } from "@/components/manager/head";
import { DemoPill, formatWhen } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { DEMO_MODE } from "@/config/demo";
import { signOut, useInstall, usePush } from "@/features/manager/pwa";
import { InstallGuide } from "@/components/manager/InstallApp";
import { StartAddressCard } from "@/components/manager/StartAddressCard";
import { useRetentionSettings } from "@/features/manager/source";
import { HealthCard, RetentionCard } from "@/components/manager/SettingsCards";
import { ExportButton } from "@/components/manager/ExportButton";
import { MoreList } from "@/components/manager/MoreList";

export const Route = createFileRoute("/manager/more")({
  head: () => managerHead("Settings"),
  component: MorePage,
});

/**
 * One heavy panel behind its own entry. Closed until the owner opens it, or until the menu row above it (a link
 * with this panel's id as its address hash) is tapped.
 */
function Fold({
  id,
  title,
  summary,
  demo,
  children,
}: {
  id: string;
  title: string;
  /** One line shown while closed. */
  summary?: string;
  demo?: boolean;
  children: ReactNode;
}) {
  const hash = useLocation({ select: (l) => l.hash });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (hash === id) {
      setOpen(true);
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    }
  }, [hash, id]);
  return (
    <details
      id={id}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="group scroll-mt-24 rounded-lg border border-line-light bg-white"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <h2 className="font-display text-[1.4rem] leading-tight font-bold text-ink">{title}</h2>
            {demo && DEMO_MODE && <DemoPill />}
          </span>
          {summary && <span className="block text-sm text-muted-ink">{summary}</span>}
        </span>
        <ChevronDown
          className="size-5 shrink-0 text-slate transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      {open && <div className="space-y-4 px-4 pb-4">{children}</div>}
    </details>
  );
}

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
  unsupported: "This browser can't receive notifications.",
  homescreen: "Add to Home Screen first, then open the app from its new icon.",
  disabled: "Notifications are not switched on for this site.",
  denied: "Blocked. Turn notifications on in your phone's Settings, then come back.",
  error: "We couldn't change notifications just now. Check your connection and try again.",
  off: "Notifications are off on this phone.",
  on: "Notifications are on for this phone.",
  busy: "Checking…",
} as const;

/** Real notification control (production). Asks permission only when the owner taps the button. */
function LivePush() {
  const { state, enable, disable, test } = usePush();
  const app = useInstall();
  const [sent, setSent] = useState("");
  // On an iPhone, notifications only exist inside the installed app.
  const shown = state === "unsupported" && app.ios && !app.standalone ? "homescreen" : state;
  return (
    <div className="space-y-3 rounded-lg border border-line-light bg-white p-4">
      <p role="status" className="text-ink">
        {PUSH_COPY[shown]}
      </p>
      <p className="text-sm text-muted-ink">
        A notification only tells you something is waiting. Open the app to read the details —
        customer names and numbers are never shown on your lock screen.
      </p>
      <div className="flex flex-wrap gap-2">
        {state === "on" ? (
          <>
            <button
              type="button"
              onClick={() =>
                void test().then((ok) =>
                  setSent(
                    ok ? "Sent. It looks like a new-request alert." : "The test could not be sent.",
                  ),
                )
              }
              className={btn({ variant: "primary", size: "sm" })}
            >
              Send a test
            </button>
            <button
              type="button"
              onClick={disable}
              className={btn({ variant: "outlineLight", size: "sm" })}
            >
              Turn off on this phone
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={enable}
            disabled={state !== "off" && state !== "error"}
            className={btn({ variant: "primary", size: "sm" })}
          >
            Turn on notifications
          </button>
        )}
      </div>
      {sent && (
        <p role="status" className="text-sm text-ink">
          {sent}
        </p>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-teal-deep underline underline-offset-4">
          How to add this to your phone
        </summary>
        <InstallGuide />
      </details>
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
    <div className="space-y-4">
      <div className="space-y-4">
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
    </div>
  );
}

function MorePage() {
  const notifications = useManager((s) => s.notifications);
  const settings = useManager((s) => s.settings);
  return (
    <div className="space-y-6 lg:max-w-3xl">
      <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">Settings</h1>

      <MoreList />

      <div className="space-y-2" data-testid="more-panels">
        <Fold id="notifications" title="Notifications" demo>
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
                      {settings.permission === "demo-enabled" ? "On (demo)" : "Not turned on yet"}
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
                Demonstration only: your phone isn't asked for permission and no notifications are
                sent.
              </p>
              <h3 className="pt-2 font-display text-[1.4rem] font-bold text-ink">Recent</h3>
              {notifications.length ? (
                <ul className="space-y-2">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <Link
                        to="/manager/inquiries/$id"
                        params={{ id: n.inquiryId }}
                        className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg border border-line-light bg-white p-4 hover:border-ink/40"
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
                          <span className="block text-xs text-muted-ink">{formatWhen(n.at)}</span>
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
        </Fold>

        <Fold id="phone" title="Phone and sign-in">
          {DEMO_MODE ? (
            <>
              <p className="text-sm text-muted-ink">
                Adding to your home screen and phone notifications will be set up in the finished
                app.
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
                iPhone: open this page in Safari, tap Share, then Add to Home Screen. Android: open
                in Chrome, tap the menu, then Install app.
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
        </Fold>

        <Fold id="start" title="Where I start from" summary="Private. Used for travel miles">
          <StartAddressCard />
        </Fold>

        <h2 className="pt-4 text-sm font-semibold text-muted-ink">For your website helper</h2>
        <Fold id="records" title="Customer records" demo>
          <RecordsPanel />
        </Fold>

        <Fold id="retention" title="Retention" summary="How long finished inquiries are kept" demo>
          <RetentionCard />
        </Fold>

        <Fold id="health" title="System health" summary="Check that everything is connected" demo>
          <HealthCard />
        </Fold>
      </div>
    </div>
  );
}
