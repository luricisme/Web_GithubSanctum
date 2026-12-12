import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadFixtures,
  matchFixture,
  type Fixture,
  type IncomingRequest,
} from "../support/fixtures";

const request: IncomingRequest = {
  method: "GET",
  path: "/repos/o/r/pulls/1/files",
  search: new URLSearchParams(),
};

function fixture(body: unknown, variant?: "later"): Fixture {
  return {
    request: { method: "GET", path: "/repos/o/r/pulls/1/files" },
    ...(variant ? { variant } : {}),
    response: { status: 200, headers: {}, body },
    recordedAt: "2026-12-11",
    note: "test",
  };
}

function writeDir(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "fixtures-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), JSON.stringify(content));
  }
  return dir;
}

describe("fixture variants (contracts/ci-checks.md)", () => {
  it("accepts a later fixture next to the plain one for the same request", () => {
    const dir = writeDir({
      "a.json": fixture("plain"),
      "b.json": fixture("later", "later"),
    });
    expect(loadFixtures(dir)).toHaveLength(2);
  });

  it("still rejects two files for the same request in the same variant", () => {
    const sameLater = writeDir({
      "a.json": fixture("one", "later"),
      "b.json": fixture("two", "later"),
    });
    expect(() => loadFixtures(sameLater)).toThrow(/same request/);
    const samePlain = writeDir({
      "a.json": fixture("one"),
      "b.json": fixture("two"),
    });
    expect(() => loadFixtures(samePlain)).toThrow(/same request/);
  });

  it("ignores later fixtures in the plain variant and prefers them in the later variant", () => {
    const list = [fixture("plain"), fixture("later", "later")];
    expect(matchFixture(list, request)?.response.body).toBe("plain");
    expect(matchFixture(list, request, "plain")?.response.body).toBe("plain");
    expect(matchFixture(list, request, "later")?.response.body).toBe("later");
  });

  it("falls back to the plain fixture in the later variant when no later one exists", () => {
    const list = [fixture("plain")];
    expect(matchFixture(list, request, "later")?.response.body).toBe("plain");
  });

  it("rejects an unknown variant name", () => {
    const dir = writeDir({
      "a.json": { ...fixture("x"), variant: "weird" },
    });
    expect(() => loadFixtures(dir)).toThrow(/Malformed fixture a\.json/);
  });
});
