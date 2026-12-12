import { describe, expect, it } from "vitest";
import { fetchPrDetail } from "@/server/github";
import {
  detailFixture,
  filesFixtures,
  patch,
  prNode,
  restFile,
  type RestFile,
} from "../../support/build-pr-fixtures";
import { useFixtures } from "../../support/msw-server";
import { recordingClient } from "../../support/github-test-client";

// The REST files chain: paging, each kind of file, and the 3,000-file limit
// (contracts/github-operations.md, "Contract tests" 3).

const OWNER = "files-co";
const REPO = "files";

function useFiles(files: RestFile[]) {
  useFixtures([
    detailFixture(
      OWNER,
      REPO,
      7,
      prNode({
        id: "PR_files",
        number: 7,
        title: "Files",
        owner: OWNER,
        repo: REPO,
        author: "priya-nair",
        timeline: [],
        threads: [],
      }),
    ),
    ...filesFixtures(OWNER, REPO, 7, files),
  ]);
}

async function load() {
  const { client, seen } = recordingClient();
  const result = await fetchPrDetail(client, {
    owner: OWNER,
    repo: REPO,
    number: 7,
  });
  if (result.kind !== "open") throw new Error("expected an open PR");
  return { detail: result.detail, seen };
}

describe("changed files", () => {
  it("reads three pages of files in order", async () => {
    const files = Array.from({ length: 250 }, (_, i) =>
      restFile({
        filename: `src/f${String(i).padStart(3, "0")}.ts`,
        patch: patch(1, 1, ["+x"]),
      }),
    );
    useFiles(files);
    const { detail, seen } = await load();
    expect(detail.files).toHaveLength(250);
    expect(detail.files[0].path).toBe("src/f000.ts");
    expect(detail.files[249].path).toBe("src/f249.ts");
    expect(detail.filesTruncated).toBe(false);
    expect(detail.totals).toEqual({ files: 250, additions: 250, deletions: 0 });
    const pages = seen.filter((r) => r.path.endsWith("/files"));
    expect(pages).toHaveLength(3);
  });

  it("maps every file kind to a type and a diff or a reason", async () => {
    useFiles([
      restFile({
        filename: "a.ts",
        status: "added",
        patch: patch(0, 1, ["+a"]),
      }),
      restFile({
        filename: "b.ts",
        status: "removed",
        patch: patch(1, 0, ["-b"]),
      }),
      restFile({
        filename: "c.ts",
        status: "modified",
        patch: patch(1, 1, ["-c", "+d"]),
      }),
      restFile({
        filename: "d.ts",
        status: "renamed",
        previous: "old-d.ts",
        patch: patch(1, 1, ["-e", "+f"]),
      }),
      restFile({ filename: "e.ts", status: "renamed", previous: "old-e.ts" }),
      restFile({
        filename: "f.ts",
        status: "copied",
        patch: patch(0, 1, ["+g"]),
      }),
      restFile({
        filename: "g.ts",
        status: "changed",
        patch: patch(1, 1, ["-h", "+i"]),
      }),
      restFile({ filename: "binary.png", status: "added" }),
      restFile({ filename: "empty.txt", status: "added" }),
      restFile({
        filename: "huge.ts",
        status: "modified",
        additions: 5000,
        deletions: 4000,
      }),
    ]);
    const { detail } = await load();
    const get = (path: string) => detail.files.find((f) => f.path === path)!;

    expect(get("a.ts").changeType).toBe("added");
    expect(get("b.ts").changeType).toBe("deleted");
    expect(get("c.ts").changeType).toBe("modified");
    expect(get("d.ts")).toMatchObject({
      changeType: "renamed",
      previousPath: "old-d.ts",
    });
    expect(get("e.ts")).toMatchObject({
      changeType: "renamed",
      previousPath: "old-e.ts",
      diff: { kind: "none", reason: "renamed_only" },
    });
    expect(get("f.ts").changeType).toBe("added");
    expect(get("g.ts").changeType).toBe("modified");
    expect(get("binary.png").diff).toEqual({
      kind: "none",
      reason: "binary_or_empty",
    });
    expect(get("empty.txt").diff).toEqual({
      kind: "none",
      reason: "binary_or_empty",
    });
    expect(get("huge.ts").diff).toEqual({ kind: "none", reason: "too_large" });
    expect(get("a.ts").diff).toEqual({
      kind: "text",
      patch: patch(0, 1, ["+a"]),
    });
  });

  it("keeps the blob sha, which changes with the file's content", async () => {
    useFiles([restFile({ filename: "a.ts", patch: patch(1, 1, ["+one"]) })]);
    const first = (await load()).detail.files[0].sha;
    useFiles([restFile({ filename: "a.ts", patch: patch(1, 1, ["+two"]) })]);
    const second = (await load()).detail.files[0].sha;
    expect(first).toMatch(/^[0-9a-f]{40}$/);
    expect(second).not.toBe(first);
  });

  it("sets filesTruncated at GitHub's limit of 3,000 files", async () => {
    // 30 full pages: the operation stops there and says the list is partial.
    const files = Array.from({ length: 3000 }, (_, i) =>
      restFile({ filename: `f${i}.ts`, patch: patch(1, 1, ["+x"]) }),
    );
    useFiles(files);
    const { detail, seen } = await load();
    expect(detail.files).toHaveLength(3000);
    expect(detail.filesTruncated).toBe(true);
    expect(seen.filter((r) => r.path.endsWith("/files"))).toHaveLength(30);
  });

  it("does not flag a short last page as truncated", async () => {
    useFiles([restFile({ filename: "a.ts", patch: patch(1, 1, ["+x"]) })]);
    expect((await load()).detail.filesTruncated).toBe(false);
  });
});
