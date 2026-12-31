"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Inbox is the current page on the inbox, on a pull request and on the closed drafts (they are all
// reached from it); Activity on the log; Setup on any Setup page; none of them on the first-start screen. The current link is marked for assistive technology,
// underlined and filled, so the colour is never the only cue.
const LINKS = [
  {
    href: "/",
    label: "Inbox",
    on: (p: string) => !/^\/(setup|activity|welcome)/.test(p),
  },
  {
    href: "/activity",
    label: "Activity",
    on: (p: string) => p.startsWith("/activity"),
  },
  { href: "/setup", label: "Setup", on: (p: string) => p.startsWith("/setup") },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <ul className="m-0 flex list-none items-center gap-1 p-0">
      {LINKS.map(({ href, label, on }) => {
        const here = on(path);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={here ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-control px-3 text-base font-medium text-ink hover:bg-paper-2",
                here && "bg-paper-2 underline underline-offset-4",
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
