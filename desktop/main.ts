import {
  app,
  dialog,
  safeStorage,
  shell,
  type BrowserWindow,
  type Tray,
} from "electron";
import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  keySetSchema,
  NO_KEYS,
  type KeySet,
  type Reply,
  type Request,
  type SaveKeys,
} from "@/lib/desktop/messages";
import { appId } from "./builder.json";
import {
  findDataFolder,
  holdsData,
  homeFolder,
  isPlainPath,
  restrictAccess,
  writeLocation,
} from "./data-folder";
import { readKeys, writeKeys, type Encryption } from "./keys";
import { createLog } from "./log";
import {
  isFirstStart,
  startPostgres,
  stopPostgres,
  stopPostgresNow,
  type PostgresFiles,
} from "./postgres";
import { createQuit, createStop, quitFromOutside } from "./quit";
import { startServer, type Server } from "./server";
import { startApp, StartError } from "./start";
import { createTray, notify } from "./tray";
import { createWindow, openApp, openPage, showWindow } from "./window";

// The desktop shell (specs/014-desktop-app/contracts/desktop-shell.md).

const home = homeFolder();
// Fixed, not in the data folder: the single-instance lock lives here and is needed first.
app.setPath("userData", join(home, "electron"));
// The name the installer gives the Start menu entry; Windows shows no notification without it.
app.setAppUserModelId(appId);

// The server, PostgreSQL and the migrations: beside the packaged app, or in the build's staging folder.
const resources = app.isPackaged
  ? process.resourcesPath
  : join(__dirname, "..", "..", "dist", "stage", "resources");
const postgresFiles = (dataFolder: string): PostgresFiles => ({
  programs: join(resources, "pg", "bin"),
  migrations: join(resources, "drizzle"),
  dataFolder,
});

const encryption: Encryption = {
  available: () => safeStorage.isAsyncEncryptionAvailable(),
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
};

const sessionValue = randomBytes(32).toString("hex");
let dataFolder: string | undefined;
let keys: KeySet = NO_KEYS;
let databasePassword = "";
let firstPage = "/";
let server: Server | undefined;
let origin: string | undefined;
let window: BrowserWindow | undefined;
let tray: Tray | undefined;
/** Started at sign-in: the window stays hidden, and the app is not opened in it, until it is asked for. */
let background = process.argv.includes("--background");
let opened = false;
/** Resolves when a message box opens; a new one for each. */
let question = Promise.withResolvers<void>();

let log: (text: string) => void = console.error;
const secrets = () => [
  sessionValue,
  databasePassword,
  keys.github?.token ?? "",
  keys.jira?.apiToken ?? "",
  keys.zephyr?.accessKey ?? "",
  keys.zephyr?.secretKey ?? "",
];

async function ask(options: Electron.MessageBoxOptions): Promise<number> {
  question.resolve();
  try {
    return (
      await dialog.showMessageBox({
        title: "GithubSanctum",
        noLink: true,
        ...options,
      })
    ).response;
  } finally {
    question = Promise.withResolvers();
  }
}

async function limitAccess(folder: string) {
  await restrictAccess(folder).catch((error) => {
    log(String(error));
    throw new StartError(
      `Access to ${folder} could not be limited to your Windows account. The data folder must be on a drive that supports this (NTFS).`,
    );
  });
}

async function askForDataFolder(missing: string): Promise<string | undefined> {
  const choice = await ask({
    type: "warning",
    message: `The data folder was not found:\n${missing}`,
    detail:
      "If it is on a drive that is not connected, connect it and try again. If you moved it, choose where it is now. To start with a new folder, run the installer again.",
    buttons: ["Try again", "Choose folder...", "Quit"],
    defaultId: 0,
    cancelId: 2,
  });
  if (choice === 2) return undefined;
  if (choice === 1) {
    const { filePaths } = await dialog.showOpenDialog({
      title: "Where is the data folder now?",
      properties: ["openDirectory"],
    });
    const folder = filePaths[0];
    if (folder && holdsData(folder) && isPlainPath(folder)) {
      await limitAccess(folder);
      await writeLocation(home, folder);
    } else if (folder)
      await ask({
        type: "info",
        message: holdsData(folder)
          ? "The database cannot use a folder with accented letters in its path. Rename it or move it, then choose it again."
          : "This folder has no data of GithubSanctum.",
        detail: folder,
      });
  }
  return chosenDataFolder();
}

async function chosenDataFolder(): Promise<string | undefined> {
  const { folder, missing } = await findDataFolder(home);
  if (missing) return askForDataFolder(folder);
  await mkdir(folder, { recursive: true }); // the default one, when no installer ran
  dataFolder = folder;
  log = createLog(join(folder, "logs", "app.log"), secrets);
  log(`GithubSanctum ${app.getVersion()} starts`);
  return folder;
}

let saving: Promise<unknown> = Promise.resolve();

/** One after the other, so two saves cannot each write back what the other replaced. */
function saveKeys(save: SaveKeys): Promise<Reply<"saveKeys">> {
  const next = saving.then(async () => {
    if (!dataFolder) throw new Error("No data folder.");
    const changed = keySetSchema.parse({
      ...keys,
      [save.service]: save.value ?? undefined,
    });
    const result = await writeKeys(
      join(dataFolder, "keys.bin"),
      changed,
      encryption,
    );
    if (result.ok) keys = changed;
    return result;
  });
  saving = next.catch(() => {});
  return next;
}

async function answer(request: Request): Promise<unknown> {
  switch (request.type) {
    case "saveKeys":
      return saveKeys(request.save);
    case "openDataFolder":
      if (dataFolder) await shell.openPath(dataFolder);
      return null;
    case "notify":
      return notify(request.title, request.lines, () => void show("/"));
  }
}

const stop = createStop(
  [
    async () => server?.stop(),
    async () => {
      if (dataFolder) await stopPostgres(postgresFiles(dataFolder));
    },
  ],
  (error) => log(`Stopping: ${String(error)}`),
);

let starting: Promise<unknown> = Promise.resolve();

/** There once the user has answered `--quit` that the app must go on; `--quit` waits for it. */
const keptFile = join(app.getPath("userData"), "kept-running");

const quit = createQuit({
  // A start that asks something launches nothing more, and its answer may never come.
  started: () => Promise.race([starting, question.promise]),
  running: async () => (await server?.running()) ?? [],
  confirm: async (running) =>
    (await ask({
      type: "warning",
      message: "Quit while this is running?",
      detail: `${running.join("\n")}\n\nQuitting stops it before it is finished.`,
      buttons: ["Keep running", "Quit"],
      defaultId: 0,
      cancelId: 0,
    })) === 1,
  kept: () => writeFileSync(keptFile, ""),
  async stop() {
    await stop();
    log("GithubSanctum has stopped");
    tray?.destroy();
    app.exit(0);
  },
});

/** Shows the window with `page`, or with what it showed before. */
async function show(page?: string) {
  if (!window || window.isDestroyed()) return;
  background = false;
  const { webContents } = window;
  const wasHidden = !window.isVisible();
  showWindow(window);
  if (origin && !opened) await openFirst(page);
  else if (origin && page) await openPage(window, `${origin}${page}`);
  // The daily fetch may have run since the inbox was hidden.
  else if (wasHidden && webContents.getURL() === `${origin}/`)
    webContents.reload();
}

async function openFirst(page = firstPage) {
  if (!window || !origin) return;
  opened = true;
  await openApp(window, origin, page, sessionValue);
}

/** Closing only hides the window. The first time, a notification says so. */
function hide() {
  window?.hide();
  const told = join(app.getPath("userData"), "told-still-running");
  if (existsSync(told)) return;
  writeFileSync(told, "");
  void notify(
    "GithubSanctum is still running",
    ["Open or quit it from its icon in the notification area."],
    () => void show(),
  ).then((result) => log(`Notice about closing: ${result}`));
}

async function showError(sentence: string, error?: unknown) {
  for (let e = error; e; e = e instanceof Error ? e.cause : undefined)
    log(e instanceof Error ? (e.stack ?? String(e)) : String(e));
  if (window && !window.isDestroyed()) window.destroy();
  await ask({
    type: "error",
    message: sentence,
    detail: dataFolder
      ? `Details are in ${join(dataFolder, "logs")}.`
      : String(error ?? ""),
    buttons: ["Quit"],
  });
}

async function run() {
  await app.whenReady();
  window = createWindow(background);
  window.on("close", (event) => {
    event.preventDefault();
    hide();
  });
  // Windows signs out or shuts down: no time for questions, or for anything that is not done at once.
  window.on("session-end", () => {
    if (dataFolder) stopPostgresNow(postgresFiles(dataFolder));
    void server?.stop(); // or its end would be reported as a failure
    log("GithubSanctum has stopped: the Windows session ends");
    app.exit(0);
  });
  tray = await createTray({ open: () => void show(), quit: () => void quit() });
  starting = startApp({
    dataFolder: chosenDataFolder,
    async restrictAccess(folder) {
      // Once, when the folder is new: doing it again would walk through the whole database.
      if (!existsSync(join(folder, "database-password")))
        await limitAccess(folder);
    },
    async readKeys(folder) {
      const saved = await readKeys(join(folder, "keys.bin"), encryption);
      keys = saved.keys;
      if (saved.unreadable)
        log("The saved keys cannot be read; they count as missing.");
    },
    stopLeftoverDatabase: (folder) => stopPostgres(postgresFiles(folder)),
    async startDatabase(folder) {
      const url = await startPostgres(postgresFiles(folder));
      databasePassword = new URL(url).password;
      if (await isFirstStart(url)) firstPage = "/welcome";
      return url;
    },
    async startServer(folder, databaseUrl) {
      server = await startServer({
        entry: join(__dirname, "server-entry.js"),
        folder: join(resources, "web"),
        init: {
          databaseUrl,
          keys,
          session: sessionValue,
          exePath: process.execPath,
          dataDir: folder,
        },
        answer,
        log,
        onUnexpectedExit: (code) =>
          void showError(
            "GithubSanctum stopped working and has to close. Start it again.",
            new Error(`The server ended with ${code}`),
          ).then(quit),
      });
      return server.origin;
    },
    async openWindow(at) {
      origin = at;
      if (!background) await openFirst();
    },
    stop,
    showError,
  });
  if (!(await starting)) app.exit(1);
}

if (process.argv.includes("--quit")) {
  // Chromium writes its key for `keys.bin` only 10 s after a first start, and this process would
  // write its own over it. The single-instance lock stays in `userData`.
  app.setPath("sessionData", join(app.getPath("userData"), "quit"));
  app.disableHardwareAcceleration();
  rmSync(keptFile, { force: true });
  void quitFromOutside({
    takeLock: () => app.requestSingleInstanceLock(),
    kept: () => existsSync(keptFile),
    async stopLeftoverDatabase() {
      const { folder, missing } = await findDataFolder(home);
      if (!missing) await stopPostgres(postgresFiles(folder));
    },
    pause: (ms) => new Promise((done) => setTimeout(done, ms)),
  }).then(
    (code) => app.exit(code),
    () => app.exit(1),
  );
} else if (!app.requestSingleInstanceLock()) {
  app.exit(0); // the running copy got `second-instance` and shows its window
} else {
  app.on("second-instance", (_event, argv) => {
    if (argv.includes("--quit")) void quit();
    else if (!argv.includes("--background")) void show();
  });
  app.on("before-quit", (event) => {
    event.preventDefault();
    void quit();
  });
  // Without this Electron quits by itself when the starting window makes room for an error message.
  app.on("window-all-closed", () => {});
  void run();
}
