import { describe, expect, it } from "vitest";
import { avatarOf } from "@/lib/pr/avatar";

// Feature 008 (specs/008-design-refresh/data-model.md "Avatar"): initials and one of five pastel
// colours from the login alone; nothing is stored or fetched.
describe("avatarOf", () => {
  it.each([
    ["alex-rivera", "AR"],
    ["tomas-berg", "TB"],
    ["priya-nair", "PN"],
    ["a_b.c", "AB"],
    ["octocat", "O"],
    ["x", "X"],
  ])("gives %s the initials %s", (login, initials) => {
    expect(avatarOf(login).initials).toBe(initials);
  });

  it("uses at most two segments", () => {
    expect(avatarOf("one-two-three").initials).toBe("OT");
  });

  it("shows ? for a login with no letters", () => {
    expect(avatarOf("123").initials).toBe("?");
    expect(avatarOf("---").initials).toBe("?");
    expect(avatarOf("").initials).toBe("?");
    expect(avatarOf("123").index).toBe(1);
  });

  it("always picks a colour from 1 to 5, the same one for the same login", () => {
    for (const login of [
      "alex-rivera",
      "tomas-berg",
      "ghost",
      "a",
      "z".repeat(40),
    ]) {
      const first = avatarOf(login).index;
      expect([1, 2, 3, 4, 5]).toContain(first);
      expect(avatarOf(login).index).toBe(first);
    }
  });

  it("spreads different logins over more than one colour", () => {
    const logins = [
      "alex-rivera",
      "tomas-berg",
      "priya-nair",
      "ghost",
      "bot-9",
      "sam",
      "kim-lee",
    ];
    expect(new Set(logins.map((l) => avatarOf(l).index)).size).toBeGreaterThan(
      2,
    );
  });
});
