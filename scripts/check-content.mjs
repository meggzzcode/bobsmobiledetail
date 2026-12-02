/** Content integrity checks shared by finalize-static. Returns { errors, warnings }. */
import { readFileSync } from "node:fs";
import { normalizePhone } from "./phone.mjs";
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
  if (new Set(ids).size !== ids.length) errors.push("duplicate service ids in services.json");
  for (const s of services)
    if (!s.id?.trim() && s.name?.trim())
      warnings.push(
        `service "${s.name}" has no id yet (one is derived at build; run scripts/ensure-service-ids.mjs to make it permanent)`,
      );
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
