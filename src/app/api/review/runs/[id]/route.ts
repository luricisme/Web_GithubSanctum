import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { logSafe } from "@/server/log";
import { readRunStatus } from "@/server/review/status";

// The status of one review run, for the run panel to poll (specs/007-ai-review-line-comments/
// contracts/review-actions.md). Read-only and local; the `proxy` already refuses a non-loopback Host.
// Nothing from the model, GitHub or the machine is in the answer.
const headers = { "Cache-Control": "no-store" };
const idSchema = z.coerce.number().int().positive();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  const id = idSchema.safeParse((await context.params).id);
  if (!id.success)
    return NextResponse.json(
      { error: "invalid_input" },
      { status: 400, headers },
    );
  try {
    const status = await readRunStatus(id.data);
    if (!status)
      return NextResponse.json(
        { error: "not_found" },
        { status: 404, headers },
      );
    return NextResponse.json(status, { headers });
  } catch (error) {
    logSafe("a review run status could not be read", error);
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers },
    );
  }
}
