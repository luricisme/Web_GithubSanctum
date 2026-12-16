// Hallmark sloplint gate (FR-017, research section 9). Runs sloplint with --render against the
// production server and fails unless the render tier ran, with zero FAIL and zero unwaived REFLEX.
// sloplint alone exits 0 when it cannot render; this wrapper turns that into a failure.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { PAGES } from "./inbox-pages.mjs";
import { PR_PAGES } from "./pr-pages.mjs";
import { SETUP_EXTRA_PAGES, SETUP_PAGES } from "./setup-pages.mjs";

const require = createRequire(import.meta.url);

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`the production server did not answer at ${url}`);
}

if (!existsSync(".next/BUILD_ID")) {
  console.error(
    "sloplint gate: no production build. Run `npm run build` first.",
  );
  process.exit(1);
}

const chrome =
  process.env.CHROME_PATH ||
  require("playwright-core").chromium.executablePath();
// The app runs through the fixture stack (a local fixture GitHub server and a database of its own),
// which serves on port 3000 and needs no token (specs/003, contracts/ci-checks.md).
const origin = `http://127.0.0.1:${process.env.E2E_PORT ?? 3000}`;
const tsxCli = require.resolve("tsx/cli");
const server = spawn(process.execPath, [tsxCli, "scripts/fixture-stack.ts"], {
  stdio: "ignore",
});

// Stops the stack and the app it started (killing only the parent would leave `next start` behind).
function stopServer() {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    server.kill();
  }
}

// One production server; each inbox view is rendered in turn and any view that fails fails the gate.
let problems = [];
try {
  await waitFor(`${origin}/`, 60_000);
  for (const page of [
    ...PAGES,
    ...SETUP_PAGES,
    ...SETUP_EXTRA_PAGES,
    ...PR_PAGES,
  ]) {
    // The PR pages are judged with the review set up and a draft on F2 (feature 007), so the AI run
    // panel and the draft boxes are part of what is checked.
    if (page === PR_PAGES[0]) {
      for (const name of [
        "seedReviewSetup",
        "seedReviewDraft",
        // feature 011: the keys line of the run panel is part of what is judged
        "seedLinkedIssues",
      ]) {
        await fetch("http://127.0.0.1:4010/__action", {
          method: "POST",
          body: JSON.stringify({ name }),
        });
      }
    }
    const run = spawnSync(
      process.execPath,
      [
        ".claude/skills/hallmark/scripts/sloplint.mjs",
        "src/app",
        "--url",
        `${origin}${page}`,
        "--render",
        // An app screen, not a landing page: no hero or section-count judgements.
        "--scope",
        "app",
        "--json",
      ],
      {
        env: { ...process.env, CHROME_PATH: chrome },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    let report;
    try {
      report = JSON.parse(run.stdout);
    } catch {
      throw new Error(
        `sloplint printed no JSON report for ${page}.\n${run.stdout}\n${run.stderr}`,
      );
    }
    for (const f of report.findings) {
      console.log(
        `${page} ${f.grade} ${f.gate} ${f.file}:${f.line} ${f.evidence}${f.fix ? ` | fix: ${f.fix}` : ""}`,
      );
    }
    const s = report.summary;
    console.log(
      `sloplint ${page}: ${s.fails} FAIL, ${s.reflex} REFLEX, ${s.warns} WARN, ${s.waived} WAIVED; render ${s.render}`,
    );
    if (s.render !== "ran") problems.push(`${page}: render tier ${s.render}`);
    if (s.fails > 0) problems.push(`${page}: ${s.fails} FAIL`);
    if (s.reflex > 0) problems.push(`${page}: ${s.reflex} unwaived REFLEX`);
  }
} catch (error) {
  problems.push(error instanceof Error ? error.message : String(error));
} finally {
  stopServer();
}

if (problems.length) {
  console.error(`sloplint gate failed: ${problems.join("; ")}`);
  process.exit(1);
}
console.log("sloplint gate passed.");
