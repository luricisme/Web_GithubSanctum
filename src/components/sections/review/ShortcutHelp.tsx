"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SHORTCUTS } from "@/lib/review/keymap";
import { useReviewShortcuts } from "./useReviewShortcuts";

// The shortcut list (`?`) and the visible button that opens it, so a person who never uses the keyboard
// shortcuts still finds them. It also mounts the one key listener of the review and a polite live
// region that says where the focus went. Escape closes the list and focus returns to its button.
export function ShortcutHelp() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  useReviewShortcuts(() => setOpen(true), setMessage);
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="shortcut-help"
          >
            Keyboard shortcuts
          </Button>
        </DialogTrigger>
        <DialogContent data-testid="shortcut-list" closeLabel="Close the list">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>
              They work on the Files changed view when no text field has focus.
              Every action also has a button.
            </DialogDescription>
          </DialogHeader>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {SHORTCUTS.map((shortcut) => (
              <div key={shortcut.action} className="contents">
                <dt>
                  <kbd className="bw-hair border-rule bg-paper-2 px-2 py-0.5 font-mono text-xs text-ink">
                    {shortcut.keys}
                  </kbd>
                </dt>
                <dd className="m-0 text-ink">{shortcut.label}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <p className="sr-only" role="status" aria-live="polite">
        {message}
      </p>
    </>
  );
}
