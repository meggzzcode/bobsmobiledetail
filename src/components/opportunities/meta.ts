import {
  Car,
  FileText,
  Handshake,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  type LucideIcon,
} from "lucide-react";
import type { ContactMethod, OpportunityCategory } from "@/features/opportunities/types";

/** Every reason shows its icon AND its words: it is never told apart by colour alone. */
export const CATEGORY_META: Record<OpportunityCategory, { label: string; Icon: LucideIcon }> = {
  returning: { label: "Returning customer", Icon: RotateCcw },
  maintenance: { label: "Maintenance", Icon: Sparkles },
  quote: { label: "Quote", Icon: FileText },
  vehicle: { label: "Another vehicle", Icon: Car },
  partner: { label: "Previous partner", Icon: Handshake },
  review: { label: "Review", Icon: Star },
  referral: { label: "Referral", Icon: Share2 },
};

export const METHOD_ICON: Record<ContactMethod, LucideIcon> = {
  call: Phone,
  text: MessageSquare,
  email: Mail,
};

export const OPP_FIELD =
  "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";
