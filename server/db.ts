import { readFileSync } from "node:fs";
import pg from "pg";
function remoteConfig(connectionString: string) {
  if (!new URL(connectionString).hostname.endsWith(".pooler.supabase.com"))
    return { connectionString };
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
function databaseConfig() {
  if (process.env.NODE_ENV === "test") {
    if (
      !process.env.PG_CLUSTER_CONF_ROOT ||
      process.env.PGHOST !== "localhost" ||
      !process.env.PGPORT
    )
      throw Error(
        "Run tests through pg_virtualenv with npm test or npm run test:browser",
      );
    return { options: "-c role=daymark_api -c search_path=daymark,pg_catalog" };
  }
  if (!process.env.DATABASE_URL)
    throw Error("Configure DATABASE_URL in .env.database");
  return remoteConfig(process.env.DATABASE_URL);
}
export const db = new pg.Pool(databaseConfig());
export async function verifyDatabase() {
  const {
    rows: [row],
  } = await db.query(
    "SELECT current_schema AS schema, current_user AS role, EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='daymark' AND table_name='accounts' AND column_name='preference_version') AS ready",
  );
  if (row.schema !== "daymark" || row.role !== "daymark_api" || !row.ready)
    throw Error("Supabase schema or role mismatch");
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
