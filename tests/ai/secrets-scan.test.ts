import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseTestRepository } from "@/lib/ai/draft-repo";
import { redactText } from "@/lib/ai/redact";
import type { Worktree } from "@/lib/ai/types";
import { startRun } from "@/server/ai/copilot-run";
import { ensureWorktree } from "@/server/ai/worktree";
import { fakeCommand, useFake } from "../support/fake-session";
import {
  makeWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// SC-008, constitution XV: nothing the feature stores or logs holds a token, a home-directory path or a
// repository or account name other than the draft test repository's.

const draft = parseTestRepository(
  readFileSync(join(process.cwd(), "docs/test-repository.md"), "utf8"),
);
const FIXTURES = join(process.cwd(), "tests/support/fixtures");
const DOCS = ["evidence.md", "decision-record.md"].map((name) =>
  join(process.cwd(), "specs/005-copilot-cli-spike", name),
);
const HOME_PATH = /[A-Za-z]:[\\/]+Users[\\/]|\/Users\/[^/\s]+|\/home\/[^/\s]+/i;
const OWNER_REPO = [
  /github\.com[/:]([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?=[\s"'`),;#]|$)/g,
  /(?<![\w./-])([A-Za-z0-9_-]+)\/([A-Za-z0-9._-]+)#\d+/g,
];

function problems(text: string): string[] {
  const found: string[] = [];
  if (redactText(text, text.length + 10) !== text)
    found.push("token-shaped text");
  if (HOME_PATH.test(text)) found.push("home-directory path");
  for (const pattern of OWNER_REPO)
    for (const match of text.matchAll(pattern)) {
      const name = `${match[1]}/${match[2]}`.toLowerCase();
      if (
        name !== `${draft?.owner}/${draft?.repo}`.toLowerCase() &&
        !/^<.*>$/.test(match[1])
      )
        found.push(`repository name ${match[0]}`);
    }
  return found;
}

describe("the draft test repository is named in docs", () => {
  it("is readable", () => expect(draft).not.toBeNull());
});

describe("the scan itself", () => {
  it("sees a token, a home path and a foreign repository", () => {
    expect(problems("ghp_abcdefghijklmnopqrstuvwxyz0123456789")).toHaveLength(
      1,
    );
    expect(problems("C:\\Users\\someone\\x")).toHaveLength(1);
    expect(problems("https://github.com/someone/else.git")).toHaveLength(1);
    expect(problems("someone/else#4")).toHaveLength(1);
    expect(
      problems(
        `${draft?.owner}/${draft?.repo}#4 https://github.com/${draft?.owner}/${draft?.repo}.git`,
      ),
    ).toEqual([]);
  });
});

describe("stored files", () => {
  it.each(readdirSync(FIXTURES))("fixture %s", (name) => {
    expect(problems(readFileSync(join(FIXTURES, name), "utf8"))).toEqual([]);
  });
  it.each(DOCS)("document %s", (path) => {
    expect(problems(readFileSync(path, "utf8"))).toEqual([]);
  });
});

describe("a full fake run", () => {
  let world: World;
  let worktree: Worktree;
  beforeAll(async () => {
    world = makeWorld();
    publishPullRef(world, 7, world.featSha);
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error(made.failure.reason);
    worktree = made.value;
  });
  afterAll(() => world.cleanup());

  it("returns and logs no token, even when the environment and the model's text carry one", async () => {
    const secret = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
    const fake = useFake("secrets");
    try {
      const file = join(fake.dir, "answer.txt");
      writeFileSync(
        file,
        JSON.stringify({
          findings: [
            {
              path: "a.txt",
              line: 2,
              side: "RIGHT",
              severity: "minor",
              rule: null,
              explanation: "Fine.",
              comment: "Fine.",
            },
          ],
        }),
      );
      fake.set({
        FAKE_COPILOT_ANSWER_FILE: file,
        GITHUB_TOKEN: secret,
        COPILOT_GITHUB_TOKEN: secret,
      });
      const lines: string[] = [];
      const result = await startRun({
        worktree,
        kind: "review",
        prompt: "p",
        model: "test-model",
        copilotCommand: fakeCommand(),
        configText: '{"loggedInUsers":[{"login":"tester"}]}',
        onEvent: (event) => lines.push(JSON.stringify(event)),
      }).done;
      const text = JSON.stringify(result) + lines.join("\n");
      expect(text).not.toContain(secret);
      expect(
        problems(text.replace(/\\\\/g, "\\")).filter(
          (p) => p !== "home-directory path",
        ),
      ).toEqual([]);
    } finally {
      fake.restore();
    }
  });
});

// Feature 007: the files of the review flow and its fixtures hold no token, no home-directory path and no
// repository name other than the invented ones of the fixture set or the draft test repository.
describe("the review flow's files hold no secrets", () => {
  const roots = [
    "src/server/review",
    "src/lib/review",
    "src/components/sections/review",
    "tests/fixtures/github",
  ];
  const list = (dir: string): string[] =>
    readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap(
      (entry) =>
        entry.isDirectory()
          ? list(join(dir, entry.name))
          : [join(dir, entry.name)],
    );

  it("has no token-shaped text and no home-directory path", () => {
    const found: string[] = [];
    for (const root of roots)
      for (const file of list(root).filter((f) => /\.(ts|tsx|json)$/.test(f))) {
        const text = readFileSync(join(process.cwd(), file), "utf8");
        // The word `github_pat_` or `ghp_` in a regular expression or a test string is not a token.
        const cleaned = text.replace(
          /gh[pousr]_\[|github_pat_\[|\/gh\[|github_pat_\{/g,
          "",
        );
        if (redactText(cleaned, cleaned.length + 10) !== cleaned)
          found.push(`${file}: token-shaped text`);
        if (HOME_PATH.test(text)) found.push(`${file}: home-directory path`);
      }
    expect(found).toEqual([]);
  });
});

// Feature 011: the Jira and Zephyr variables may appear in committed files (docs, .env.example) only with an
// empty value, never with a value next to them.
describe("Jira and Zephyr values are never committed (constitution XIII, 1.5.0)", () => {
  const NAMES =
    /^\s*(?:export\s+)?(JIRA_BASE_URL|JIRA_EMAIL|JIRA_API_TOKEN|EMAIL|API_TOKEN|ZEPHYR_ACCESS_KEY|ZEPHYR_SECRET_KEY|ZEPHYR_BASE_URL)\s*=\s*(\S+)/;
  it("no tracked file sets one of them to a value", () => {
    const files = execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\0")
      .filter((f) => f && !/\.(png|jpg|jpeg|gif|woff2?|ico|lock)$/i.test(f))
      .filter((f) => f !== "tests/ai/secrets-scan.test.ts");
    const hits: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(join(process.cwd(), file), "utf8");
      } catch {
        continue; // deleted in the working tree
      }
      text.split(/\r?\n/).forEach((line, index) => {
        const match = NAMES.exec(line);
        if (match && !/^[#<]/.test(match[2])) hits.push(`${file}:${index + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
