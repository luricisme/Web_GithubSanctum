import { connection } from "next/server";
import { SchedulePanel } from "@/components/sections/setup/SchedulePanel";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { logSafe } from "@/server/log";
import { loadSchedulePage } from "@/server/settings/schedule";

// Reads the stored settings per request and sends the real section in its first HTML, like the
// inbox (a blocking route).
export const instant = false;

export default async function SchedulePage() {
  await connection();
  let page: Awaited<ReturnType<typeof loadSchedulePage>> | null = null;
  try {
    page = await loadSchedulePage();
  } catch (error) {
    // With the database down the page explains how to start it instead of failing.
    logSafe("the schedule could not be loaded", error);
  }
  return page ? <SchedulePanel page={page} /> : <ServiceDownHelp />;
}
