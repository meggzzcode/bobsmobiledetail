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
  /** "about 45 min" */
  duration?: string;
  /** Public work area ("Rear of the clubhouse lot"). */
  workArea?: string;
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

/**
 * Breaks an address into lines at "/" boundaries (a URL has no spaces to wrap at), hard-splitting only a single
 * segment that is longer than a line, so the printed address is never cut off at the edge of the flyer.
 */
export function wrapUrl(url: string, max: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const seg of url.split(/(?<=\/)/)) {
    let rest = seg;
    while (rest.length > max) {
      if (cur) {
        lines.push(cur);
        cur = "";
      }
      lines.push(rest.slice(0, max));
      rest = rest.slice(max);
    }
    if (cur && (cur + rest).length > max) {
      lines.push(cur);
      cur = rest;
    } else cur += rest;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** The benefit headline every flyer leads with (after Bob's branding). */
export const FLYER_HEADLINE = ["A cleaner car,", "right here at home."] as const;

export function flyerSvg(f: FlyerModel): string {
  const visit = f.kind === "visit";
  const confirmed = f.status === "confirmed";
  const parts: string[] = [];
  parts.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  // 1. Bob's branding
  parts.push(`<rect width="${W}" height="150" fill="${INK}"/>`);
  parts.push(textBlock([f.businessName], 56, 92, 44, { weight: 700, fill: "#fff", font: SERIF }));
  parts.push(`<rect x="56" y="108" width="56" height="4" fill="#E850CA"/>`);
  parts.push(
    textBlock(["MOBILE DETAILING AT YOUR COMMUNITY"], 56, 136, 15, {
      weight: 700,
      fill: "#16CBCD",
    }),
  );
  // 2. Benefit headline
  parts.push(
    textBlock([...FLYER_HEADLINE], 56, 236, 66, { weight: 700, font: SERIF, lh: 68, fill: INK }),
  );
  // 3. Community name
  const nameLines = wrap(visit ? f.communityName : `At ${f.communityName}`, 30).slice(0, 2);
  const nameTop = 236 + 68 + 52;
  parts.push(textBlock(nameLines, 56, nameTop, 38, { fill: TEAL, weight: 700, lh: 42 }));
  let y = nameTop + (nameLines.length - 1) * 42;
  if (visit) {
    if (f.workArea) {
      const where = wrap(`Where: ${f.workArea}`, 52).slice(0, 2);
      parts.push(textBlock(where, 56, y + 34, 22, { fill: "#2C3538", lh: 28 }));
      y += 34 + (where.length - 1) * 28 - 8;
    }
    // 4. Visit date and time, 5. service, price, duration
    parts.push(textBlock([f.date ?? ""], 56, y + 62, 48, { weight: 700, font: SERIF }));
    parts.push(textBlock([f.time ?? ""], 56, y + 104, 32, { weight: 600 }));
    parts.push(textBlock([f.service ?? ""], 56, y + 148, 30, { weight: 600, fill: TEAL }));
    parts.push(
      textBlock(
        [`${f.price ?? ""} per vehicle${f.duration ? ` · ${f.duration}` : ""}`],
        56,
        y + 186,
        27,
      ),
    );
    // Provisional or confirmed, in words and as a filled/outlined tag (never colour alone)
    parts.push(
      `<rect x="56" y="${y + 208}" width="${confirmed ? 300 : 430}" height="44" rx="6" fill="${confirmed ? TEAL : "#fff"}" stroke="${TEAL}" stroke-width="2"${confirmed ? "" : ' stroke-dasharray="8 5"'}/>`,
    );
    parts.push(
      textBlock(
        [confirmed ? "Visit confirmed" : "Proposed visit: not yet confirmed"],
        74,
        y + 238,
        23,
        { weight: 700, fill: confirmed ? "#fff" : TEAL },
      ),
    );
    y += 252;
    if (f.deadline) {
      const dl = wrap(`${confirmed ? "Book by" : "Decision by"} ${f.deadline}`, 54).slice(0, 2);
      parts.push(textBlock(dl, 56, y + 34, 23, { fill: INK, lh: 28, weight: 600 }));
      y += 34 + (dl.length - 1) * 28;
    }
  } else {
    parts.push(
      textBlock(
        wrap(
          "Convenient mobile detailing, right here in your community. Choose an upcoming visit and select a time that works for you.",
          40,
        ),
        56,
        y + 70,
        30,
        { lh: 40 },
      ),
    );
    parts.push(
      textBlock(
        wrap("The price and times are listed with each upcoming visit.", 52),
        56,
        y + 230,
        23,
        {
          fill: "#2C3538",
          lh: 30,
        },
      ),
    );
    y += 262;
  }
  // 6. QR + booking action. The card is anchored at the bottom and sized to the room left, so the QR is as large
  // as the content allows and there is no empty band above it.
  const cardBottom = H - 96;
  const cardH = Math.max(250, Math.min(350, cardBottom - (y + 34)));
  const top = cardBottom - cardH;
  const q = cardH - 44;
  parts.push(
    `<rect x="56" y="${top}" width="${W - 112}" height="${cardH}" rx="10" fill="#fff" stroke="${INK}" stroke-opacity=".15"/>`,
  );
  parts.push(
    f.preview
      ? `<rect x="78" y="${top + 22}" width="${q}" height="${q}" fill="#fff" stroke="#59605D" stroke-width="3" stroke-dasharray="10 8"/>${textBlock(["PREVIEW", "QR code appears", "once your website", "address is set"], 78 + q / 2, top + 22 + q / 2 - 36, 19, { weight: 700, fill: "#2C3538", anchor: "middle", lh: 26 })}`
      : qrSvg(f.url, 78, top + 22, q),
  );
  const tx = 78 + q + 32;
  const cta = !visit ? "See upcoming dates" : confirmed ? "Book a time" : "Request a time";
  const bare = f.url.replace(/^https?:\/\//, "");
  const urlLines = wrapUrl(bare, 38);
  const urlSize = urlLines.length > 4 ? 13 : 15;
  const scan = wrap("Scan with your phone camera, or visit:", 34);
  const blockH = 40 + scan.length * 24 + 8 + urlLines.length * (urlSize + 6);
  let ty = top + Math.max(24, (cardH - blockH) / 2) + 36;
  parts.push(textBlock([cta], tx, ty, 40, { weight: 700, font: SERIF }));
  ty += 34;
  parts.push(textBlock(scan, tx, ty, 18, { fill: "#2C3538", lh: 24 }));
  ty += scan.length * 24 + 8;
  // The address: broken at "/" so it always fits inside the card (never clipped at the edge).
  parts.push(textBlock(urlLines, tx, ty, urlSize, { weight: 700, fill: TEAL, lh: urlSize + 6 }));
  // 7. Contact
  parts.push(textBlock([`Questions? ${f.phone}`], 56, H - 46, 26, { weight: 600 }));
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
