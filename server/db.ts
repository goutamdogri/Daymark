import { readFileSync } from "node:fs";
import pg from "pg";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const url = process.env.DATABASE_URL;
const supabase = url && new URL(url).hostname.endsWith(".pooler.supabase.com");
function remoteConfig(connectionString: string) {
  if (!supabase) return { connectionString };
  const address = new URL(connectionString);
  address.search = "";
  return {
    connectionString: address.toString(),
    max: 4,
    connectionTimeoutMillis: 15000,
    ssl: {
      rejectUnauthorized: true,
      ca: readFileSync(new URL("./supabase-ca.crt", import.meta.url), "utf8"),
    },
  };
}
export const db = new pg.Pool(
  url ? remoteConfig(url) : { host: resolve(".pgdata"), database: "postgres" },
);
export async function migrate() {
  if (supabase) {
    const {
      rows: [row],
    } = await db.query(
      "SELECT current_schema AS schema, current_user AS role, EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='daymark' AND table_name='email_codes' AND column_name='confirmed') AS codes",
    );
    if (row.schema !== "daymark" || row.role !== "daymark_api" || !row.codes)
      throw Error("Supabase schema or role mismatch");
    return;
  }
  await db.query(await readFile(new URL("./001.sql", import.meta.url), "utf8"));
}
export async function transaction<T>(run: (c: pg.PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const result = await run(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
