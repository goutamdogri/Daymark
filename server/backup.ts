import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { mkdir, readFile, link, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { db, transaction, verifyDatabase } from "./db.ts";

// Whole-snapshot format for the personal tracker. PostgreSQL serializes the
// rows directly so timestamps, numeric precision and multiranges round-trip.
const header = Buffer.from("DAYMARK1");
const tables = ["accounts", "entries"] as const;
function key() {
  const raw = process.env.DAYMARK_BACKUP_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(raw))
    throw Error("Set DAYMARK_BACKUP_KEY to a 32-byte hex key.");
  return Buffer.from(raw, "hex");
}
export async function backup(directory: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  const snapshot = await transaction(async (c) => {
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const records = [];
    for (const name of tables) {
      const result = await c.query(
        `SELECT row_to_json(t)::text AS record FROM daymark.${name} t ORDER BY id`,
      );
      records.push(result.rows.map((r) => r.record));
    }
    return records;
  });
  const encrypted = Buffer.concat([
    cipher.update(gzipSync(JSON.stringify(snapshot))),
    cipher.final(),
  ]);
  const file = join(
    directory,
    "daymark-" + new Date().toISOString().replaceAll(":", "-") + ".dmbackup",
  );
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temp = file + "." + nonce.toString("hex") + ".partial";
  await writeFile(
    temp,
    Buffer.concat([header, nonce, cipher.getAuthTag(), encrypted]),
    { flag: "wx", mode: 0o600, flush: true },
  );
  try {
    await link(temp, file);
  } finally {
    await unlink(temp);
  }
  return file;
}
export async function restore(file: string) {
  const bytes = await readFile(file);
  if (!bytes.subarray(0, 8).equals(header))
    throw Error("Unknown backup format.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    bytes.subarray(8, 20),
  );
  decipher.setAuthTag(bytes.subarray(20, 36));
  const plain = Buffer.concat([
    decipher.update(bytes.subarray(36)),
    decipher.final(),
  ]);
  const snapshot: string[][] = JSON.parse(gunzipSync(plain).toString());
  if (snapshot.length !== tables.length || !snapshot.every(Array.isArray))
    throw Error("Invalid backup.");
  await transaction(async (c) => {
    await c.query(
      "LOCK TABLE daymark.accounts, daymark.entries, daymark.sessions, daymark.refresh_tokens, daymark.email_codes IN SHARE ROW EXCLUSIVE MODE NOWAIT",
    );
    const result = await c.query(
      "SELECT 1 FROM daymark.accounts UNION ALL SELECT 1 FROM daymark.email_codes LIMIT 1",
    );
    if (result.rowCount)
      throw Error("Restore requires an empty migrated Daymark database.");
    for (const [i, name] of tables.entries()) {
      const rows = snapshot[i];
      for (let start = 0; start < rows.length; start += 250) {
        const batch = rows.slice(start, start + 250);
        const inserted = await c.query(
          `INSERT INTO daymark.${name} SELECT * FROM json_populate_recordset(NULL::daymark.${name},$1::json)`,
          ["[" + batch.join(",") + "]"],
        );
        if (inserted.rowCount !== batch.length)
          throw Error("Incomplete restore.");
      }
    }
  });
}
if (import.meta.main) {
  try {
    await verifyDatabase();
    const [action, path] = process.argv.slice(2);
    if (action === "backup") console.log(await backup(path || "backups"));
    else if (
      action === "restore" &&
      path &&
      process.env.DAYMARK_RESTORE_EMPTY === "yes"
    ) {
      await restore(path);
      console.log("Restored Daymark data. Sign in again.");
    } else
      throw Error(
        "Specify a backup file and set DAYMARK_RESTORE_EMPTY=yes for an empty destination.",
      );
  } catch (e: any) {
    console.error(
      e.code ? "Backup operation failed (" + e.code + ")." : e.message,
    );
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
