import { BrowserWindow, Menu, session, shell } from "electron";
import { join } from "node:path";
import { decide } from "./navigation";

// The window (contracts/desktop-shell.md, "Window"). Page content gets no access to the computer.

/** Shows desktop/starting.html until `openApp` replaces it; in the background it stays hidden. */
export function createWindow(background: boolean): BrowserWindow {
  // Hidden until Alt is pressed; it carries the keys for copy, paste, reload and text size.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
    ]),
  );
  session.defaultSession.setPermissionRequestHandler((_page, _name, answer) =>
    answer(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);

  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 375,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (!background) window.once("ready-to-show", () => window.show());
  // Opening the app before this page is complete makes it fail, which does not matter.
  window.loadFile(join(__dirname, "starting.html")).catch(() => {});
  return window;
}

/** Loads the app. From here on the window stays on `origin` and every request carries `secret`. */
export async function openApp(
  window: BrowserWindow,
  origin: string,
  path: string,
  secret: string,
) {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: [`${origin}/*`] },
    ({ requestHeaders }, send) =>
      send({
        requestHeaders: { ...requestHeaders, "x-sanctum-session": secret },
      }),
  );
  const { webContents } = window;
  const guard = (event: { url: string; preventDefault(): void }) => {
    const decision = decide(event.url, origin);
    if (decision === "stay") return;
    event.preventDefault();
    if (decision === "browser") void shell.openExternal(event.url);
  };
  webContents.on("will-frame-navigate", guard);
  webContents.on("will-redirect", guard);
  webContents.setWindowOpenHandler(({ url }) => {
    const decision = decide(url, origin);
    if (decision === "stay") void window.loadURL(url);
    if (decision === "browser") void shell.openExternal(url);
    return { action: "deny" };
  });
  await openPage(window, `${origin}${path}`);
}

/** A page that is left before it is complete, by a click or a reload, is not a failure. */
export async function openPage(window: BrowserWindow, url: string) {
  await window.loadURL(url).catch((error) => {
    if (error?.code !== "ERR_ABORTED") throw error;
  });
}

export function showWindow(window: BrowserWindow | undefined) {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
