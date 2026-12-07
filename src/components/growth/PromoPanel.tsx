import { Download, Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { btn } from "@/components/site/btn";
import { CopyButton } from "@/features/toolkit/ui/CopyButton";
import { PREVIEW_LINK_NOTE, qrAllowed, type PromoOrigin } from "@/features/toolkit/promo/links";
import { flyerSvg, svgDataUrl, svgToPng, type FlyerModel } from "@/features/toolkit/promo/flyer";
import { qrMatrix } from "@/features/toolkit/promo/qr";
import { Notice, ShareButton, card, field, labelCls } from "./kit";

const PRINT_CSS = `@media print {
  body.printing-flyer * { visibility: hidden !important; }
  body.printing-flyer [data-print-target], body.printing-flyer [data-print-target] * { visibility: visible !important; }
  body.printing-flyer [data-print-target] { position: fixed; left: 0; top: 0; width: 100%; max-width: none; }
  @page { margin: 0.3in; }
}`;

/** The link as a scannable code. Never shown for a link that is not final. */
export function QrCode({ url, label }: { url: string; label: string }) {
  const m = useMemo(() => qrMatrix(url), [url]);
  const quiet = 4;
  const n = m.length + quiet * 2;
  let d = "";
  m.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${n} ${n}`}
      className="size-44 rounded-md border border-line-light bg-white"
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

export function FlyerCard({
  model,
  fileName,
  final,
}: {
  model: FlyerModel;
  fileName: string;
  final: boolean;
}) {
  const svg = useMemo(() => flyerSvg({ ...model, preview: !final }), [model, final]);
  const [busy, setBusy] = useState("");
  const [canShareFile, setCanShareFile] = useState(false);
  useEffect(() => {
    try {
      const f = new File([""], "x.png", { type: "image/png" });
      setCanShareFile(
        typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }),
      );
    } catch {
      setCanShareFile(false);
    }
  }, []);
  const id = `flyer-${fileName}`;
  function print() {
    const el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("data-print-target", "1");
    document.body.classList.add("printing-flyer");
    const done = () => {
      el.removeAttribute("data-print-target");
      document.body.classList.remove("printing-flyer");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }
  async function download() {
    setBusy("Preparing the picture…");
    try {
      const blob = await svgToPng(svg);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${fileName}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setBusy("");
    } catch {
      setBusy("The picture could not be made on this device. Use Print instead.");
    }
  }
  async function shareImage() {
    try {
      const blob = await svgToPng(svg);
      await navigator.share({
        files: [new File([blob], `${fileName}.png`, { type: "image/png" })],
      });
    } catch {
      /* cancelled */
    }
  }
  return (
    <div className="space-y-3">
      <style>{PRINT_CSS}</style>
      <div
        id={id}
        className="max-w-sm overflow-hidden rounded-md border border-line-light shadow-sm"
      >
        <img
          src={svgDataUrl(svg)}
          alt={`Flyer: ${model.kind === "visit" ? `visit at ${model.communityName}` : `${model.communityName} community page`}${final ? "" : " (preview)"}`}
          width={850}
          height={1100}
          className="block h-auto w-full"
        />
      </div>
      {final ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={print} className={btn({ variant: "primary", size: "sm" })}>
            <Printer className="size-4" aria-hidden="true" /> Print flyer
          </button>
          <button
            type="button"
            onClick={() => void download()}
            className={btn({ variant: "outlineLight", size: "sm" })}
          >
            <Download className="size-4" aria-hidden="true" /> Download picture
          </button>
          {canShareFile && (
            <button
              type="button"
              onClick={() => void shareImage()}
              className={btn({ variant: "outlineLight", size: "sm" })}
            >
              Share picture
            </button>
          )}
        </div>
      ) : (
        <Notice>Printing and downloading are off while the link is a preview.</Notice>
      )}
      <p role="status" aria-live="polite" className="text-sm text-slate">
        {busy}
      </p>
    </div>
  );
}

export function PreviewNotice() {
  return (
    <Notice tone="warn">
      <strong>Preview link (not final).</strong>{" "}
      {PREVIEW_LINK_NOTE.replace(/^Preview link \(not final\)\.\s*/, "")}
    </Notice>
  );
}

/** The link itself, readable and copyable. */
export function LinkBlock({ idBase, url, title }: { idBase: string; url: string; title: string }) {
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <label htmlFor={`${idBase}-link`} className={labelCls}>
          Link
        </label>
        <input
          id={`${idBase}-link`}
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className={`${field} font-mono text-sm`}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={url} label="Copy link" />
        <ShareButton text={title} url={url} title={title} label="Share link" />
      </div>
    </div>
  );
}

/** Ready-to-share wording for a link. The owner copies or shares it; nothing is sent. */
export function MessageBlock({ shareText, title }: { shareText: string; title: string }) {
  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-ink">Ready-to-share message</h3>
      <pre
        tabIndex={0}
        aria-label="Ready-to-share message"
        className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink"
      >
        {shareText}
      </pre>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={shareText} label="Copy message" variant="outlineLight" />
        <ShareButton text={shareText} title={title} label="Share message" />
      </div>
    </div>
  );
}

/** QR code, with the exact address it opens printed beneath so it can be checked by eye. */
export function QrBlock({ url, title }: { url: string; title: string }) {
  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-ink">QR code</h3>
      <QrCode url={url} label={`QR code for ${title}`} />
      <p className="break-all text-sm text-slate" data-testid="qr-target">
        Opens: {url}
      </p>
    </div>
  );
}

/**
 * Everything the owner can share for one link: the link, ready-to-share wording, a QR code and a
 * flyer. Not-final links are marked and cannot be printed or downloaded.
 */
export function PromoPanel({
  idBase,
  title,
  url,
  origin,
  shareText,
  flyer,
  note,
}: {
  idBase: string;
  title: string;
  url: string;
  origin: PromoOrigin;
  shareText: string;
  flyer?: FlyerModel | null;
  note?: string;
}) {
  const final = qrAllowed(origin);
  return (
    <div className={card} data-testid="promo-panel">
      <h3 className="font-display text-[1.3rem] font-bold leading-tight text-ink">{title}</h3>
      {note && <p className="text-sm text-slate">{note}</p>}
      {!final && <PreviewNotice />}
      <LinkBlock idBase={idBase} url={url} title={title} />
      <MessageBlock shareText={shareText} title={title} />
      {final ? <QrBlock url={url} title={title} /> : null}
      {flyer && (
        <div className="space-y-2">
          <h3 className="font-semibold text-ink">Flyer</h3>
          <FlyerCard model={flyer} fileName={`${idBase}-flyer`} final={final} />
        </div>
      )}
    </div>
  );
}
