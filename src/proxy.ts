import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isLoopbackHost } from "@/lib/loopback";

// Refuses any request whose Host header is not 127.0.0.1 or localhost (research R9). Server
// actions keep Next's own Origin/Host comparison; this closes DNS rebinding, where Origin and
// Host both name the attacker's domain.
export function proxy(request: NextRequest) {
  if (isLoopbackHost(request.headers.get("host"))) return NextResponse.next();
  return new NextResponse("Misdirected request", { status: 421 });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
