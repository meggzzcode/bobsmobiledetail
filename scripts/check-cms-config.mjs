/**
 * Validates .pages.yml (Pages CMS) against the real content files. Used by the unit test and the setup script.
 * Errors: invalid YAML, missing/duplicate content files, a configured field that does not exist in the file
 * (the CMS would add a stray key), duplicate field names, two entries editing the same file.
 * Warnings (returned, not fatal): content keys no CMS field edits.
 */
import yaml from "js-yaml";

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
  const walk = (fields, data, where) => {
    if (!Array.isArray(fields)) return void errors.push(`${where}: \`fields\` must be a list`);
    const seen = new Set();
    for (const f of fields) {
      if (!f || typeof f !== "object" || !f.name || !f.type) {
        errors.push(`${where}: a field is missing name or type`);
        continue;
      }
      if (seen.has(f.name)) errors.push(`${where}: duplicate field "${f.name}"`);
      seen.add(f.name);
      if (!data || typeof data !== "object" || !(f.name in data)) {
        errors.push(`${where}.${f.name} does not exist in the content file`);
        continue;
      }
      if (f.type === "object") {
        const v = data[f.name];
        const sample = f.list ? (Array.isArray(v) ? v[0] : undefined) : v;
        if (sample) walk(f.fields, sample, `${where}.${f.name}`);
        else if (!Array.isArray(f.fields))
          errors.push(`${where}.${f.name}: object without \`fields\``);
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
    walk(e.fields, data, e.name);
  }
  return { errors, warnings, config: cfg };
}
