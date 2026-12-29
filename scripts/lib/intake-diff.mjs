/** What changed since the owner last reviewed. Shared by the Worker's review page and the export script. */

/**
 * @param {{ fields: any[], history: any[], photos: any[], reviewedSeq: number }} input
 * history rows are in seq order.
 */
export function diffIntake({ fields, history, photos, reviewedSeq }) {
  const before = new Map();
  const added = new Set();
  const removed = new Set();
  for (const h of history) {
    if (h.seq <= reviewedSeq) continue;
    if (h.kind === "set" && !before.has(h.field)) before.set(h.field, h.old);
    if (h.kind === "photo_added") added.add(h.field);
    if (h.kind === "photo_removed") removed.add(h.field);
  }
  return {
    fields: fields.map((f) => {
      const old = before.get(f.field);
      const status =
        old === undefined || old === f.value
          ? "same"
          : f.value === ""
            ? "removed"
            : old === ""
              ? "new"
              : "changed";
      return { field: f.field, label: f.label, value: f.value, old: old ?? f.value, status };
    }),
    photos: photos.map((p) => ({
      id: p.id,
      round: p.round,
      status: removed.has(p.id) ? "removed" : added.has(p.id) ? "new" : "same",
      gone: p.removed_at != null,
    })),
  };
}
