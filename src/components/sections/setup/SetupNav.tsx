"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SetupSection } from "@/lib/settings/sections";
import { cn } from "@/lib/utils";

// The side navigation of the Setup page. At narrow widths it becomes a horizontal list above the
// content; the current section carries aria-current and a visible bar, not colour alone.
export function SetupNav({ sections }: { sections: SetupSection[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Setup sections">
      <ul className="m-0 flex list-none flex-row flex-wrap gap-x-4 gap-y-1 p-0 md:flex-col md:gap-x-0">
        {sections.map((section) => {
          const current =
            pathname === section.href ||
            pathname.startsWith(`${section.href}/`);
          return (
            <li key={section.href}>
              <Link
                href={section.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "block bw-b-bar border-transparent py-1 text-sm text-ink-2 md:bw-b-hair md:bw-l-bar md:border-b-transparent md:py-2 md:pl-3",
                  current && "border-ink font-medium text-ink",
                )}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
