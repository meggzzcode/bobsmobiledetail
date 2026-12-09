import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";
import { useCustomerContact } from "@/features/opportunities/hooks";
import type { ContactMethod } from "@/features/opportunities/types";
import { METHOD_LABELS } from "@/features/opportunities/format";
import { METHOD_ICON } from "./meta";

/**
 * Opens the owner's own Phone, Messages or Mail app through ContactAction. This NEVER records anything:
 * only the explicit "Mark as reached out" button does.
 */
export function ContactButtons({
  inquiryId,
  name,
  methods,
  first = false,
  variant = "outlineLight",
}: {
  inquiryId: string;
  name: string;
  methods: ContactMethod[];
  /** Show only the preferred available method (used on the list card). */
  first?: boolean;
  variant?: "primary" | "outlineLight";
}) {
  const c = useCustomerContact(inquiryId);
  const usable = methods.filter((m) => (m === "email" ? !!c.email : !!c.phone));
  const shown = first ? usable.slice(0, 1) : usable;
  if (!shown.length) return null;
  return (
    <>
      {shown.map((m, i) => {
        const Icon = METHOD_ICON[m];
        return (
          <ContactAction
            key={m}
            kind={m}
            target={{ name, value: m === "email" ? c.email : c.phone }}
            subject=""
            ariaLabel={`${METHOD_LABELS[m]} ${name}`}
            className={btn({ variant: first || i === 0 ? variant : "outlineLight", size: "sm" })}
          >
            <Icon className="size-4" aria-hidden="true" />
            {METHOD_LABELS[m]}
          </ContactAction>
        );
      })}
    </>
  );
}
