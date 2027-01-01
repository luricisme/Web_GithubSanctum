"use client";

import type { ReactNode } from "react";

// A link in the file list to a file's section. A closed <details> is not opened by a fragment link,
// so the section is opened first and the browser then scrolls to it.
// The name is cut with an ellipsis on one line here; the full path is the tooltip and in the file's own
// summary below, where it wraps. `CurrentFile` sets aria-current on the file in view.
export function FileLink({
  href,
  title,
  children,
}: {
  href: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      title={title}
      className="flex h-8 min-w-0 items-center gap-2 rounded-control px-1 text-ink hover:bg-paper-3 aria-[current=true]:bg-paper-3 aria-[current=true]:font-medium aria-[current=true]:shadow-soft"
      onClick={() => {
        const target = document.getElementById(href.slice(1));
        if (target instanceof HTMLDetailsElement) target.open = true;
      }}
    >
      {children}
    </a>
  );
}
