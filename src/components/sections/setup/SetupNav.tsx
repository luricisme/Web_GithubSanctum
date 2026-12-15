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
                  "block rounded-control px-3 py-2 text-sm text-ink-2 hover:bg-paper-3",
                  current &&
                    "bg-paper-3 font-medium text-ink underline underline-offset-4 shadow-soft",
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
