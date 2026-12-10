"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const NOTICE_MS = 6000;

type Notice = { id: number; text: string };

// A polite status message for actions that wait for a later feature. It never disables the
// control (a disabled button cannot be focused), makes no request, and clears itself on a timer
// that is cleaned up on unmount (research R7).
export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const counter = useRef(0);

  const notify = useCallback((what: string) => {
    counter.current += 1;
    setNotice({ id: counter.current, text: `Not available yet: ${what}.` });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return { notice, notify };
}

// Always mounted, so assistive technology hears a change. It floats over the page (fixed), so it
// takes no layout space and never shifts the list; when empty it is visually hidden.
export function NoticeStatus({ notice }: { notice: Notice | null }) {
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 max-w-sm">
      <p
        role="status"
        className={
          notice
            ? "rounded-control bw-bar border-ink bg-ink px-4 py-2 text-sm text-paper shadow-pop"
            : "sr-only"
        }
      >
        {notice ? <span key={notice.id}>{notice.text}</span> : null}
      </p>
    </div>
  );
}
