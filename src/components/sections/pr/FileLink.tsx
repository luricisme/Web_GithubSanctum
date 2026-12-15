"use client";

import type { ReactNode } from "react";

// A link in the file list to a file's section. A closed <details> is not opened by a fragment link,
// so the section is opened first and the browser then scrolls to it.
// The path is cut with an ellipsis on one line here; the full path is in the link and in the file's
// own summary below, where it wraps.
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
      className="block truncate font-mono text-ink underline hover:text-ink-2"
      onClick={() => {
        const target = document.getElementById(href.slice(1));
        if (target instanceof HTMLDetailsElement) target.open = true;
      }}
    >
      {children}
    </a>
  );
}
