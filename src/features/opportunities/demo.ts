/**
 * Demonstration data source for Customer Opportunities: in-memory only, built from the fictional
 * fixtures and the same pure engine the Worker uses. Nothing is stored, sent or shared, and a reload
 * resets it. It never touches live data (the live client is in live.ts).
 */
import { useSyncExternalStore } from "react";
import { buildOpportunities, countCards } from "@/shared/opportunities-engine";
import {
  DEFAULT_OPPORTUNITY_SETTINGS,
  type OpportunityActionRequest,
  type OpportunityCard,
  type OpportunitySettings,
  type OpportunityState,
} from "@/shared/opportunities";
import { todayInGeorgia } from "@/shared/georgia-date";
import { buildDemoFixtures, type DemoContact, type DemoFixtures } from "./fixtures";

interface Demo extends DemoFixtures {
  today: string;
  settings: OpportunitySettings;
  done: Set<string>;
}

let demo: Demo | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function get(): Demo {
  const t = todayInGeorgia();
  if (!demo || demo.today !== t)
    demo = {
      ...buildDemoFixtures(t),
      today: t,
      settings: DEFAULT_OPPORTUNITY_SETTINGS,
      done: new Set(),
    };
  return demo;
}

/** Re-renders when the demo changes. Returns a version number only (no data). */
export function useDemoVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

export function demoCards(): OpportunityCard[] {
  const d = get();
  return buildOpportunities({
    today: d.today,
    records: d.records,
    state: d.state,
    settings: d.settings,
    // The demo shows the review actions; they only open the existing Promote Your Business tools.
    reviewLinkConfigured: true,
  });
}

export const demoCounts = () => countCards(demoCards());
export const demoSettings = (): OpportunitySettings => get().settings;
export const demoContact = (id: string): DemoContact | undefined => get().contacts[id];
export const demoIsRestricted = (id: string): boolean =>
  !!get().records.find((r) => r.id === id)?.restricted;

export function demoAct(r: OpportunityActionRequest) {
  const d = get();
  if (d.done.has(r.requestId)) return;
  d.done.add(r.requestId);
  const state: OpportunityState =
    r.action === "snooze" ? "snoozed" : r.action === "reached_out" ? "reached_out" : "dismissed";
  d.state = {
    byKey: {
      ...d.state.byKey,
      [r.key]: { state, ...(r.untilDate ? { untilDate: r.untilDate } : {}) },
    },
  };
  emit();
}

export function demoSetRestricted(inquiryId: string, restricted: boolean) {
  const d = get();
  d.records = d.records.map((x) => (x.id === inquiryId ? { ...x, restricted } : x));
  emit();
}

export function demoSetSettings(s: OpportunitySettings) {
  get().settings = s;
  emit();
}
