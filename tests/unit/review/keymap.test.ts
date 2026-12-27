import { expect, it } from "vitest";
import { SHORTCUTS, actionForKey, isTypingTarget } from "@/lib/review/keymap";

const idle = { typing: false };

it("maps each shortcut to its action", () => {
  expect(actionForKey({ key: "j" }, idle)).toBe("next");
  expect(actionForKey({ key: "k" }, idle)).toBe("previous");
  expect(actionForKey({ key: "e" }, idle)).toBe("edit");
  expect(actionForKey({ key: "d" }, idle)).toBe("delete");
  expect(actionForKey({ key: "u" }, idle)).toBe("restore");
  expect(actionForKey({ key: "a" }, idle)).toBe("approve");
  expect(actionForKey({ key: "?" }, idle)).toBe("help");
  expect(SHORTCUTS.map((s) => s.action)).toEqual([
    "next",
    "previous",
    "edit",
    "delete",
    "restore",
    "approve",
    "help",
  ]);
});

it("ignores every other key", () => {
  for (const key of ["A", "J", "Enter", "Escape", " ", "1"])
    expect(actionForKey({ key }, idle)).toBeNull();
});

it("ignores a shortcut with Ctrl, Alt or Meta", () => {
  expect(actionForKey({ key: "j", ctrlKey: true }, idle)).toBeNull();
  expect(actionForKey({ key: "e", altKey: true }, idle)).toBeNull();
  expect(actionForKey({ key: "d", metaKey: true }, idle)).toBeNull();
});

it("ignores every key while typing", () => {
  expect(actionForKey({ key: "j" }, { typing: true })).toBeNull();
  expect(actionForKey({ key: "?" }, { typing: true })).toBeNull();
});

it("knows the places where typing happens", () => {
  expect(isTypingTarget(null)).toBe(false);
  expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
  expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
  expect(isTypingTarget({ tagName: "SELECT" })).toBe(true);
  expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(
    true,
  );
  expect(
    isTypingTarget({
      tagName: "BUTTON",
      closest: (s: string) => (s.includes("dialog") ? {} : null),
    }),
  ).toBe(true);
  expect(isTypingTarget({ tagName: "BUTTON", closest: () => null })).toBe(
    false,
  );
});
