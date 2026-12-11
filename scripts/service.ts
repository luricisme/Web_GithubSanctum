// npm run service:install [-- --open-browser] | service:uninstall | service:status
// Registers (or removes) the start at Windows sign-in through the same module the Schedule switches
// use, so the command and its readback are the same in both places.
import {
  autostartSupported,
  getAutostart,
  setAutostart,
} from "../src/server/background/autostart";

const [command, ...flags] = process.argv.slice(2);

function say(text: string): void {
  console.log(text);
}

async function main(): Promise<number> {
  if (!autostartSupported()) {
    say(
      "Start at sign-in is only available on Windows, with the background service on.",
    );
    return 1;
  }

  if (command === "install") {
    const openBrowser = flags.includes("--open-browser");
    const result = await setAutostart(true, openBrowser);
    if (!result.ok) {
      say(result.message);
      return 1;
    }
    say(
      openBrowser
        ? "GithubSanctum will start in the background when you sign in, and open the inbox in your browser."
        : "GithubSanctum will start in the background when you sign in. No window opens.",
    );
    say("To undo it: npm run service:uninstall");
    return 0;
  }

  if (command === "uninstall") {
    const result = await setAutostart(false, false);
    if (!result.ok) {
      say(result.message);
      return 1;
    }
    say("GithubSanctum will no longer start when you sign in.");
    return 0;
  }

  if (command === "status") {
    const status = await getAutostart();
    if (status === "unsupported") return 1;
    say(
      status.enabled
        ? status.openBrowser
          ? "Start at sign-in is on, and it opens the inbox in your browser."
          : "Start at sign-in is on. No window opens."
        : "Start at sign-in is off.",
    );
    return 0;
  }

  say(
    "Use: service:install [--open-browser], service:uninstall or service:status.",
  );
  return 2;
}

main().then(
  (code) => process.exit(code),
  () => {
    say("Something went wrong. Check that you are on Windows and try again.");
    process.exit(1);
  },
);
