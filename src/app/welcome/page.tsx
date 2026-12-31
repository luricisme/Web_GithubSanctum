import type { ReactNode } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { KeyForm } from "@/components/sections/keys/KeyForm";
import { SetupContent } from "@/components/sections/setup/SetupContent";
import { Button } from "@/components/ui/button";
import { isDesktop } from "@/lib/desktop/bridge";
import { savedKeys } from "@/lib/env";
import { finishWelcome } from "./actions";

export const metadata: Metadata = { title: "Welcome - GithubSanctum" };
export const instant = false;

function Service({
  title,
  need,
  children,
}: {
  title: string;
  need: string;
  children: ReactNode;
}) {
  const id = `welcome-${title.toLowerCase()}`;
  return (
    <section
      aria-labelledby={id}
      className="grid gap-3 bw-b-hair py-6 sm:grid-cols-[10rem_1fr] sm:gap-4"
    >
      <header className="flex flex-col gap-1">
        <h2 id={id} className="m-0 text-base font-bold">
          {title}
        </h2>
        <p className="m-0 text-sm text-ink-2">{need}</p>
      </header>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// The first-start screen of the desktop app (specs/014-desktop-app/contracts/keys-ui.md, "Pages").
export default async function WelcomePage() {
  await connection();
  if (!isDesktop()) redirect("/");
  const saved = savedKeys();
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6">
      <SetupContent>
        <header className="flex flex-col gap-2 pb-6">
          <h1 className="m-0 text-2xl font-bold">Enter your keys</h1>
          <p className="m-0 text-sm text-ink-2">
            They stay on this computer, encrypted for your Windows account, and
            go only to the service they belong to. You can change them later in
            Setup.
          </p>
        </header>
        <div className="bw-t-hair border-rule">
          <Service title="GitHub" need="Needed for the inbox">
            <KeyForm service="github" saved={saved.github} />
          </Service>
          <Service title="Jira" need="Optional">
            <KeyForm service="jira" saved={saved.jira} />
          </Service>
          <Service title="Zephyr" need="Optional, needs Jira">
            {saved.jira ? (
              <KeyForm service="zephyr" saved={saved.zephyr} />
            ) : (
              <p className="m-0 text-sm text-ink-2">
                Zephyr adds test steps to Jira issues, so save Jira first.
              </p>
            )}
          </Service>
        </div>
        <form action={finishWelcome} className="pt-6">
          <Button type="submit" variant={saved.github ? "default" : "outline"}>
            {saved.github ? "Go to the inbox" : "Skip for now"}
          </Button>
        </form>
      </SetupContent>
    </main>
  );
}
