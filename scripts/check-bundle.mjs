// Fails when the built client files mention anything that belongs on the server only: the GitHub
// client library, the name of the token variable, a token-shaped string or a server module path.
// Run after `npm run build` (specs/003-github-connection-inbox/contracts/ci-checks.md).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const FORBIDDEN = [
  { name: "the Octokit library", pattern: /@octokit/ },
  { name: "the GITHUB_TOKEN variable", pattern: /GITHUB_TOKEN/ },
  { name: "a classic token", pattern: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: "a fine-grained token", pattern: /github_pat_[A-Za-z0-9_]{20,}/ },
  { name: "a server module path", pattern: /src[\\/]server[\\/]/ },
  // Markdown is rendered on the server only (research R6, Feature 004).
  { name: "react-markdown", pattern: /react-markdown/ },
  { name: "remark-gfm", pattern: /remark-gfm/ },
  { name: "micromark", pattern: /micromark/ },
  { name: "mdast-util", pattern: /mdast-util/ },
];

const TEXT = /\.(js|mjs|cjs|css|json|map|html|txt)$/;

function* files(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (TEXT.test(entry)) yield path;
  }
}

/** Returns one message per file and forbidden thing found; throws when the folder is missing. */
export function checkBundle(dir = ".next/static") {
  if (!existsSync(dir)) {
    throw new Error(
      `check:bundle: ${dir} does not exist. Run \`npm run build\` first.`,
    );
  }
  const problems = [];
  for (const file of files(dir)) {
    const text = readFileSync(file, "utf8");
    for (const { name, pattern } of FORBIDDEN) {
      if (pattern.test(text)) problems.push(`${file}: contains ${name}`);
    }
  }
  return problems;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const problems = checkBundle(process.argv[2]);
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      console.error(
        `check:bundle: ${problems.length} problem(s). Server code or a token reached the client files.`,
      );
      process.exit(1);
    }
    console.log("check:bundle: no server code or token in the client files");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
