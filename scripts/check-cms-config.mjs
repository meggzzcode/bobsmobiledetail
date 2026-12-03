/**
 * Validates .pages.yml (Pages CMS) against the real content files. Used by the unit test and the setup script.
 * Errors: invalid YAML, missing/duplicate content files, a configured field that does not exist in the file
 * (the CMS would add a stray key), duplicate field names, two entries editing the same file.
 * Pages CMS omits empty optional values when it saves, so a configured field may be ABSENT from a content
 * file provided it is not `required` and is a known key in scripts/content-shapes.mjs (which also lists its
 * safe default). A name that is in neither the file nor the shape (a typo) is still an error.
 * Warnings (returned, not fatal): content keys no CMS field edits.
 */
import yaml from "js-yaml";
import { SHAPES, listItemShape } from "./content-shapes.mjs";

export function validateCmsConfig(text, readJson) {
  const errors = [];
  const warnings = [];
  let cfg;
  try {
    cfg = yaml.load(text);
  } catch (e) {
    return {
      errors: [`.pages.yml is not valid YAML: ${String(e.message).split("\n")[0]}`],
      warnings,
    };
  }
  if (!cfg || !Array.isArray(cfg.content))
    return { errors: [".pages.yml has no `content` list"], warnings };
  const names = new Set();
  const paths = new Map();
  const walk = (fields, data, where, shape) => {
    if (!Array.isArray(fields)) return void errors.push(`${where}: \`fields\` must be a list`);
    const seen = new Set();
    for (const f of fields) {
      if (!f || typeof f !== "object" || !f.name || !f.type) {
        errors.push(`${where}: a field is missing name or type`);
        continue;
      }
      if (seen.has(f.name)) errors.push(`${where}: duplicate field "${f.name}"`);
      seen.add(f.name);
      const present = !!data && typeof data === "object" && f.name in data;
      const known = !!shape && typeof shape === "object" && f.name in shape;
      if (!present) {
        if (!known) {
          errors.push(`${where}.${f.name} does not exist in the content file`);
          continue;
        }
        if (f.required)
          errors.push(`${where}.${f.name} is required but missing from the content file`);
      }
      if (f.type === "object") {
        const v = present ? data[f.name] : undefined;
        let sample;
        let childShape = shape?.[f.name];
        if (f.list) {
          sample = Array.isArray(v)
            ? Object.assign({}, ...v.filter((i) => i && typeof i === "object"))
            : undefined;
          childShape = listItemShape(childShape);
        } else sample = v;
        if (!Array.isArray(f.fields)) errors.push(`${where}.${f.name}: object without \`fields\``);
        else walk(f.fields, sample ?? {}, `${where}.${f.name}`, childShape);
      }
    }
    for (const k of Object.keys(data ?? {}))
      if (!seen.has(k)) warnings.push(`${where}: "${k}" is not editable in the CMS`);
    return seen;
  };
  for (const e of cfg.content) {
    if (!e?.name) {
      errors.push("a content entry has no name");
      continue;
    }
    if (names.has(e.name)) errors.push(`duplicate content entry "${e.name}"`);
    names.add(e.name);
    if (e.type !== "file") continue;
    if (!e.path) {
      errors.push(`${e.name}: no path`);
      continue;
    }
    if (paths.has(e.path))
      errors.push(
        `${e.name} and ${paths.get(e.path)} both edit ${e.path} (stale-form overwrite risk)`,
      );
    paths.set(e.path, e.name);
    let data;
    try {
      data = readJson(e.path);
    } catch {
      errors.push(`${e.name}: ${e.path} is missing or not valid JSON`);
      continue;
    }
    walk(e.fields, data, e.name, SHAPES[e.path.replace(/^.*\//, "").replace(/\.json$/, "")]);
  }
  return { errors, warnings, config: cfg };
}
