/**
 * Small self-contained QR Code encoder: byte mode, error correction level M, versions 1-10
 * (up to 213 bytes, plenty for a link). No dependencies; pure and synchronous.
 * `qrMatrix(text)` returns rows of booleans (true = dark module), without the quiet zone.
 */

// Per version (index 0 = version 1), EC level M: [ecCodewordsPerBlock, group1Blocks, group1Data, group2Blocks, group2Data]
const M_BLOCKS: [number, number, number, number, number][] = [
  [10, 1, 16, 0, 0],
  [16, 1, 28, 0, 0],
  [26, 1, 44, 0, 0],
  [18, 2, 32, 0, 0],
  [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0],
  [18, 4, 31, 0, 0],
  [22, 2, 38, 2, 39],
  [22, 3, 36, 2, 37],
  [26, 4, 43, 1, 44],
];
const ALIGN: number[][] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

export const QR_MAX_BYTES = 213;

// ---- Reed-Solomon over GF(256), primitive polynomial 0x11D ----
const EXP = new Array<number>(512);
const LOG = new Array<number>(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255] as number;
const mul = (a: number, b: number) =>
  a && b ? (EXP[(LOG[a] as number) + (LOG[b] as number)] as number) : 0;

function rsEncode(data: number[], ecLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((c, j) => {
      next[j] = (next[j] as number) ^ mul(c, EXP[i] as number);
      next[j + 1] = (next[j + 1] as number) ^ c;
    });
    gen = next;
  }
  // `gen` is ascending (constant term first); long division by the generator.
  const rem = new Array<number>(ecLen).fill(0);
  for (const d of data) {
    const f = d ^ (rem.shift() as number);
    rem.push(0);
    if (f)
      for (let i = 0; i < ecLen; i++)
        rem[i] = (rem[i] as number) ^ mul(gen[ecLen - 1 - i] as number, f);
  }
  return rem;
}

const bch = (value: number, poly: number, bits: number): number => {
  const hi = (n: number) => 31 - Math.clz32(n);
  let v = value << bits;
  while (v && hi(v) >= hi(poly)) v ^= poly << (hi(v) - hi(poly));
  return v;
};

function dataCodewords(bytes: number[], version: number): number[] {
  const b = M_BLOCKS[version - 1] as [number, number, number, number, number];
  const total = b[1] * b[2] + b[3] * b[4];
  const bits: number[] = [];
  const push = (v: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((x) => push(x, 8));
  push(0, Math.min(4, total * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; out.length < total; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Splits into blocks, adds error correction and interleaves, as the standard requires. */
function codewords(data: number[], version: number): number[] {
  const [ecLen, n1, d1, n2, d2] = M_BLOCKS[version - 1] as [number, number, number, number, number];
  const blocks: number[][] = [];
  let at = 0;
  for (let i = 0; i < n1 + n2; i++) {
    const len = i < n1 ? d1 : d2;
    blocks.push(data.slice(at, at + len));
    at += len;
  }
  const ecs = blocks.map((b) => rsEncode(b, ecLen));
  const out: number[] = [];
  for (let i = 0; i < Math.max(d1, d2); i++)
    for (const b of blocks) if (i < b.length) out.push(b[i] as number);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) out.push(e[i] as number);
  return out;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m: boolean[][]): number {
  const n = m.length;
  let p = 0;
  const runs = (line: boolean[]) => {
    let s = 0;
    let run = 1;
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) s += run - 2;
        run = 1;
      }
    }
    return s;
  };
  const pat = [true, false, true, true, true, false, true];
  const finder = (line: boolean[]) => {
    let s = 0;
    for (let i = 0; i + 7 <= line.length; i++) {
      if (!pat.every((v, k) => line[i + k] === v)) continue;
      const light = (a: number, b: number) => {
        for (let k = a; k < b; k++) if (k >= 0 && k < line.length && line[k]) return false;
        return true;
      };
      if ((i >= 4 && light(i - 4, i)) || (i + 11 <= line.length && light(i + 7, i + 11))) s += 40;
    }
    return s;
  };
  for (let r = 0; r < n; r++) {
    const col = m.map((row) => row[r] as boolean);
    p += runs(m[r] as boolean[]) + runs(col) + finder(m[r] as boolean[]) + finder(col);
  }
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const v = (m[r] as boolean[])[c];
      if (
        v === (m[r] as boolean[])[c + 1] &&
        v === (m[r + 1] as boolean[])[c] &&
        v === (m[r + 1] as boolean[])[c + 1]
      )
        p += 3;
    }
  const dark = m.flat().filter(Boolean).length;
  return p + 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
}

/** Builds the module matrix (true = dark). Throws if the text is longer than 213 UTF-8 bytes. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 1;
  const cap = (v: number) => {
    const b = M_BLOCKS[v - 1] as [number, number, number, number, number];
    return b[1] * b[2] + b[3] * b[4] - (v < 10 ? 2 : 3);
  };
  while (version <= 10 && bytes.length > cap(version)) version++;
  if (version > 10) throw new RangeError("Text is too long for this QR code.");
  const n = 17 + 4 * version;
  const mod: (boolean | null)[][] = Array.from({ length: n }, () =>
    new Array<boolean | null>(n).fill(null),
  );
  const fn: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (r: number, c: number, v: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    (mod[r] as (boolean | null)[])[c] = v;
    (fn[r] as boolean[])[c] = true;
  };
  const finderAt = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const edge = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        set(r0 + r, c0 + c, r >= 0 && r <= 6 && c >= 0 && c <= 6 && (edge || core));
      }
  };
  finderAt(0, 0);
  finderAt(0, n - 7);
  finderAt(n - 7, 0);
  const centers = ALIGN[version - 1] as number[];
  for (const r of centers)
    for (const c of centers) {
      if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++)
          set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  type Put = (r: number, c: number, v: boolean) => void;
  const drawFormat = (mask: number, put: Put) => {
    const f = (mask << 10) | bch(mask, 0x537, 10); // level M = 00
    const bit = (i: number) => !!(((f ^ 0x5412) >> i) & 1);
    for (let i = 0; i <= 5; i++) put(i, 8, bit(i));
    put(7, 8, bit(6));
    put(8, 8, bit(7));
    put(8, 7, bit(8));
    for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) put(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) put(n - 15 + i, 8, bit(i));
    put(n - 8, 8, true);
  };
  drawFormat(0, set); // reserves the format cells as function modules
  if (version >= 7) {
    const v = (version << 12) | bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const b = !!((v >> i) & 1);
      set(Math.floor(i / 3), n - 11 + (i % 3), b);
      set(n - 11 + (i % 3), Math.floor(i / 3), b);
    }
  }
  // Data bits in the zigzag order, skipping the vertical timing column.
  const bits: number[] = [];
  codewords(dataCodewords(bytes, version), version).forEach((cw) => {
    for (let i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
  });
  const cells: [number, number][] = [];
  for (let right = n - 1, up = true; right >= 1; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) {
      const r = up ? n - 1 - k : k;
      for (const c of [right, right - 1]) if (!(fn[r] as boolean[])[c]) cells.push([r, c]);
    }
  }
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = mod.map((row) => row.slice());
    cells.forEach(([r, c], i) => {
      (m[r] as (boolean | null)[])[c] =
        !!bits[i] !== (MASKS[mask] as (r: number, c: number) => boolean)(r, c);
    });
    drawFormat(mask, (r, c, v) => void ((m[r] as (boolean | null)[])[c] = v));
    const done = m.map((row) => row.map(Boolean));
    const score = penalty(done);
    if (score < bestScore) {
      bestScore = score;
      best = done;
    }
  }
  return best as boolean[][];
}
