"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SHAPE } from "../pr/NoteShell";
import { useFrame } from "../pr/PrFrame";
import { AI_COMMENT, ANY_COMMENT, commentBoxes, stepTo } from "./commentSteps";
import { useDraft } from "./DraftProvider";

// Previous and next AI comment, in the sticky row of the tabs so they are in reach anywhere in the files
// (spec FR-037). The number follows the focus, so it is right after j, k or a jump from the panel too.
export function AiCommentNav() {
  const { draft } = useDraft();
  const { jump } = useFrame();
  const [at, setAt] = useState(0);
  const [message, setMessage] = useState("");
  const total =
    draft?.comments.filter(
      (c) => c.source === "ai" && c.state === "active" && !c.notAnchored,
    ).length ?? 0;

  useEffect(() => {
    const follow = (event: FocusEvent) => {
      const box = (event.target as Element).closest<HTMLElement>(ANY_COMMENT);
      if (box) setAt(commentBoxes(AI_COMMENT).indexOf(box) + 1);
    };
    document.addEventListener("focusin", follow);
    return () => document.removeEventListener("focusin", follow);
  }, []);

  if (total === 0) return null;

  const go = (step: 1 | -1) => {
    const boxes = commentBoxes(AI_COMMENT);
    const id = stepTo(boxes, step)?.dataset.commentId;
    if (!id)
      return setMessage(
        step === 1
          ? "This is the last AI comment."
          : "This is the first AI comment.",
      );
    jump({ id: `draft-${id}`, kind: "comment", target: id, tab: "files" });
    const number = boxes.findIndex((box) => box.dataset.commentId === id) + 1;
    setMessage(`AI comment ${number} of ${boxes.length}.`);
  };

  return (
    <div
      role="group"
      aria-label="AI comments"
      data-testid="ai-comment-nav"
      className="ml-auto hidden items-center gap-1 text-sm text-ink group-data-[tab=files]/frame:flex"
    >
      <span
        aria-hidden="true"
        className={cn("inline-block size-3", SHAPE.ai)}
      />
      <span className="mr-1 tabular">
        AI {at > 0 && at <= total ? `${at}/${total}` : total}
      </span>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label="Previous AI comment"
        title="Previous AI comment"
        onClick={() => go(-1)}
      >
        <ChevronUpIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label="Next AI comment"
        title="Next AI comment"
        onClick={() => go(1)}
      >
        <ChevronDownIcon aria-hidden="true" />
      </Button>
      <span className="sr-only" role="status">
        {message}
      </span>
    </div>
  );
}
