import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Space the on-screen keyboard takes from the bottom of the layout viewport (iOS Safari does not shrink it).
 * Zero where the browser resizes the page itself or has no visual viewport. The sheet lifts by this much and
 * limits its height to what is still visible, so the focused field and the save button stay reachable.
 */
function useKeyboardInset(active: boolean): { inset: number; visible: number | null } {
  const [v, setV] = useState<{ inset: number; visible: number | null }>({
    inset: 0,
    visible: null,
  });
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !vv) return;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setV(inset > 80 ? { inset, visible: vv.height } : { inset: 0, visible: null });
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [active]);
  return v;
}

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
  const kb = useKeyboardInset(open);
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/60 motion-reduce:animate-none" />
        <D.Content
          data-testid="sheet"
          style={
            kb.visible
              ? { bottom: kb.inset, maxHeight: `${Math.round(kb.visible * 0.96)}px` }
              : undefined
          }
          onOpenAutoFocus={(e) => {
            // Opening a sheet must not pop the keyboard up: focus the sheet itself, not its first field.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-paper shadow-2xl outline-none motion-reduce:animate-none sm:bottom-auto sm:top-[6vh] sm:max-w-xl sm:rounded-2xl"
        >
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
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 [scroll-padding-bottom:6rem]">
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
