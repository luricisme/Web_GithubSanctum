// Starts the background service (the scheduler) in the one Node process that is also the app
// (specs/003-github-connection-inbox/contracts/background-service.md, "Process model").
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.SANCTUM_BACKGROUND === "off") return;
  const { startBackground } = await import("@/server/background");
  startBackground();
}
