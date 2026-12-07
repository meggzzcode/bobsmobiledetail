/**
 * Printable flyer as one SVG (letter portrait). The same SVG is shown on screen, printed, and
 * rendered to a PNG for download, so what the owner sees is what comes out. It uses a text wordmark
 * and system fonts (an SVG drawn as an image cannot load web fonts or external pictures), carries no
 * property-manager logo and makes no endorsement claim.
 */
import { qrMatrix } from "./qr";

export interface FlyerModel {
  kind: "community" | "visit";
  businessName: string;
  phone: string;
  communityName: string;
  url: string;
  /** Visit flyers only. */
  date?: string;
  time?: string;
  service?: string;
  price?: string;
  status?: "proposed" | "confirmed";
  deadline?: string;
  /** The link is not final: draw a placeholder instead of a QR code that would lead nowhere. */
  preview?: boolean;
}

const W = 850;
const H = 1100;
const INK = "#172125";
const TEAL = "#085A63";
const PAPER = "#F7F8F6";
const SERIF = "'Barlow Condensed', 'Arial Narrow', 'Roboto Condensed', sans-serif";
const SANS = "'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";

export const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );

/** Greedy word wrap by character count (SVG has no automatic wrapping). */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + " " + w).length > max) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

function textBlock(
  lines: string[],
  x: number,
  y: number,
  size: number,
  opts: { weight?: number; fill?: string; font?: string; lh?: number; anchor?: string } = {},
): string {
  const lh = opts.lh ?? size * 1.25;
  return lines
    .map(
      (l, i) =>
        `<text x="${x}" y="${y + i * lh}" font-family="${opts.font ?? SANS}" font-size="${size}" font-weight="${opts.weight ?? 400}" fill="${opts.fill ?? INK}" text-anchor="${opts.anchor ?? "start"}">${esc(l)}</text>`,
    )
    .join("");
}

function qrSvg(url: string, x: number, y: number, size: number): string {
  const m = qrMatrix(url);
  const quiet = 4;
  const cell = size / (m.length + quiet * 2);
  let d = "";
  m.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) d += `M${(c + quiet) * cell},${(r + quiet) * cell}h${cell}v${cell}h${-cell}z`;
    }),
  );
  return `<g transform="translate(${x} ${y})"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000" shape-rendering="crispEdges"/></g>`;
}

export function flyerSvg(f: FlyerModel): string {
  const visit = f.kind === "visit";
  const head = visit ? "Detailing visit" : "Car care that comes to you";
  const sub = visit
    ? f.communityName
    : `${f.businessName} visits ${f.communityName} from time to time.`;
  const parts: string[] = [];
  parts.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  parts.push(`<rect width="${W}" height="150" fill="${INK}"/>`);
  parts.push(textBlock([f.businessName], 56, 92, 44, { weight: 700, fill: "#fff", font: SERIF }));
  parts.push(`<rect x="56" y="108" width="56" height="4" fill="#E850CA"/>`);
  parts.push(
    textBlock(["MOBILE DETAILING AT YOUR COMMUNITY"], 56, 136, 15, {
      weight: 700,
      fill: "#16CBCD",
    }),
  );
  parts.push(textBlock([head], 56, 250, 58, { weight: 700, font: SERIF }));
  parts.push(
    textBlock(visit ? [sub] : wrap(sub, 46), 56, 305, visit ? 34 : 28, {
      fill: TEAL,
      weight: 600,
      lh: 36,
    }),
  );
  let y = visit ? 390 : 400;
  if (visit) {
    parts.push(textBlock([f.date ?? ""], 56, y, 46, { weight: 700, font: SERIF }));
    parts.push(textBlock([f.time ?? ""], 56, y + 56, 38, { weight: 600 }));
    parts.push(textBlock([`${f.service ?? ""}`], 56, y + 120, 30, { weight: 600, fill: TEAL }));
    parts.push(textBlock([`${f.price ?? ""} per vehicle`], 56, y + 160, 28));
    parts.push(
      `<rect x="56" y="${y + 200}" width="${f.status === "confirmed" ? 300 : 360}" height="44" rx="6" fill="${f.status === "confirmed" ? TEAL : "#fff"}" stroke="${TEAL}" stroke-width="2"/>`,
    );
    parts.push(
      textBlock(
        [f.status === "confirmed" ? "Visit confirmed" : "Proposed visit: not yet confirmed"],
        74,
        y + 230,
        21,
        { weight: 700, fill: f.status === "confirmed" ? "#fff" : TEAL },
      ),
    );
    if (f.deadline)
      parts.push(textBlock(wrap(`Request by ${f.deadline}`, 34), 56, y + 290, 22, { fill: INK }));
    y += 350;
  } else {
    parts.push(
      textBlock(
        wrap("See upcoming dates and request an appointment time online. No trip to a shop.", 36),
        56,
        y,
        30,
        { lh: 40 },
      ),
    );
    y += 150;
  }
  parts.push(
    `<rect x="56" y="${H - 380}" width="${W - 112}" height="250" rx="10" fill="#fff" stroke="${INK}" stroke-opacity=".15"/>`,
  );
  parts.push(
    f.preview
      ? `<rect x="80" y="${H - 360}" width="210" height="210" fill="#fff" stroke="#59605D" stroke-width="3" stroke-dasharray="10 8"/>${textBlock(["PREVIEW", "QR code appears", "once your website", "address is set"], 185, H - 280, 19, { weight: 700, fill: "#2C3538", anchor: "middle", lh: 26 })}`
      : qrSvg(f.url, 80, H - 360, 210),
  );
  parts.push(
    textBlock(["Request your", "appointment time"], 320, H - 300, 36, {
      weight: 700,
      font: SERIF,
      lh: 44,
    }),
  );
  parts.push(
    textBlock(wrap("Scan the code with your phone camera, or visit:", 34), 320, H - 205, 20, {
      fill: "#2C3538",
      lh: 26,
    }),
  );
  parts.push(
    textBlock(wrap(f.url.replace(/^https?:\/\//, ""), 34), 320, H - 150, 20, {
      weight: 700,
      fill: TEAL,
      lh: 26,
    }),
  );
  parts.push(textBlock([`Questions? ${f.phone}`], 56, H - 70, 24, { weight: 600 }));
  void y;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${parts.join("")}</svg>`;
}

export const svgDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Renders the SVG to a PNG blob (browser only). */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok();
    img.onerror = () => bad(new Error("Could not draw the flyer."));
    img.src = svgDataUrl(svg);
  });
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not draw the flyer.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((ok, bad) =>
    canvas.toBlob((b) => (b ? ok(b) : bad(new Error("Could not make the picture."))), "image/png"),
  );
}
