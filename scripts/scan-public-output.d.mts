export const DEFAULT_DIR: string;
export const DEFAULT_PACK: string;
export interface PackMarker {
  label: string;
  test: (text: string) => boolean;
}
export function packMarkers(pack: unknown): PackMarker[];
export function scanPublicOutput(opts?: {
  dir?: string;
  packPath?: string;
}): { file: string; rule: string }[];
