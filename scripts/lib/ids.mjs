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
