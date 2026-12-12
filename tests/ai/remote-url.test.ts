import { describe, expect, it } from "vitest";
import {
  normaliseRemoteUrl,
  originUrlFromGitConfig,
  sameRepository,
} from "@/lib/ai/remote-url";

const POSIX = { caseInsensitivePaths: false };
const WIN = { caseInsensitivePaths: true };

describe("normaliseRemoteUrl (W7)", () => {
  it("gives one key for every spelling of a GitHub remote", () => {
    const spellings = [
      "https://github.com/Owner/Repo.git",
      "https://github.com/owner/repo",
      "https://GITHUB.com/owner/repo/",
      "git@github.com:owner/repo.git",
      "ssh://git@github.com/owner/repo.git",
      "https://user:pw@github.com/owner/repo.git",
      "ssh://git@github.com:22/owner/repo.git",
    ];
    for (const spelling of spellings)
      expect(normaliseRemoteUrl(spelling)).toBe("github.com/owner/repo");
  });

  it("never lets credentials into the key", () => {
    const key = normaliseRemoteUrl("https://user:s3cret@github.com/o/r.git");
    expect(key).toBe("github.com/o/r");
    expect(key).not.toMatch(/s3cret|user/);
  });

  it("works for any host, drops default ports and keeps others", () => {
    expect(normaliseRemoteUrl("http://127.0.0.1:8123/o/r.git")).toBe(
      "127.0.0.1:8123/o/r",
    );
    expect(normaliseRemoteUrl("http://example.com:80/o/r")).toBe(
      "example.com/o/r",
    );
    expect(normaliseRemoteUrl("https://example.com:443/o/r")).toBe(
      "example.com/o/r",
    );
    expect(normaliseRemoteUrl("git@gitlab.example.com:group/sub/r.git")).toBe(
      "gitlab.example.com/group/sub/r",
    );
  });

  it("separates different repositories", () => {
    expect(
      sameRepository("https://github.com/a/b", "https://github.com/a/c"),
    ).toBe(false);
    expect(
      sameRepository("https://github.com/a/b", "https://gitlab.com/a/b"),
    ).toBe(false);
  });

  it("gives a file: key for local paths, file URLs and UNC paths", () => {
    expect(normaliseRemoteUrl("/tmp/world/origin.git", POSIX)).toBe(
      "file:/tmp/world/origin.git",
    );
    expect(normaliseRemoteUrl("file:///tmp/world/origin.git", POSIX)).toBe(
      "file:/tmp/world/origin.git",
    );
    expect(normaliseRemoteUrl("C:\\x\\Origin.git", WIN)).toBe(
      "file:c:/x/origin.git",
    );
    expect(normaliseRemoteUrl("file:///C:/x/Origin.git", WIN)).toBe(
      "file:c:/x/origin.git",
    );
    expect(normaliseRemoteUrl("C:/x/origin.git", WIN)).toBe(
      "file:c:/x/origin.git",
    );
    expect(normaliseRemoteUrl("\\\\server\\share\\o.git", WIN)).toBe(
      "file://server/share/o.git",
    );
  });

  it("lower-cases a local path only when asked, and keeps the .git suffix", () => {
    expect(normaliseRemoteUrl("/Tmp/Origin.git", POSIX)).toBe(
      "file:/Tmp/Origin.git",
    );
    expect(normaliseRemoteUrl("/Tmp/Origin.git", WIN)).toBe(
      "file:/tmp/origin.git",
    );
    expect(sameRepository("C:\\X\\Origin.git", "c:/x/origin.git", WIN)).toBe(
      true,
    );
  });

  it("collapses dot segments and separators in local paths", () => {
    expect(normaliseRemoteUrl("/a/b/../c//d/./e.git", POSIX)).toBe(
      "file:/a/c/d/e.git",
    );
  });

  it("gives null for anything that cannot be compared", () => {
    for (const bad of [
      "",
      "   ",
      "not a remote",
      "owner/repo",
      "../origin.git",
      "origin.git",
      ".",
      "ftp://example.com/o/r",
      "https://",
      "https://github.com/",
      "/",
      "-oProxyCommand=sh:o/r",
      "git@-oProxyCommand=sh:o/r.git",
      "ssh://-oProxyCommand=sh/o/r",
      "ext::sh -c id",
    ])
      expect(normaliseRemoteUrl(bad, POSIX), bad).toBeNull();
  });
});

describe("originUrlFromGitConfig", () => {
  it("returns the raw url of the origin remote", () => {
    const config = [
      "[core]",
      "\tbare = false",
      '[remote "upstream"]',
      "\turl = https://github.com/other/repo.git",
      '[remote "origin"]',
      "\turl = C:/x/origin.git",
      "\tfetch = +refs/heads/*:refs/remotes/origin/*",
    ].join("\r\n");
    expect(originUrlFromGitConfig(config)).toBe("C:/x/origin.git");
  });

  it("returns null when there is no origin", () => {
    expect(originUrlFromGitConfig('[remote "upstream"]\n\turl = x')).toBeNull();
    expect(originUrlFromGitConfig("")).toBeNull();
  });
});
