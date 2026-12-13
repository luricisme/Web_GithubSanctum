import { connection } from "next/server";
import { RuleSetsPanel } from "@/components/sections/setup/rules/RuleSetsPanel";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { logSafe } from "@/server/log";
import { loadRuleSetsPage } from "@/server/rules/page";

// Reads the stored rule sets per request and sends the real section in its first HTML, like the
// other Setup sections (a blocking route).
export const instant = false;

export default async function RuleSetsPage() {
  await connection();
  let page: Awaited<ReturnType<typeof loadRuleSetsPage>> | null = null;
  try {
    page = await loadRuleSetsPage();
  } catch (error) {
    logSafe("the rule sets could not be loaded", error);
  }
  return page ? (
    <RuleSetsPanel page={page} />
  ) : (
    <ServiceDownHelp title="Rule sets" subject="your rule sets" />
  );
}
