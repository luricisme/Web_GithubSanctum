import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { logSafe } from "@/server/log";
import { readResolveStatus } from "@/server/resolve/status";

// The status of one resolve run, for the run panel to poll (specs/009-resolve-comments-flow/
// contracts/actions-and-status.md). Read-only and local; the `proxy` already refuses a non-loopback Host.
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
    const status = await readResolveStatus(id.data);
    if (!status)
      return NextResponse.json(
        { error: "not_found" },
        { status: 404, headers },
      );
    return NextResponse.json(status, { headers });
  } catch (error) {
    logSafe("a resolve run status could not be read", error);
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers },
    );
  }
}
