import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1Database, D1PreparedStatement } from "../src/types";

type Stmt = D1PreparedStatement & { _sql: string; _args: () => unknown[] };

/**
 * Real SQLite behind the D1 interface so migrations and queries are exercised for real.
 *
 * Semantics mirrored from Cloudflare D1 (documented, not verified live):
 *  - every statement is atomic, and a database processes one query at a time (single writer);
 *  - `batch()` runs its statements in order inside ONE transaction: if any statement throws, everything the
 *    batch did is rolled back. Here `batch` is fully synchronous (no await between BEGIN and COMMIT), so two
 *    concurrent batches can never interleave, exactly like D1's serialization.
 */
export function makeDb(upTo = "9999"): D1Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  const dir = join(process.cwd(), "worker/migrations");
  for (const m of readdirSync(dir)
    .filter((f) => f.endsWith(".sql") && f.slice(0, 4) <= upTo)
    .sort())
    raw.exec(readFileSync(join(dir, m), "utf8"));
  const prepare = (sql: string): D1PreparedStatement => {
    let args: unknown[] = [];
    const st: Stmt = {
      _sql: sql,
      _args: () => args,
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
      raw.exec("BEGIN");
      try {
        for (const s of stmts as Stmt[]) {
          const r = raw.prepare(s._sql).run(...(s._args() as never[]));
          out.push({ success: true, meta: { changes: Number(r.changes) } });
        }
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
      return out;
    },
  } as D1Database & { raw: DatabaseSync };
}
