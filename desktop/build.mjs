// Bundles the desktop shell to desktop/dist: main.js (one CommonJS file, `electron` left out because
// Electron provides it) and server-entry.js as it is.
import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const here = import.meta.dirname;
const out = join(here, "dist");

rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: [join(here, "main.ts")],
  outfile: join(out, "main.js"),
  tsconfig: join(here, "tsconfig.json"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  external: ["electron"],
});
copyFileSync(join(here, "server-entry.js"), join(out, "server-entry.js"));
