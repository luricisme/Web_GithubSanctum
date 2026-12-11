import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { checkBundle } from "../../scripts/check-bundle.mjs";

const dirs: string[] = [];
function bundle(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "bundle-"));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, text);
  }
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

it("passes a bundle with no server code or token", () => {
  const dir = bundle({
    "chunks/app.js": 'console.log("hello"); const a = "ghp_short";',
    "css/app.css": "body{color:red}",
  });
  expect(checkBundle(dir)).toEqual([]);
});

it("names each forbidden thing and the file it is in", () => {
  const dir = bundle({
    "chunks/a.js": 'import "@octokit/core";',
    "chunks/b.js": "process.env.GITHUB_TOKEN",
    "nested/c.js": 'const t = "ghp_' + "a".repeat(36) + '";',
    "nested/d.js": "// from src/server/github/client.ts",
    "nested/e.js": 'const p = "github_pat_' + "B".repeat(30) + '";',
    "markdown/f.js": 'import Markdown from "react-markdown";',
    "markdown/g.js": 'import "remark-gfm"; import "micromark";',
    "markdown/h.js": 'import "mdast-util-to-hast";',
  });
  const problems = checkBundle(dir).join("\n");
  expect(problems).toContain("a.js: contains the Octokit library");
  expect(problems).toContain("b.js: contains the GITHUB_TOKEN variable");
  expect(problems).toContain("c.js: contains a classic token");
  expect(problems).toContain("d.js: contains a server module path");
  expect(problems).toContain("e.js: contains a fine-grained token");
  expect(problems).toContain("f.js: contains react-markdown");
  expect(problems).toContain("g.js: contains remark-gfm");
  expect(problems).toContain("g.js: contains micromark");
  expect(problems).toContain("h.js: contains mdast-util");
});

it("fails instead of passing when there is no build", () => {
  expect(() => checkBundle(join(tmpdir(), "no-such-bundle-folder"))).toThrow(
    /Run `npm run build` first/,
  );
});
