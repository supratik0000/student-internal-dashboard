// Saves the database and uploaded files to backups\<date and time>, and keeps the newest 30.
// Run with: npm run db:backup (or double-click backup.bat)
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";

const KEEP = 30;
const FOLDER_NAME = /^\d{4}-\d{2}-\d{2}-\d{4}$/;
const WINDOWS_PG_BIN = "C:\\Program Files\\PostgreSQL\\18\\bin";

function pgDumpPath() {
  const dirs = [process.env.PG_BIN, WINDOWS_PG_BIN].filter(Boolean) as string[];
  const found = dirs.map((d) => path.join(d, "pg_dump.exe")).find((p) => existsSync(p));
  return found ?? "pg_dump";
}

// India time, so the folder names match the clock at the centre.
function folderName() {
  const iso = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString();
  return `${iso.slice(0, 10)}-${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing from .env");
  const db = new URL(process.env.DATABASE_URL);
  const root = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
  const uploads = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const target = path.join(root, folderName());
  await mkdir(target, { recursive: true });

  const dumpFile = path.join(target, "database.dump");
  const dump = spawnSync(
    pgDumpPath(),
    ["-h", db.hostname, "-p", db.port || "5432", "-U", decodeURIComponent(db.username), "-d", db.pathname.slice(1), "-F", "c", "-f", dumpFile],
    // The password goes in the environment so it never shows in a process list.
    { env: { ...process.env, PGPASSWORD: decodeURIComponent(db.password) }, stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" },
  );
  if (dump.error) throw new Error(`Could not run pg_dump: ${dump.error.message}`);
  if (dump.status !== 0) throw new Error(`pg_dump failed: ${dump.stderr}`);
  if (!statSync(dumpFile).size) throw new Error("pg_dump wrote an empty file");

  if (existsSync(uploads)) await cp(uploads, path.join(target, "uploads"), { recursive: true });

  const folders = (await readdir(root)).filter((n) => FOLDER_NAME.test(n)).sort().reverse();
  for (const old of folders.slice(KEEP)) await rm(path.join(root, old), { recursive: true, force: true });

  console.log(`Backup saved to ${target}`);
  console.log("Copy the backups folder to a pen drive or Google Drive now and then, in case this PC fails.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
