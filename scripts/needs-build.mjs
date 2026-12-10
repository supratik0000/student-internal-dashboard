// Used by run.bat. Exits with 1 when the app has to be built again: there is no build yet,
// or a source file changed after the last build. Exits with 0 when the build is current.
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const BUILD_ID = path.join(".next", "BUILD_ID");
const WATCHED = ["src", "public", "next.config.ts", "package.json", "package-lock.json", "tsconfig.json", "postcss.config.mjs"];

function newest(target) {
  const info = statSync(target);
  if (!info.isDirectory()) return info.mtimeMs;
  let latest = info.mtimeMs;
  for (const entry of readdirSync(target)) latest = Math.max(latest, newest(path.join(target, entry)));
  return latest;
}

if (!existsSync(BUILD_ID)) process.exit(1);
const built = statSync(BUILD_ID).mtimeMs;
const changed = WATCHED.some((target) => existsSync(target) && newest(target) > built);
process.exit(changed ? 1 : 0);
