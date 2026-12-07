/** Content integrity checks shared by finalize-static. Returns { errors, warnings }. */
import { readFileSync } from "node:fs";
import { normalizePhone } from "./phone.mjs";
import { findIdProblems } from "./lib/ids.mjs";
const read = (f) => JSON.parse(readFileSync(`src/content/${f}`, "utf8"));
const slug = (n) =>
  n
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export function checkContent() {
  const errors = [];
  const warnings = [];
  const biz = read("business.json");
  const photos = read("photos.json");
  if (!normalizePhone(biz.phone))
    errors.push("business.json phone is not a valid 10-digit US number");
  for (const k of Object.keys(photos))
    if (k in biz)
      errors.push(`"${k}" is in both business.json and photos.json (they must not overlap)`);
  const services = read("services.json").services;
  const ids = services.map((s) => s.id?.trim()).filter(Boolean);
  const sp = findIdProblems(services, "service");
  errors.push(...sp.errors);
  for (const m of sp.missing)
    warnings.push(
      `${m} (the "Ensure permanent ids" action writes it after the save; until then it cannot be priced or requested)`,
    );
  let extraList = [];
  try {
    extraList = read("extras.json").extras ?? [];
  } catch {
    extraList = [];
  }
  const ep = findIdProblems(extraList, "extra");
  errors.push(...ep.errors);
  for (const m of ep.missing) warnings.push(`${m} (written by the "Ensure permanent ids" action)`);
  const known = new Set([...ids, ...services.map((s) => slug(s.name ?? ""))]);
  for (const g of read("gallery.json").items)
    if (g.service && !known.has(g.service) && !known.has(slug(g.service)))
      warnings.push(`gallery photo ${g.image} refers to unknown service "${g.service}" (ignored)`);
  for (const c of read("comparisons.json").items)
    if (c.service && !known.has(c.service) && !known.has(slug(c.service)))
      warnings.push(`comparison "${c.title}" refers to unknown service "${c.service}" (ignored)`);
  return {
    errors,
    warnings,
    approved: read("media.json").approvedUploads,
    pricesConfirmed: read("services.json").pricesConfirmed === true,
  };
}
