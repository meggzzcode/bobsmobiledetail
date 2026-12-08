/**
 * Shapes for the Manager's Help & Support page. The words live in help-content.ts; this file only says what a
 * category, a topic and a link are, so another business can supply its own content without touching the page.
 */

/** Every place Help may send the owner. Each one is a Manager screen that exists (a test checks the route files). */
export type HelpDestination =
  | "home"
  | "inquiries"
  | "inquiries-new"
  | "schedule"
  | "website"
  | "growth"
  | "growth-partnerships"
  | "growth-find"
  | "growth-promote"
  | "more"
  | "more-notifications"
  | "more-records"
  | "more-retention"
  | "more-health"
  | "more-settings";

export interface HelpLink {
  label: string;
  to: HelpDestination;
}

export interface HelpTopic {
  /** Unique across the page; used in the address (#id) so a topic can be opened directly. */
  id: string;
  /** The question, in the owner's words. */
  q: string;
  /** Short paragraphs (plain text). */
  body?: string[];
  /** Numbered steps. */
  steps?: string[];
  /** One extra sentence worth noticing. */
  note?: string;
  links?: HelpLink[];
  /** Extra words people might type when searching (not shown). */
  keywords?: string;
}

export type HelpIcon = "users" | "calendar" | "globe" | "growth" | "phone" | "fix";

export interface HelpCategory {
  id: string;
  title: string;
  /** One line under the title. */
  blurb: string;
  icon: HelpIcon;
  topics: HelpTopic[];
}
