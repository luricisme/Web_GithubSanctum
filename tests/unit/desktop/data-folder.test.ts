import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
  accessCommand,
  findDataFolder,
  holdsData,
  isPlainPath,
  writeLocation,
} from "../../../desktop/data-folder";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sanctum-home-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

it("names the default folder when nothing was chosen, and creates nothing", async () => {
  const folder = join(home, "data");
  expect(await findDataFolder(home)).toEqual({ folder, missing: false });
  expect(existsSync(folder)).toBe(false);
});

it("reads the installer's file: UTF-16LE with a byte order mark and a line end", async () => {
  const folder = join(home, "Dữ liệu", "Nguyễn Văn Đức");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(home, "location.txt"),
    Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(`${folder}\r\n`, "utf16le"),
    ]),
  );
  expect(await findDataFolder(home)).toEqual({ folder, missing: false });
});

it("writes what it and the installer can read", async () => {
  const folder = join(home, "Dữ liệu");
  mkdirSync(folder);
  await writeLocation(home, folder);
  expect([...readFileSync(join(home, "location.txt")).subarray(0, 2)]).toEqual([
    0xff, 0xfe,
  ]);
  expect((await findDataFolder(home)).folder).toBe(folder);
});

it("reports a chosen folder that is gone and creates nothing in its place", async () => {
  const folder = join(home, "gone");
  await writeLocation(home, folder);
  expect(await findDataFolder(home)).toEqual({ folder, missing: true });
  expect(existsSync(folder)).toBe(false);
  expect(existsSync(join(home, "data"))).toBe(false);
});

it("knows a folder with data of this app", () => {
  expect(holdsData(home)).toBe(false);
  mkdirSync(join(home, "pgdata"));
  expect(holdsData(home)).toBe(false);
  writeFileSync(join(home, "pgdata", "PG_VERSION"), "17\n");
  expect(holdsData(home)).toBe(true);
});

it("takes only paths the PostgreSQL programs can open", () => {
  expect(isPlainPath("D:\\My data\\GithubSanctum (1)")).toBe(true);
  for (const path of ["D:\\Dữ liệu", "C:\\Users\\José\\data", "D:\\Đức", ""])
    expect(isPlainPath(path)).toBe(false);
});

it("gives access to this account and SYSTEM only, as separate arguments", () => {
  const { file, args } = accessCommand("D:\\My & data", "S-1-5-21-1-2-3-1001");
  expect(file).toMatch(/^[A-Za-z]:\\.*\\System32\\icacls\.exe$/);
  expect(args).toEqual([
    "D:\\My & data",
    "/inheritance:r",
    "/grant:r",
    "*S-1-5-21-1-2-3-1001:(OI)(CI)F",
    "*S-1-5-18:(OI)(CI)F",
  ]);
});
