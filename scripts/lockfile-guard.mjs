// Fails when a lockfile other than the root package-lock.json is tracked (constitution: npm only).
import { execFileSync } from "node:child_process";

const LOCKFILE =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/;
const tracked = execFileSync("git", ["ls-files", "-z"], {
  encoding: "utf8",
}).split("\0");
const others = tracked.filter(
  (file) => LOCKFILE.test(file) && file !== "package-lock.json",
);

if (others.length) {
  console.error(
    `Only package-lock.json may be tracked (npm is the package manager). Remove: ${others.join(", ")}`,
  );
  process.exit(1);
}
console.log(
  "Lockfile check passed: package-lock.json is the only tracked lockfile.",
);
