// The start order of contracts/desktop-shell.md, kept apart from Electron so it can be tested.

/** A failure whose message is a sentence for the user. */
export class StartError extends Error {}

export type StartSteps = {
  /** Undefined when the user chose to quit instead of naming a folder. */
  dataFolder(): Promise<string | undefined>;
  restrictAccess(folder: string): Promise<void>;
  readKeys(folder: string): Promise<void>;
  stopLeftoverDatabase(folder: string): Promise<void>;
  startDatabase(folder: string): Promise<string>;
  startServer(folder: string, databaseUrl: string): Promise<string>;
  openWindow(origin: string): Promise<void>;
  /** Stops whatever is running, in the right order. */
  stop(): Promise<void>;
  showError(sentence: string, error: unknown): Promise<void>;
};

/** True when the window is open. On a failure everything started is stopped and one message is shown. */
export async function startApp(steps: StartSteps): Promise<boolean> {
  try {
    const folder = await steps.dataFolder();
    if (!folder) return false;
    await steps.restrictAccess(folder);
    await steps.readKeys(folder);
    await steps.stopLeftoverDatabase(folder);
    const databaseUrl = await steps.startDatabase(folder);
    const origin = await steps.startServer(folder, databaseUrl);
    await steps.openWindow(origin);
    return true;
  } catch (error) {
    await steps.stop();
    await steps.showError(
      error instanceof StartError
        ? error.message
        : "GithubSanctum could not start.",
      error,
    );
    return false;
  }
}
