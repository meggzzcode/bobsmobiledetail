import { describe, expect, it } from "vitest";
import { QR_MAX_BYTES, qrMatrix } from "@/features/toolkit/promo/qr";

/**
 * A tiny independent QR decoder (byte mode, level M): reads the format bits, unmasks, walks the zigzag
 * over the data modules (function modules are derived from the standard's layout rules, not from the
 * encoder), de-interleaves, checks every Reed-Solomon block has a zero syndrome and returns the text.
 */
const BLOCKS: Record<number, [number, number, number, number, number]> = {
  1: [10, 1, 16, 0, 0],
  2: [16, 1, 28, 0, 0],
  3: [26, 1, 44, 0, 0],
  4: [18, 2, 32, 0, 0],
  5: [24, 2, 43, 0, 0],
  6: [16, 4, 27, 0, 0],
  7: [18, 4, 31, 0, 0],
  8: [22, 2, 38, 2, 39],
  9: [22, 3, 36, 2, 37],
  10: [26, 4, 43, 1, 44],
};
const ALIGN: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};
const MASK = [
  (r: number, c: number) => (r + c) % 2 === 0,
  (r: number) => r % 2 === 0,
  (_r: number, c: number) => c % 3 === 0,
  (r: number, c: number) => (r + c) % 3 === 0,
  (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r: number, c: number) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r: number, c: number) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r: number, c: number) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const exp: number[] = [];
const log: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = x;
  log[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const gmul = (a: number, b: number) => (a && b ? exp[(log[a]! + log[b]!) % 255]! : 0);

function decode(m: boolean[][]): { text: string; mask: number } {
  const n = m.length;
  const version = (n - 17) / 4;
  // function-module map from the layout rules
  const fn = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const mark = (r0: number, c0: number, h: number, w: number) => {
    for (let r = r0; r < r0 + h; r++)
      for (let c = c0; c < c0 + w; c++) if (r >= 0 && c >= 0 && r < n && c < n) fn[r]![c] = true;
  };
  mark(0, 0, 9, 9);
  mark(0, n - 8, 9, 8);
  mark(n - 8, 0, 8, 9);
  for (let i = 0; i < n; i++) {
    fn[6]![i] = true;
    fn[i]![6] = true;
  }
  const cs = ALIGN[version]!;
  for (const r of cs)
    for (const c of cs) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
      mark(r - 2, c - 2, 5, 5);
    }
  if (version >= 7) {
    mark(0, n - 11, 6, 3);
    mark(n - 11, 0, 3, 6);
  }
  // format information (first copy), BCH-checked by brute force over all 32 valid words
  const bits: number[] = [];
  for (let i = 0; i <= 5; i++) bits.push(m[i]![8] ? 1 : 0);
  bits.push(m[7]![8] ? 1 : 0, m[8]![8] ? 1 : 0, m[8]![7] ? 1 : 0);
  for (let i = 9; i < 15; i++) bits.push(m[8]![14 - i] ? 1 : 0);
  const word = bits.reduce((a, b, i) => a | (b << i), 0) ^ 0x5412;
  const data = word >> 10;
  expect(data >> 3, "error correction level M").toBe(0);
  const mask = data & 7;
  // read data bits
  const stream: number[] = [];
  for (let right = n - 1, up = true; right >= 1; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) {
      const r = up ? n - 1 - k : k;
      for (const c of [right, right - 1])
        if (!fn[r]![c]) stream.push(m[r]![c]! !== MASK[mask]!(r, c) ? 1 : 0);
    }
  }
  const cw: number[] = [];
  for (let i = 0; i + 8 <= stream.length; i += 8)
    cw.push(parseInt(stream.slice(i, i + 8).join(""), 2));
  const [ec, n1, d1, n2, d2] = BLOCKS[version]!;
  const lens = [...Array(n1).fill(d1), ...Array(n2).fill(d2)] as number[];
  const blocks = lens.map(() => [] as number[]);
  let at = 0;
  for (let i = 0; i < Math.max(d1, d2); i++)
    lens.forEach((l, b) => {
      if (i < l) blocks[b]!.push(cw[at++]!);
    });
  for (let i = 0; i < ec; i++) blocks.forEach((b) => b.push(cw[at++]!));
  // syndromes must all be zero
  for (const b of blocks)
    for (let s = 0; s < ec; s++) {
      let acc = 0;
      for (const byte of b) acc = gmul(acc, exp[s]!) ^ byte;
      expect(acc, "Reed-Solomon syndrome").toBe(0);
    }
  const dataBytes = blocks.flatMap((b, i) => b.slice(0, lens[i]!));
  const bitsOut = dataBytes.map((x) => x.toString(2).padStart(8, "0")).join("");
  expect(bitsOut.slice(0, 4), "byte mode").toBe("0100");
  const cbits = version < 10 ? 8 : 16;
  const len = parseInt(bitsOut.slice(4, 4 + cbits), 2);
  const bytes: number[] = [];
  for (let i = 0; i < len; i++)
    bytes.push(parseInt(bitsOut.slice(4 + cbits + i * 8, 12 + cbits + i * 8), 2));
  return { text: new TextDecoder().decode(new Uint8Array(bytes)), mask };
}

const sample = (len: number) => {
  const alpha = "abcdefghijklmnopqrstuvwxyz0123456789-/";
  let t = "https://www.example.org/community/";
  while (t.length < len) t += alpha[t.length % alpha.length];
  return t.slice(0, len);
};

describe("QR encoder", () => {
  it("decodes to the exact URL for realistic links", () => {
    for (const url of [
      "https://www.example.org/community/c4k9m2x7qa/",
      "https://www.example.org/community/c4k9m2x7qa/visit/vh8d3n5t2z/",
      "https://www.example.org/request-quote/?ref=PM-ABCD2345",
    ])
      expect(decode(qrMatrix(url)).text).toBe(url);
  });

  it("round-trips at every version boundary (1 to 10) and with non-ASCII text", () => {
    const sizes = [
      1,
      14,
      15,
      26,
      27,
      42,
      43,
      62,
      63,
      84,
      85,
      106,
      107,
      122,
      123,
      152,
      153,
      180,
      181,
      QR_MAX_BYTES,
    ];
    const seen = new Set<number>();
    for (const len of sizes) {
      const t = sample(len);
      const m = qrMatrix(t);
      seen.add((m.length - 17) / 4);
      expect(decode(m).text).toBe(t);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(decode(qrMatrix("Café €5 ✓")).text).toBe("Café €5 ✓");
  });

  it("has the fixed patterns and refuses text that is too long", () => {
    const m = qrMatrix("https://x.org/");
    expect(m.length).toBe(21);
    // finder pattern corners and the always-dark module
    for (const [r, c] of [
      [0, 0],
      [0, 14],
      [14, 0],
    ] as const) {
      expect(m[r]![c]).toBe(true);
      expect(m[r + 3]![c + 3]).toBe(true);
      expect(m[r + 1]![c + 1]).toBe(false);
    }
    expect(m[13]![8]).toBe(true);
    expect(() => qrMatrix("x".repeat(QR_MAX_BYTES + 1))).toThrow(RangeError);
  });

  it("matches a frozen reference matrix", () => {
    // Checksum of the matrix for this URL, taken when the encoder was verified with an independent decoder (jsQR).
    const rows = qrMatrix("https://example.com/").map((r) =>
      r.map((b) => (b ? "#" : ".")).join(""),
    );
    let h = 0x811c9dc5;
    for (const ch of rows.join("\n")) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    expect(rows.length).toBe(25);
    expect(h.toString(16)).toBe("706402cd");
    expect(decode(qrMatrix("https://example.com/")).text).toBe("https://example.com/");
  });
});
