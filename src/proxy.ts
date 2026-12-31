import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { session } from "@/lib/desktop/bridge";
import { isLoopbackHost } from "@/lib/loopback";

const digest = (text: string) => createHash("sha256").update(text).digest();

// In the desktop app any account or program on the machine could reach the port, so every request must
// carry the value the shell made for this start (specs/014-desktop-app/contracts/desktop-shell.md).
function fromOurWindow(request: NextRequest): boolean {
  const expected = session();
  if (!expected) return true;
  const given = request.headers.get("x-sanctum-session") ?? "";
  return timingSafeEqual(digest(given), digest(expected));
}

// Refuses any request whose Host header is not 127.0.0.1 or localhost (research R9). Server
// actions keep Next's own Origin/Host comparison; this closes DNS rebinding, where Origin and
// Host both name the attacker's domain.
export function proxy(request: NextRequest) {
  if (isLoopbackHost(request.headers.get("host")) && fromOurWindow(request))
    return NextResponse.next();
  return new NextResponse("Misdirected request", { status: 421 });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
