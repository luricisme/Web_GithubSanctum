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

/**
 * Quit, whoever asks: the notification area or `--quit`. What is running is named first, and when the
 * user keeps it running nothing is stopped and a later request asks again.
 */
export function createQuit(steps: {
  /** Resolves when a start that is under way has ended, so nothing it launches is left behind. */
  started(): Promise<unknown>;
  running(): Promise<string[]>;
  confirm(running: string[]): Promise<boolean>;
  kept(): void;
  stop(): Promise<void>;
}): () => Promise<void> {
  let asked = false;
  return async () => {
    if (asked) return;
    asked = true;
    await steps.started();
    const running = await steps.running();
    if (running.length > 0 && !(await steps.confirm(running))) {
      steps.kept();
      asked = false;
      return;
    }
    await steps.stop();
  };
}

const LIMIT_MS = 60_000;
const PAUSE_MS = 500;

/**
 * `--quit`, called by the installer and the uninstaller. `takeLock` asks the running copy to quit
 * and succeeds once that copy has ended, so holding the lock proves that nothing runs any more.
 * `kept` is true once the user has answered there that it must go on.
 */
export async function quitFromOutside(steps: {
  takeLock(): boolean;
  kept(): boolean;
  stopLeftoverDatabase(): Promise<void>;
  pause(ms: number): Promise<void>;
}): Promise<0 | 1> {
  for (let waited = 0; !steps.takeLock(); waited += PAUSE_MS) {
    if (waited >= LIMIT_MS) return 1;
    await steps.pause(PAUSE_MS);
    if (steps.kept()) return 1;
  }
  await steps.stopLeftoverDatabase();
  return 0;
}
