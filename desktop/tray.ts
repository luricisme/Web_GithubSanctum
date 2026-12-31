import { app, Menu, Notification, Tray } from "electron";

// The notification area and the notifications (contracts/desktop-shell.md, "Closing and quitting").

/** The caller keeps the answer: an icon nobody refers to disappears. */
export async function createTray(actions: {
  open(): void;
  quit(): void;
}): Promise<Tray> {
  // The program's own icon, so there is only one to change.
  const tray = new Tray(
    await app.getFileIcon(process.execPath, { size: "small" }),
  );
  tray.setToolTip("GithubSanctum");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open", click: actions.open },
      { label: "Quit", click: actions.quit },
    ]),
  );
  tray.on("click", actions.open);
  return tray;
}

// Kept, because a click on a notification nobody refers to is lost.
let latest: Notification | undefined;

export function notify(
  title: string,
  lines: string[],
  onClick: () => void,
): Promise<"shown" | "failed"> {
  return new Promise((done) => {
    if (!Notification.isSupported()) return done("failed");
    latest = new Notification({ title, body: lines.join("\n") });
    latest.on("show", () => done("shown"));
    latest.on("failed", () => done("failed"));
    latest.on("click", onClick);
    latest.show();
  });
}
