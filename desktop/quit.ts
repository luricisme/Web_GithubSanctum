// Stopping the app (contracts/desktop-shell.md, "Closing and quitting" and "Quit from outside").

/** Runs the stops one after the other, once, whoever asks. One that fails does not keep the rest. */
export function createStop(
  stops: (() => Promise<void>)[],
  onError: (error: unknown) => void,
): () => Promise<void> {
  let running: Promise<void> | undefined;
  return () =>
    (running ??= (async () => {
      for (const stop of stops) await stop().catch(onError);
    })());
}

const LIMIT_MS = 60_000;
const PAUSE_MS = 500;

/**
 * `--quit`, called by the installer and the uninstaller. `takeLock` asks the running copy to quit
 * and succeeds once that copy has ended, so holding the lock proves that nothing runs any more.
 */
export async function quitFromOutside(steps: {
  takeLock(): boolean;
  stopLeftoverDatabase(): Promise<void>;
  pause(ms: number): Promise<void>;
}): Promise<0 | 1> {
  for (let waited = 0; !steps.takeLock(); waited += PAUSE_MS) {
    if (waited >= LIMIT_MS) return 1;
    await steps.pause(PAUSE_MS);
  }
  await steps.stopLeftoverDatabase();
  return 0;
}
