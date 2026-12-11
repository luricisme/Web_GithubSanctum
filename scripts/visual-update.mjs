// Runs the visual tests inside the pinned Playwright image, through Podman, so local results match
// CI (research sections 5a and 7). Default: regenerate the baselines, the only way they change.
// With --check: compare against the committed baselines without updating them.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const version = createRequire(import.meta.url)(
  "@playwright/test/package.json",
).version;
const image = `mcr.microsoft.com/playwright:v${version}-noble`;
const check = process.argv.includes("--check");
const nodeMajor = readFileSync(".nvmrc", "utf8")
  .trim()
  .replace(/^v/, "")
  .split(".")[0];

// The image ships its own Node; CI swaps in the pinned major with setup-node, so do the same here
// (checksum-verified, cached in a named volume after the first run).
const inContainer = `set -e
if [ ! -x /opt/node/bin/node ]; then
  base=https://nodejs.org/dist/latest-v${nodeMajor}.x
  curl -fsSL "$base/SHASUMS256.txt" -o /tmp/SHASUMS256.txt
  file=$(grep -o "node-v[0-9.]*-linux-x64.tar.gz" /tmp/SHASUMS256.txt | head -1)
  curl -fsSL "$base/$file" -o "/tmp/$file"
  (cd /tmp && grep " $file\$" SHASUMS256.txt | sha256sum -c -)
  tar -xzf "/tmp/$file" -C /opt/node --strip-components=1
fi
export PATH=/opt/node/bin:$PATH
node -v
npm ci
npm run build
npx playwright test --grep @visual --workers=1${check ? "" : " --update-snapshots"}`;

// Named volumes keep the Linux node_modules and .next away from the host's (Windows) copies.
const args = [
  "run",
  "--rm",
  "--ipc=host",
  "-v",
  `${process.cwd()}:/work`,
  "-v",
  "githubsanctum-visual-node-modules:/work/node_modules",
  "-v",
  "githubsanctum-visual-next:/work/.next",
  "-v",
  "githubsanctum-visual-node:/opt/node",
  "-w",
  "/work",
  image,
  "bash",
  "-c",
  inContainer,
];

console.log(
  `${check ? "Checking" : "Updating"} visual baselines in ${image} ...`,
);

// The app runs through the fixture stack, which needs a PostgreSQL server. The container shares the
// network of the Podman machine, where the database container publishes its port on 127.0.0.1, so
// the host's DATABASE_URL works unchanged. The URL goes in the environment of the podman client
// (`-e DATABASE_URL` with no value), never in the command line.
process.loadEnvFile?.();
if (!process.env.DATABASE_URL) {
  console.error(
    "DATABASE_URL is not set. Copy .env.example to .env and start the database with `npm run db:up`.",
  );
  process.exit(1);
}
args.splice(args.indexOf("-w"), 0, "-e", "DATABASE_URL", "--network=host");

try {
  execFileSync("podman", args, { stdio: "inherit", env: process.env });
} catch {
  console.error(
    `Visual ${check ? "check" : "update"} failed. Diffs are in test-results/. If Podman could not start, run \`podman machine start\`.`,
  );
  process.exit(1);
}
console.log(
  check
    ? "Visual check passed: zero differences."
    : "Baselines updated in tests/e2e/visual.spec.ts-snapshots/. Review the images before committing.",
);
