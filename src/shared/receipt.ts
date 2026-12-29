/** The private visit receipt a customer opens from Bob's text. Holds no last name, address, phone or email. */
import type { PlanStatusDto } from "./plans";

export interface VisitReceiptDto {
  firstName: string;
  /** YYYY-MM-DD */
  date: string;
  service: string;
  vehicle: string;
  priceCents: number;
  /** "" when no review link is configured: the button is then not shown. */
  reviewUrl: string;
  /** For "Send a friend". Names nobody. */
  friendCode: string;
  /** The referral discount taken off this job, or null. */
  discountPercent: number | null;
  /** Members only. */
  plan: PlanStatusDto | null;
  /** What "Book again" starts from. */
  again: { vehicle: string; extraIds: string[]; also: string };
}

export interface ReceiptStatusDto {
  /** A completed job with a price: a link can be sent. */
  ready: boolean;
  /** Links that currently open. */
  links: number;
}
