// Stands in for expo-sqlite in tests with Node's own SQLite, so the app's real SQL runs.
import { DatabaseSync } from "node:sqlite";

export function openMemoryDb() {
  const raw = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false }); // off, as on the phone
  const db = {
    raw,
    // Each call yields first, as the native bridge does, so overlapping writers really interleave.
    runAsync: async (sql, params = []) => {
      await null;
      const r = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    getAllAsync: async (sql, params = []) => (await null, raw.prepare(sql).all(...params)),
    getFirstAsync: async (sql, params = []) => (await null, raw.prepare(sql).get(...params) ?? null),
    execAsync: async (sql) => (await null, raw.exec(sql)),
    withTransactionAsync: async (task) => {
      await db.execAsync("BEGIN");
      try {
        await task();
        await db.execAsync("COMMIT");
      } catch (e) {
        await db.execAsync("ROLLBACK");
        throw e;
      }
    },
  };
  return db;
}
