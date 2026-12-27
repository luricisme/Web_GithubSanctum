import { connection } from "next/server";
import { DefaultsPanel } from "@/components/sections/setup/DefaultsPanel";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { logSafe } from "@/server/log";
import { loadDefaultsPage } from "@/server/settings/languages";

// Reads the stored settings per request, like the other Setup sections (a blocking route).
export const instant = false;

export default async function DefaultsPage() {
  await connection();
  const page = await loadDefaultsPage().catch((error) => {
    logSafe("the defaults could not be loaded", error);
    return null;
  });
  return page ? <DefaultsPanel page={page} /> : <ServiceDownHelp />;
}
