export interface Gate {
  generatedAt: string;
  publishable: string[];
  pending: string[];
  rejected: { path: string; reason: string }[];
}
export const DEFAULT_LIMITS: string;
export const GATE_FILE: string;
export const PUBLISHED_RASTER: Set<string>;
export const CONVERTED_EXT: Set<string>;
export const STATIC_EXT: Set<string>;
export const DERIVED_RE: RegExp;
export interface MediaLimits {
  photo: { sourceMaxBytes: number; outputMaxBytes: { jpeg: number; webp: number; png: number } };
  video: { sourceMaxBytes: number; maxSeconds: number; outputMaxBytes: number };
  staticMaxBytes: number;
}
export function loadLimits(path?: string): MediaLimits;
export function sha256(file: string): string;
export interface Manifests {
  state: Record<string, string>;
  variants: Record<string, { v?: number[] }>;
  videos: Record<string, { poster?: string }>;
  report: { path: string; reason?: string; sha?: string }[];
}
export function readManifests(root: string): Manifests;
export function listedDerivatives(manifests: Manifests, publishable: string[]): Set<string>;
export function computeGate(opts?: { root?: string; limitsPath?: string }): Gate;
export function writeGate(gate: Gate, root?: string): void;
export function readGate(root?: string): Gate | null;
export function filterOutput(opts: {
  outDir: string;
  gate: Pick<Gate, "publishable">;
  root?: string;
  limitsPath?: string;
}): { removed: { path: string; reason: string }[]; kept: number };
export function removeReviewPhotos(outDir: string): void;
