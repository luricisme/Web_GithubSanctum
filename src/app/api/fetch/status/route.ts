import { connection, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { fetchRuns } from "@/server/db/schema";
import { logSafe } from "@/server/log";

// Read-only status for the Refresh button to poll (contracts/inbox-data-and-states.md): exactly
// these five fields, nothing about the run's insides, no counts, no names. `connection()` makes
// the handler request-time, so a build can never bake a database answer into it.
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  try {
    const [latest] = await getDb()
      .select()
      .from(fetchRuns)
      .orderBy(desc(fetchRuns.id))
      .limit(1);
    return NextResponse.json(
      {
        running: latest?.status === "running",
        lastFinishedAt: latest?.finishedAt?.toISOString() ?? null,
        status: latest?.status ?? null,
        errorCode: latest?.errorCode ?? null,
        retryAt: latest?.retryAt?.toISOString() ?? null,
      },
      { headers },
    );
  } catch (error) {
    logSafe("fetch status unavailable", error);
    return NextResponse.json(
      {
        running: false,
        lastFinishedAt: null,
        status: null,
        errorCode: "database_unavailable",
        retryAt: null,
      },
      { status: 503, headers },
    );
  }
}
