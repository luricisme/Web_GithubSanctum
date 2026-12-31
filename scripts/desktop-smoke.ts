// Installs, starts, breaks, updates and removes the real installer made by desktop:build
// (specs/014-desktop-app/contracts/packaging.md). It uses the account's real installation places,
// so it stops when the app or its files are already there and removes everything it made.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { freePort } from "../desktop/postgres";
import { SAMPLE_NOW } from "../src/lib/inbox/sample-data";
import { startFixtureServer } from "../tests/support/github-fixture-server";
import { buildSampleFixtures } from "../tests/support/seed-from-sample";

const dist = resolve(import.meta.dirname, "..", "dist");
const local = process.env.LOCALAPPDATA ?? "";
const installed = join(local, "Programs", "GithubSanctum");
const home = join(local, "GithubSanctum");
const locationFile = join(home, "location.txt");
const app = join(installed, "GithubSanctum.exe");
const uninstallerName = "Uninstall GithubSanctum.exe";
/** Made up; the app sends it only to the local stand-in for GitHub below. */
const GITHUB_KEY = "fixture-key-github";
const FIRST_PAGE = "Enter your keys";
const INBOX = "Pull requests";
let githubPort = 0;

const inTheWay = [
  installed,
  locationFile,
  join(home, "electron"),
  join(home, "data"),
].filter((path) => existsSync(path));
if (inTheWay.length > 0) {
  console.error(`Already on this computer, so nothing was run: ${inTheWay}`);
  process.exit(1);
}

const temporary = mkdtempSync(join(tmpdir(), "sanctum-smoke-"));
const first = join(temporary, "a folder with spaces", "data");
const second = join(temporary, "second", "data");

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

function check(what: string, passed: boolean, detail: unknown = "") {
  if (!passed) throw new Error(`${what}: ${String(detail)}`);
  console.log(`ok  ${what}`);
}

async function timed<T>(what: string, work: () => Promise<T> | T): Promise<T> {
  const started = Date.now();
  const result = await work();
  console.log(`    ${what}: ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return result;
}

const files = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter((name) => name !== uninstallerName)
    .sort();

/** NSIS wants its switches exactly like this, so Node must not add quotes of its own. */
const execute = (file: string, args: string[]) =>
  spawnSync(file, args, {
    windowsVerbatimArguments: true,
    argv0: `"${file}"`,
    timeout: 300_000,
  });

function setup(dataFolder?: string) {
  const name = readdirSync(dist).find((n) => /-Setup-.*\.exe$/.test(n));
  if (!name) throw new Error("No installer in dist/. Run desktop:build first.");
  const args = dataFolder ? ["/S", `/DATADIR="${dataFolder}"`] : ["/S"];
  return execute(join(dist, name), args);
}

function install(dataFolder?: string) {
  const { status, error } = setup(dataFolder);
  check("the installer ends with 0", status === 0, error ?? status);
  const missing = files(join(dist, "win-unpacked")).filter(
    (name) => !existsSync(join(installed, name)),
  );
  check("every packed file is installed", missing.length === 0, missing);
}

/** From a copy, as the installer does it: only then does the command wait for the end. */
function uninstall() {
  const copy = join(temporary, "uninstall.exe");
  copyFileSync(join(installed, uninstallerName), copy);
  const { status, error } = execute(copy, [
    "/S",
    "/currentuser",
    `_?=${installed}`,
  ]);
  check("the uninstaller ends with 0", status === 0, error ?? status);
  check("the app's folder is gone", !existsSync(installed));
}

function running(): string[] {
  const out = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:SANCTUM_DIR, 'OrdinalIgnoreCase') } | ForEach-Object { $_.Name }",
    ],
    {
      env: { ...process.env, SANCTUM_DIR: `${installed}\\` },
      encoding: "utf8",
    },
  );
  return out.split(/\r?\n/).filter(Boolean);
}

/**
 * Starts the app, waits for the page with this heading, which needs the shell, the server and the
 * database, and does `work` there. Returns how long the page took.
 */
async function start(heading: string, work?: (window: Page) => Promise<void>) {
  const started = Date.now();
  // Not Playwright's own Electron support: its debugger keeps the main process from ending.
  const port = await freePort();
  spawn(app, [`--remote-debugging-port=${port}`], {
    stdio: "ignore",
    env: {
      ...process.env,
      GITHUB_API_BASE_URL: `http://127.0.0.1:${githubPort}`,
    },
  });
  const deadline = Date.now() + 90_000;
  let browser: Browser | undefined;
  while (!browser) {
    if (Date.now() > deadline) throw new Error("The app shows no window.");
    await pause(100);
    browser = await chromium
      .connectOverCDP(`http://127.0.0.1:${port}`)
      .catch(() => undefined);
  }
  const [context] = browser.contexts();
  const window = context.pages()[0] ?? (await context.waitForEvent("page"));
  await window
    .getByRole("heading", { name: heading, level: 1 })
    .waitFor({ timeout: 90_000 });
  const took = Date.now() - started;
  await work?.(window);
  await browser.close(); // only the connection
  return took;
}

async function enterGithubKey(window: Page) {
  await window.getByLabel("GitHub token").fill(GITHUB_KEY);
  await window.getByRole("button", { name: "Save GitHub" }).click();
  await window.getByText("Connected as alex-rivera.").waitFor();
  await window.getByRole("button", { name: "Go to the inbox" }).click();
  await window.getByRole("heading", { name: INBOX, level: 1 }).waitFor();
}

async function seeConnection(window: Page) {
  await window.goto(new URL("/setup/connections", window.url()).href);
  await window.getByText("Connected as alex-rivera", { exact: true }).waitFor();
  check("the saved GitHub key is in use", true);
}

async function removeGithubKey(window: Page) {
  await seeConnection(window);
  await window.getByRole("button", { name: "Remove the GitHub key" }).click();
  await window.getByRole("button", { name: "Remove GitHub" }).click();
  await window.getByText("The GitHub key was removed.").waitFor();
}

async function seeNoConnection(window: Page) {
  await window.goto(new URL("/setup/connections", window.url()).href);
  await window.getByLabel("GitHub token").waitFor();
  check("a removed GitHub key does not come back", true);
}

/** The key must be readable in no file of the data folder: keys, database, logs. */
function checkKeyIsHidden(dataFolder: string) {
  const found = files(dataFolder).filter((name) =>
    readFileSync(join(dataFolder, name)).includes(GITHUB_KEY),
  );
  check("the key is in no file as plain text", found.length === 0, found);
}

function quit() {
  const { status } = spawnSync(app, ["--quit"], { timeout: 90_000 });
  check("--quit ends with 0", status === 0, status);
  check("no process of the app is left", running().length === 0, running());
}

const wasShutDown = (dataFolder: string) =>
  /database system is shut down\s*$/.test(
    readFileSync(join(dataFolder, "logs", "postgres.log"), "utf8"),
  );

async function main() {
  const refused = setup(join(temporary, "Nguyễn Văn Đức"));
  check("a folder with accented letters is refused", refused.status === 2);
  check("and nothing is installed", !existsSync(installed));

  await timed("first installation", () => install(first));
  check(
    "location.txt names the chosen folder",
    readFileSync(locationFile, "utf16le").replace("\uFEFF", "").trim() ===
      first,
  );

  await timed("first start", () => start(FIRST_PAGE, enterGithubKey));
  quit();
  checkKeyIsHidden(first);
  check("PostgreSQL was shut down properly", wasShutDown(first));

  const took = await start(INBOX, seeConnection);
  check("a later start takes under 10 s", took < 10_000, `${took} ms`);

  await timed("removal while the app is running", uninstall);
  check("PostgreSQL was shut down properly", wasShutDown(first));
  check("the data is kept", existsSync(join(first, "pgdata", "PG_VERSION")));

  // The kept folder wins over /DATADIR=.
  await timed("installation over kept data", () => install(second));
  await start(INBOX, removeGithubKey);
  check("the kept data is used", !existsSync(second));
  quit();
  await start(INBOX, seeNoConnection);
  quit();

  rmSync(join(installed, "ffmpeg.dll"));
  await timed("installation over a damaged app", () => install());

  renameSync(first, `${first}.away`);
  const waiting = spawn(app, { stdio: "ignore" });
  await pause(8_000);
  check("without its data folder the app waits", waiting.exitCode === null);
  check("and starts no database", !running().includes("postgres.exe"));
  check("and creates no folder", !existsSync(first));
  await timed("installation with a new data folder, app running", () =>
    install(second),
  );
  await start(FIRST_PAGE);
  check("a new database is there", existsSync(join(second, "pgdata")));
  quit();
  uninstall();
  check(
    "the default data folder is untouched",
    !existsSync(join(home, "data")),
  );
}

function cleanUp() {
  if (existsSync(app)) spawnSync(app, ["--quit"], { timeout: 90_000 });
  if (existsSync(join(installed, uninstallerName)))
    try {
      uninstall();
    } catch (error) {
      console.error(error);
    }
  rmSync(locationFile, { force: true });
  for (const folder of [join(home, "electron"), temporary])
    rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

startFixtureServer({
  port: 0,
  fixtures: buildSampleFixtures(new Date(SAMPLE_NOW)),
})
  .then(async (github) => {
    githubPort = (github.server.address() as AddressInfo).port;
    await main();
  })
  .then(() => console.log("Desktop smoke test passed."))
  .catch((error) => {
    console.error(error);
    for (const folder of [first, second])
      try {
        console.error(readFileSync(join(folder, "logs", "app.log"), "utf8"));
      } catch {
        // The app never came that far.
      }
    process.exitCode = 1;
  })
  .finally(cleanUp)
  .finally(() => process.exit()); // the stand-in for GitHub still listens
