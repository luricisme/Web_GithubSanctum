import { connection } from "next/server";
import { ModelsPanel } from "@/components/sections/setup/models/ModelsPanel";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { timeWords } from "@/lib/pr/time";
import { now } from "@/server/clock";
import { logSafe } from "@/server/log";
import { loadModelSettings } from "@/server/models/store";

// Sends the stored choices and the last list in its first HTML; the read of Copilot CLI starts in
// the browser afterwards, so its few seconds never block the page.
export const instant = false;

export default async function ModelsPage() {
  await connection();
  let settings: Awaited<ReturnType<typeof loadModelSettings>> | null = null;
  try {
    settings = await loadModelSettings();
  } catch (error) {
    logSafe("the model settings could not be loaded", error);
  }
  if (!settings)
    return <ServiceDownHelp title="Models" subject="your model choices" />;
  const readAgo = settings.listedAt
    ? timeWords(settings.listedAt, now()).relative
    : null;
  return (
    <section aria-labelledby="models-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="models-title" className="m-0 text-2xl font-bold">
          Models
        </h1>
        <p className="m-0 text-sm text-ink-2">
          The models your Copilot CLI offers. Tick the ones the run panel may
          use and choose a default for Review and for Resolve. Reading the list
          sends no prompt and uses no premium request.
        </p>
      </header>
      <ModelsPanel initial={settings} readAgo={readAgo} />
    </section>
  );
}
