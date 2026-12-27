import { describe, expect, it } from "vitest";
import {
  FORBIDDEN_FLAGS,
  PROMPT_FILE_NAME,
  READ_TOOLS,
  buildRunArgs,
  commonSafetyFlags,
} from "@/lib/ai/run-args";

const isWindows = process.platform === "win32";
const DIR = isWindows
  ? "C:\\Repos\\.sanctum-prompts\\abc123"
  : "/repos/.sanctum-prompts/abc123";
const FILE = isWindows
  ? `${DIR}\\${PROMPT_FILE_NAME}`
  : `${DIR}/${PROMPT_FILE_NAME}`;
const base = { promptDir: DIR, promptFile: FILE, model: "claude-sonnet-5.5" };

const COMMON = [
  "--no-ask-user",
  "--no-auto-update",
  "--disable-client-telemetry",
  "--disable-builtin-mcps",
  "--no-custom-instructions",
  "--disallow-temp-dir",
  "--output-format",
  "json",
];

describe("buildRunArgs (R2)", () => {
  it("builds the review flag set: read tools only, write, shell and url denied", () => {
    const { args, stdin } = buildRunArgs("review", base);
    expect(args[0]).toBe("-p");
    for (const flag of COMMON) expect(args).toContain(flag);
    expect(args).toContain(`--available-tools=${READ_TOOLS.join(",")}`);
    expect(args).toContain("--allow-tool=read");
    expect(args).not.toContain("--allow-tool=write");
    for (const denied of [
      "--deny-tool=write",
      "--deny-tool=shell",
      "--deny-tool=url",
    ])
      expect(args).toContain(denied);
    expect(stdin).toBeNull();
  });

  it("builds the fix flag set like the review one: read-only (feature 009, contracts/fix-answer.md)", () => {
    const { args } = buildRunArgs("fix", base);
    expect(args).toEqual(buildRunArgs("review", base).args);
    expect(args).toContain(`--available-tools=${READ_TOOLS.join(",")}`);
    expect(args).not.toContain("--allow-tool=write");
    expect(args).not.toContain(expect.stringMatching(/edit|create/));
    expect(args).toContain("--deny-tool=write");
    expect(args).toContain("--deny-tool=shell");
    expect(args).toContain("--deny-tool=url");
  });

  it("never carries the prompt itself: -p is a fixed instruction to read the prompt file", () => {
    const { args } = buildRunArgs("review", base);
    expect(args[1]).toMatch(
      /^Read the file .*prompt\.md with the view tool and do exactly what it says\.$/,
    );
    expect(args[1]).not.toContain("\\"); // forward slashes only, no batch-file surprises
    // The one extra directory is exactly the per-run folder.
    const at = args.indexOf("--add-dir");
    expect(args[at + 1]).toBe(DIR);
    expect(args.filter((a) => a === "--add-dir")).toHaveLength(1);
  });

  it("always passes --model, and refuses a model that is not a plain name", () => {
    const withModel = buildRunArgs("review", base).args;
    expect(withModel[withModel.indexOf("--model") + 1]).toBe(
      "claude-sonnet-5.5",
    );
    for (const bad of ["", "a b", "--yolo", "x;y", "a\0b", "m".repeat(200)])
      expect(() => buildRunArgs("review", { ...base, model: bad })).toThrow();
  });

  it("never builds a flag that widens what a run may do", () => {
    for (const kind of ["review", "fix"] as const) {
      const { args } = buildRunArgs(kind, { ...base, model: "m" });
      for (const forbidden of FORBIDDEN_FLAGS)
        expect(
          args.some((a) => a === forbidden || a.startsWith(`${forbidden}=`)),
        ).toBe(false);
      expect(args).not.toContain("-C");
      expect(args.some((a) => /^--allow-tool=(shell|\*)/.test(a))).toBe(false);
    }
  });

  it("refuses a prompt folder that is relative or has characters a batch file would reinterpret", () => {
    for (const dir of [
      "relative/dir",
      "C:\\a&b",
      "/a b%c",
      "/a|b",
      "/a^b",
      '/a"b',
      "/a$b",
      "/a\nb",
    ]) {
      expect(() =>
        buildRunArgs("review", {
          promptDir: dir,
          promptFile: `${dir}/prompt.md`,
          model: "m",
        }),
      ).toThrow();
    }
  });

  it("shares the five safety flags with the model list", () => {
    expect(commonSafetyFlags()).toHaveLength(5);
    for (const flag of commonSafetyFlags())
      expect(buildRunArgs("review", base).args).toContain(flag);
  });
});

describe("feature 011: linked-issue files do not change the command line", () => {
  it("buildRunArgs takes no file input, so the arguments are the same whatever files are written", () => {
    expect(buildRunArgs("review", base)).toEqual(
      buildRunArgs("review", {
        ...base,
        files: [{ name: "issues/ABC-7.md" }],
      } as never),
    );
    expect(buildRunArgs("review", base).args.join(" ")).not.toMatch(
      /issues|jira/i,
    );
  });
});
