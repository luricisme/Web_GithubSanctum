import Link from "next/link";
import { SetupContent } from "@/components/sections/setup/SetupContent";
import { SetupNav } from "@/components/sections/setup/SetupNav";
import { SETUP_SECTIONS } from "@/lib/settings/sections";

export default function SetupLayout({ children }: LayoutProps<"/setup">) {
  return (
    <div className="mx-auto grid w-full max-w-(--container) gap-4 px-4 py-4 md:grid-cols-[14rem_1fr] md:gap-8 md:px-6 lg:px-8">
      <aside className="flex flex-col gap-3 rounded-card bw-hair border-rule bg-paper-2 p-3 md:self-start">
        <Link
          href="/"
          className="w-fit text-sm text-ink-2 underline underline-offset-4"
        >
          Back to inbox
        </Link>
        <SetupNav sections={SETUP_SECTIONS} />
      </aside>
      <main className="min-w-0">
        <SetupContent>{children}</SetupContent>
      </main>
    </div>
  );
}
