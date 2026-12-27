"use client";

import { useEffect, useRef } from "react";
import {
  actionForKey,
  isTypingTarget,
  type ShortcutAction,
} from "@/lib/review/keymap";
import { useDraft } from "./DraftProvider";
import { useDraftActions } from "./useDraftActions";

// One keydown listener for the review (spec FR-037): j and k move between the comment boxes, e edits and
// d deletes the one in focus, u restores the last deleted, ? lists them. A key typed in a field, a select
// or a dialog is only a key. Movement focuses the box (visible focus ring), opens any <details> around it
// and scrolls it into view, without animation when the person asked for less motion. The same handlers
// are the buttons' handlers: every action stays reachable without the keyboard.

const boxes = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>("article[data-comment-id]"),
  ).filter((el) => el.getClientRects().length > 0);

function openAround(element: Element) {
  for (
    let node: Element | null = element;
    node;
    node = node.parentElement?.closest("details") ?? null
  )
    if (node instanceof HTMLDetailsElement) node.open = true;
}

export function useReviewShortcuts(
  onHelp: () => void,
  announce: (message: string) => void,
) {
  const { store } = useDraft();
  const actions = useDraftActions();
  const latest = useRef({ onHelp, announce, actions, store });
  useEffect(() => {
    latest.current = { onHelp, announce, actions, store };
  });

  useEffect(() => {
    const go = (step: 1 | -1) => {
      const list = boxes();
      if (list.length === 0)
        return latest.current.announce(
          "There are no comments to move between.",
        );
      const here =
        document.activeElement?.closest("article[data-comment-id]") ?? null;
      const at = here ? list.indexOf(here as HTMLElement) : -1;
      const to = at === -1 ? (step === 1 ? 0 : list.length - 1) : at + step;
      if (to < 0) return latest.current.announce("This is the first comment.");
      if (to >= list.length)
        return latest.current.announce("This is the last comment.");
      const target = list[to];
      openAround(target);
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      target.scrollIntoView({
        block: "center",
        behavior: reduced ? "auto" : "smooth",
      });
      target.focus({ preventScroll: true });
      latest.current.announce(`Comment ${to + 1} of ${list.length}.`);
    };
    const inFocus = () =>
      document.activeElement?.closest<HTMLElement>(
        "article[data-comment-id]",
      ) ?? null;

    const run = (action: ShortcutAction) => {
      if (action === "next") return go(1);
      if (action === "previous") return go(-1);
      if (action === "help") return latest.current.onHelp();
      if (action === "restore") {
        // On an AI proposal, undo is its own button; otherwise the last deleted comment comes back.
        const undo = inFocus()?.querySelector<HTMLButtonElement>(
          'button[data-action="restore"]',
        );
        if (undo) return void undo.click();
        const id = latest.current.store.lastDeleted;
        const comment = latest.current.store
          .getDraft()
          ?.comments.find((c) => c.id === id && c.state === "deleted");
        if (comment) void latest.current.actions.restore(comment);
        else latest.current.announce("There is no deleted comment to restore.");
        return;
      }
      const box = inFocus();
      const button = box?.querySelector<HTMLButtonElement>(
        `button[data-action="${action}"]`,
      );
      if (button) button.click();
      else latest.current.announce("Move to a comment first (j or k).");
    };

    const onKey = (event: KeyboardEvent) => {
      const action = actionForKey(event, {
        typing: isTypingTarget(event.target as HTMLElement | null),
      });
      if (!action) return;
      event.preventDefault();
      run(action);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
