import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// `npm run db:backup`: a dump of the database, outside the repository, keeping the last few. The sign-in
// start script runs it before the migrations. Restore: see the README, "Back up and restore".

const KEEP = 5;
const dir = join(
  process.env.LOCALAPPDATA ?? join(homedir(), ".local", "share"),
  "GithubSanctum",
  "backups",
);
mkdirSync(dir, { recursive: true });

const name = `sanctum-${new Date().toISOString().replace(/[:.]/g, "-")}.sql`;
const part = join(dir, `${name}.part`);
const out = openSync(part, "w");
const dump = spawnSync(
  "podman",
  [
    ...["compose", "exec", "-T", "db"],
    ...["pg_dump", "-U", "sanctum", "-d", "sanctum", "--clean", "--if-exists"],
  ],
  { stdio: ["ignore", out, "inherit"] },
);
closeSync(out);

if (dump.status !== 0 || statSync(part).size === 0) {
  rmSync(part, { force: true });
  console.error("The database could not be backed up.");
  process.exit(1);
}
renameSync(part, join(dir, name));
for (const old of readdirSync(dir)
  .filter((f) => /^sanctum-.*\.sql$/.test(f))
  .sort()
  .slice(0, -KEEP))
  rmSync(join(dir, old), { force: true });
console.log(`Backed up to ${join(dir, name)}`);
