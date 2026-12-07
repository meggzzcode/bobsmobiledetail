/**
 * Permanent ids for services and extras. Pure helpers shared by scripts/ensure-service-ids.mjs (which WRITES ids),
 * scripts/check-content.mjs (which VALIDATES them) and the tests. An id is never derived from a name or a list
 * position: new ids are opaque random tokens ("svc-3fa91c0b72de"), so renaming, reordering, hiding or two
 * services with the same name can never collide or change one.
 */
import { randomBytes } from "node:crypto";

export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/;

export const newId = (prefix, used, rand = () => randomBytes(6).toString("hex")) => {
  for (let i = 0; i < 1000; i++) {
    const id = `${prefix}-${rand()}`;
    if (!used.has(id)) return id;
  }
  throw new Error("Could not create a unique id");
};

/**
 * Gives every item without a usable id a new one. The FIRST holder of an id keeps it (also when it is duplicated:
 * the later copies are the ones that get a new id). A malformed id (not matching ID_PATTERN) can never have been
 * published, because the build rejects it, so it is replaced too: otherwise one bad value would fail every build and
 * only a person could fix it. Valid, unique ids are never rewritten.
 * @returns {{ assigned: number, repaired: number }}
 */
export function assignMissingIds(list, prefix, rand) {
  const clean = (it) => (typeof it.id === "string" ? it.id.trim() : "");
  const usable = (id) => id !== "" && ID_PATTERN.test(id);
  const used = new Set();
  for (const it of list) if (usable(clean(it))) used.add(clean(it));
  const seen = new Set();
  let assigned = 0;
  let repaired = 0;
  for (const it of list) {
    const id = clean(it);
    if (usable(id) && !seen.has(id)) {
      seen.add(id);
      if (it.id !== id) it.id = id;
      continue;
    }
    const fresh = newId(prefix, used, rand);
    used.add(fresh);
    seen.add(fresh);
    it.id = fresh;
    if (id) repaired++;
    else assigned++;
  }
  return { assigned, repaired };
}

/** Problems a build should know about. `errors` fail the build; `missing` only warns (the publish helper is about to add them). */
export function findIdProblems(list, label) {
  const errors = [];
  const missing = [];
  const seen = new Map();
  for (const [i, it] of list.entries()) {
    const id = typeof it.id === "string" ? it.id.trim() : "";
    const who = `${label} #${i + 1}${it.name ? ` "${it.name}"` : ""}`;
    if (!id) {
      if (String(it.name ?? "").trim()) missing.push(`${who} has no permanent id yet`);
      continue;
    }
    if (!ID_PATTERN.test(id))
      errors.push(`${who}: id "${id}" is not lowercase letters, digits and dashes`);
    if (seen.has(id)) errors.push(`${who}: id "${id}" is already used by ${seen.get(id)}`);
    else seen.set(id, who);
  }
  return { errors, missing };
}

/* ------------------------------------------------------------------------------------------ continuity */

/** Comparable form of a name: what a person would call "the same name" (case, spacing, punctuation ignored). */
export const nameKey = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Identity continuity after a STALE save. Pages CMS saves the whole file from the copy the editor opened, so an
 * editor tab opened before the id bot ran can save an item back WITHOUT the id the bot had assigned. Before new ids
 * are made, an id-less item gets its previous id back when the previous version (the commit before the save) had
 * exactly one item with the same name carrying an id that is now absent, and exactly one id-less item has that name.
 * Anything ambiguous is left alone (it then gets a new id, as before). Never changes an id that is present.
 * @returns {number} how many ids were restored
 */
export function restoreLostIds(list, prevList) {
  const present = new Set(
    list.map((x) => (typeof x.id === "string" ? x.id.trim() : "")).filter(Boolean),
  );
  let restored = 0;
  const idless = list.filter((x) => !(typeof x.id === "string" && x.id.trim()) && nameKey(x.name));
  for (const it of idless) {
    const key = nameKey(it.name);
    if (idless.filter((x) => nameKey(x.name) === key).length !== 1) continue;
    const before = prevList.filter((p) => nameKey(p.name) === key);
    if (before.length !== 1) continue;
    const id = typeof before[0].id === "string" ? before[0].id.trim() : "";
    if (!id || !ID_PATTERN.test(id) || present.has(id)) continue;
    it.id = id;
    present.add(id);
    restored++;
  }
  return restored;
}

/**
 * Renaming a service keeps its id, but extras and suggested upgrades refer to services by the NAME the owner sees.
 * When a service (same id) has a new name, references to the old name are rewritten to the new one, so nothing the
 * owner relies on is silently dropped. Only when both names are unambiguous (no other service shares the old name
 * before, or the new name after); otherwise the reference is left as typed and the build reports it.
 * @returns {number} how many references were rewritten
 */
export function cascadeRenames(prevServices, services, extras, photos = []) {
  const unique = (list, key) => list.filter((s) => nameKey(s.name) === key).length === 1;
  const map = new Map(); // old key -> new display name
  for (const s of services) {
    const old = prevServices.find((p) => p.id && p.id === s.id);
    if (!old) continue;
    const a = nameKey(old.name);
    const b = nameKey(s.name);
    if (!a || !b || a === b) continue;
    if (unique(prevServices, a) && unique(services, b)) map.set(a, String(s.name).trim());
  }
  // a swap or chain of renames (A->B while B->A) cannot be told apart from hand edits: leave all references as typed
  for (const to of map.values()) if (map.has(nameKey(to))) return 0;
  if (!map.size) return 0;
  let n = 0;
  const fix = (r) => {
    const to = map.get(nameKey(r));
    if (to === undefined || to === r) return r;
    n++;
    return to;
  };
  for (const e of extras) {
    for (const k of ["appliesTo", "includedIn"])
      if (Array.isArray(e[k])) e[k] = e[k].map((r) => (typeof r === "string" ? fix(r) : r));
  }
  for (const s of services)
    if (typeof s.upgradeTo === "string" && s.upgradeTo) s.upgradeTo = fix(s.upgradeTo);
  // gallery and before/after items link to a service by name too
  for (const p of photos)
    if (typeof p.service === "string" && p.service) p.service = fix(p.service);
  return n;
}
