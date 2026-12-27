// The keyboard shortcuts of the review (specs/007-ai-review-line-comments/research.md R14): next and
// previous comment, edit, delete, restore and `?` for the list. Feature 009 adds `a` to approve a proposal of
// the AI; on a proposal, delete means Reject and restore means Undo. A draft comment has no per-comment
// approval, so `a` does nothing there. Pure; the listener lives in useReviewShortcuts. Every action also has
// a visible control, so a shortcut is never the only way.

export type ShortcutAction =
  "next" | "previous" | "edit" | "delete" | "restore" | "approve" | "help";

export type KeyInput = {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
};

export type KeyContext = {
  /** Focus is in a text field, a select, an editable element, or a dialog: a key there is just a key. */
  typing: boolean;
};

export const SHORTCUTS: readonly {
  keys: string;
  action: ShortcutAction;
  label: string;
}[] = [
  { keys: "j", action: "next", label: "Next comment" },
  { keys: "k", action: "previous", label: "Previous comment" },
  { keys: "e", action: "edit", label: "Edit the comment in focus" },
  {
    keys: "d",
    action: "delete",
    label: "Delete the comment in focus (then pick a reason)",
  },
  {
    keys: "u",
    action: "restore",
    label: "Restore the comment you deleted last",
  },
  {
    keys: "a",
    action: "approve",
    label: "Approve the AI proposal in focus (delete rejects it, u undoes)",
  },
  { keys: "?", action: "help", label: "Show this list" },
];

export function actionForKey(
  event: KeyInput,
  context: KeyContext,
): ShortcutAction | null {
  if (context.typing) return null;
  if (event.ctrlKey || event.altKey || event.metaKey) return null;
  return SHORTCUTS.find((s) => s.keys === event.key)?.action ?? null;
}

/** Whether an element is one where typing must never trigger a shortcut. */
export function isTypingTarget(
  target: {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  } | null,
): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest?.('[role="dialog"], [contenteditable="true"]'));
}
