/**
 * Stable service ids. Shared by the site (src/content/index.ts) and the Worker pricing canon so that both
 * resolve a service saved without an id to the SAME id.
 */

/** URL-safe link name from a service name ("Interior Deep Clean" → "interior-deep-clean"). */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Resolves ids WITHOUT inventing any. Ids are permanent values stored in the content files (written once by
 * scripts/ensure-service-ids.mjs after the owner adds an item); they are never derived from a name or a list
 * position. An item whose id is missing, blank, or already used by an earlier item gets `id: ""` ("pending"):
 * it can still be listed, but it has no price, cannot be requested, and cannot be linked until a real id exists.
 * The first holder of a duplicated id keeps it.
 */
export function withServiceIds<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.map((s) => {
    const id = typeof s.id === "string" ? s.id.trim() : "";
    if (!id || seen.has(id)) return { ...s, id: "" };
    seen.add(id);
    return { ...s, id };
  });
}

/**
 * Names of items that are saved but have no usable permanent id yet (missing, blank or duplicated), i.e. the ones
 * the publishing helper has not finished. A build made from such content knows this for certain; it cannot know
 * whether a later build already fixed it, so callers describe it as "being finished", never as "published".
 */
export function pendingNames(list: { id?: unknown; name?: unknown }[]): string[] {
  const resolved = withServiceIds(list.map((s) => ({ id: typeof s.id === "string" ? s.id : "" })));
  return list
    .filter((s, i) => !resolved[i]!.id && typeof s.name === "string" && s.name.trim())
    .map((s) => String(s.name).trim());
}
