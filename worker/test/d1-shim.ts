import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database, D1PreparedStatement } from "../src/types";

/** Real SQLite behind the D1 interface so migrations and queries are exercised for real. */
export function makeDb(): D1Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  for (const m of ["0001_init.sql", "0002_staging_sessions.sql"])
    raw.exec(readFileSync(join(process.cwd(), "worker/migrations", m), "utf8"));
  const prepare = (sql: string): D1PreparedStatement => {
    let args: unknown[] = [];
    const st: D1PreparedStatement = {
      bind(...v) {
        args = v;
        return st;
      },
      async first<T>() {
        return (raw.prepare(sql).get(...(args as never[])) as T | undefined) ?? null;
      },
      async all<T>() {
        return { success: true, results: raw.prepare(sql).all(...(args as never[])) as T[] };
      },
      async run() {
        const r = raw.prepare(sql).run(...(args as never[]));
        return { success: true, meta: { changes: Number(r.changes) } };
      },
    };
    return st;
  };
  return {
    raw,
    prepare,
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  } as D1Database & { raw: DatabaseSync };
}
