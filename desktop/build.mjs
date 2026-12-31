// Bundles the desktop shell to desktop/dist: main.js (one CommonJS file, `electron` left out because
// Electron provides it), server-entry.js as it is, and starting.html with the stylesheet and fonts of
// the built web app. Needs a finished `next build`.
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { build } from "esbuild";

const here = import.meta.dirname;
const out = join(here, "dist");
const built = join(here, "..", ".next", "static");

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

/** The one stylesheet that defines the font variables; next/font names their classes anew each build. */
function appStylesheet() {
  const folder = join(built, "chunks");
  for (const name of readdirSync(folder).filter((n) => n.endsWith(".css"))) {
    const css = readFileSync(join(folder, name), "utf8");
    const classes = ["body", "mono"].map(
      (face) => css.match(`\\.([\\w-]+)\\{--font-face-${face}:`)?.[1],
    );
    if (classes.every(Boolean)) return { name, css, classes };
  }
  throw new Error("The built stylesheet with the app's fonts was not found.");
}

const { name, css, classes } = appStylesheet();
// The stylesheet names its fonts as ../media/<file>, so both keep their places.
mkdirSync(join(out, "static", "chunks"), { recursive: true });
mkdirSync(join(out, "static", "media"));
writeFileSync(join(out, "static", "chunks", name), css);
const fonts = [...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)];
if (fonts.length === 0) throw new Error("The built stylesheet has no fonts.");
for (const [, font] of fonts)
  copyFileSync(
    join(built, "media", basename(font)),
    join(out, "static", "media", basename(font)),
  );
writeFileSync(
  join(out, "starting.html"),
  readFileSync(join(here, "starting.html"), "utf8")
    .replace(/<!-- FONT_CLASSES[^]*?-->\n/, "")
    .replace("FONT_CLASSES", classes.join(" "))
    .replace("STYLESHEET", `static/chunks/${name}`),
);
