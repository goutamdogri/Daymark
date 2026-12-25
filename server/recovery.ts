import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { restore } from "./backup.ts";
import { db, verifyDatabase } from "./db.ts";

if (process.env.NODE_ENV !== "test")
  throw Error("Requires isolated test cluster");
const dir = await mkdtemp(join(tmpdir(), "daymark-recovery-"));
process.env.DAYMARK_BACKUP_KEY = randomBytes(32).toString("hex");
try {
  await verifyDatabase();
  await db.query(`
 INSERT INTO accounts(email,password_hash,verified,preferences,goal_versions,result_templates)
 VALUES('study@example.org','test-hash',true,'{"theme":"Dark"}','[{"target":5}]',ARRAY['problems']);
 INSERT INTO entries(owner,title,notes,start_at,end_at,active,outcomes,measurements)
 SELECT id,'Test study','notes','2024-02-29 10:00Z','2024-02-29 12:00Z',
 '{["2024-02-29 10:00Z","2024-02-29 11:00Z"),["2024-02-29 11:45Z","2024-02-29 12:00Z")}',
 '[{"unit":"problems","value":3}]','[{"value":4}]' FROM accounts;
 INSERT INTO sessions(owner,access_hash,access_until,idle_until) SELECT id,'test',now(),now() FROM accounts;
 INSERT INTO refresh_tokens(digest,session_id) SELECT 'test',id FROM sessions;
 INSERT INTO email_codes(owner,digest,purpose,expires) SELECT id,'test','verify',now() FROM accounts;
 `);
  const data = async () =>
    (
      await db.query(
        "SELECT row_to_json(a)::text, row_to_json(e)::text AS activity FROM accounts a JOIN entries e ON e.owner=a.id",
      )
    ).rows;
  const before = await data();
  assert.equal(before.length, 1);
  const file = execFileSync(
    process.execPath,
    ["--import", "tsx", "server/backup.ts", "backup", dir],
    { encoding: "utf8" },
  ).trim();
  assert(file.startsWith(dir));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const bytes = await readFile(file);
  assert(!bytes.includes("study@example.org"));
  await assert.rejects(restore(file), /empty migrated/);
  await db.query("DELETE FROM accounts WHERE email='study@example.org'");
  bytes[bytes.length - 1] ^= 1;
  await writeFile(join(dir, "damaged"), bytes);
  await assert.rejects(restore(join(dir, "damaged")));
  execFileSync(
    process.execPath,
    ["--import", "tsx", "server/backup.ts", "restore", file],
    { env: { ...process.env, DAYMARK_RESTORE_EMPTY: "yes" } },
  );
  assert.deepEqual(await data(), before);
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM sessions UNION ALL SELECT 1 FROM refresh_tokens UNION ALL SELECT 1 FROM email_codes",
      )
    ).rowCount,
    0,
  );
  console.log(
    "Verified encrypted restore, data equality, empty-target guard, tamper rejection and session exclusion.",
  );
} finally {
  await db.end();
  await rm(dir, { recursive: true, force: true });
}
