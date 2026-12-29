import { isAbsolute, relative, resolve } from "node:path";

/** Absolute form of a path that must not be inside the repository (private links and owner data). */
export function outsideRepo(path) {
  const root = resolve(import.meta.dirname, "../..");
  const full = resolve(path);
  const rel = relative(root, full);
  if (!rel.startsWith("..") && !isAbsolute(rel))
    throw new Error("Choose a path outside the repository.");
  return full;
}
