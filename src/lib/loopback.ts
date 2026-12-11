// The app listens on loopback only (FR-032). A request whose Host header is anything else, for
// example a hostile site whose name resolves to 127.0.0.1 (DNS rebinding), is refused.
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i;

export function isLoopbackHost(host: string | null | undefined): boolean {
  return typeof host === "string" && LOOPBACK_HOST.test(host);
}
