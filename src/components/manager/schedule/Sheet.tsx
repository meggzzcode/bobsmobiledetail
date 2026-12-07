import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A short bottom sheet on phones (safe-area aware, scrolls inside), a centred panel from sm up.
 * Radix handles focus, Escape and returning focus; animation is dropped for reduced motion.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string | undefined;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/60 motion-reduce:animate-none" />
        <D.Content className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-paper shadow-2xl motion-reduce:animate-none sm:bottom-auto sm:top-[6vh] sm:max-w-xl sm:rounded-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-line-light px-4 pb-3 pt-4">
            <div className="min-w-0">
              <D.Title className="font-display text-[1.7rem] leading-tight font-bold text-ink">
                {title}
              </D.Title>
              {description ? (
                <D.Description className="mt-0.5 text-sm text-slate">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{title}</D.Description>
              )}
            </div>
            <D.Close
              className="grid size-11 shrink-0 place-items-center rounded-full border border-line-light bg-white text-ink"
              aria-label="Close"
            >
              <X className="size-5" aria-hidden="true" />
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
            {children}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const field =
  "block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink focus:border-teal-deep";
export const areaField =
  "block w-full rounded-md border border-input bg-white p-3 text-base text-ink focus:border-teal-deep";
export const labelCls = "text-sm font-medium text-slate";
