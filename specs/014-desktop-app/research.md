# Research: Desktop app

Decisions come from a throwaway trial on 2026-12-31 on one Windows 11 machine: release v0.1.0 built as a standalone server, Electron 45.8.3, PostgreSQL 17.12 from `@embedded-postgres/windows-x64`, electron-builder 26.18.0. The trial code is not kept.

## R1. PostgreSQL server, not PGlite

**Decision**: ship the real PostgreSQL 17 server.

**Rationale**: all nine migrations, the driver and the scheduler lock work unchanged. First start 13 to 15 s to create the cluster; later starts about 2 s.

**Alternatives**: PGlite 0.6.4 opens folders with Vietnamese names and needs no port, but it stopped at the first migration ("cannot insert multiple commands into a prepared statement"), is PostgreSQL 19, and one process owns the data, so the scheduler lock would have to change. SQLite means rewriting the schema.

## R2. Folder names with accented letters

**Finding**: as delivered, `initdb` fails when the data folder **or** the installation folder contains letters outside the Windows code page ("Nguyễn Văn Đức"). Spaces work.

**Decision** (user, 2026-12-31): such paths are not supported. The installer refuses a data folder with letters outside plain English, and stops when the account's own profile path has them; the app refuses one under "Choose folder". One simple rule, although some accents ("José") would work under some code pages.

**Alternative tried and dropped**: setting `activeCodePage` to UTF-8 in the manifest of `initdb.exe`, `pg_ctl.exe` and `postgres.exe` at build time made every case work. But the three files are signed by EnterpriseDB, and a changed file loses that signature, so a company rule that allows only signed programs would stop them. The PostgreSQL files are now shipped exactly as published.

## R3. C++ runtime

**Finding**: the PostgreSQL package needs `vcruntime140.dll` and `msvcp140.dll` and does not contain them. A developer machine has them; a clean one may not.

**Decision**: put them next to `postgres.exe`. **Not proven**: no clean machine was available, so this stays a manual check (quickstart).

## R4. Backup without `pg_dump`

**Finding**: the package has only `initdb`, `pg_ctl` and `postgres`.

**Decision**: copy the `pgdata` folder while the database is stopped, only when a migration is due. Restoring is putting the folder back.

**Alternative**: shipping `pg_dump` from another source, a second set of binaries to keep in step.

## R5. Import of v0.1.0 data

**Decision**: a dump made with `pg_dump --inserts`, run through the existing driver in one transaction after removing the `\restrict` and `\unrestrict` lines `pg_dump` adds. Tested with made-up data: tables, migration history, multi-line Vietnamese text and id sequences arrived intact. The dump clears `search_path`, so the app must reconnect afterwards.

**Alternative**: the existing `npm run db:backup` format uses `COPY`, which needs `psql`.

## R6. Keys

**Decision**: Electron `safeStorage`, in the shell, passed to the server by message (contracts/desktop-shell.md). In the trial a value was read back after restarts and not found in readable form in the file.

**Note**: Electron 45 marks the synchronous `safeStorage` calls as deprecated; use the asynchronous ones.

**Not covered by the trial**: the message bridge into the Next.js server. Settled later, see R11.

**Database password**: in a file of its own, not in the encrypted key file. Rejected: encrypting it with the keys and resetting it when they cannot be read, because the reset opens the database without a password for a moment, or needs PostgreSQL's single-user mode, which refuses to run for an administrator account.

## R7. Process handling

| Case | Result |
|---|---|
| Quit | PostgreSQL stopped in 0.2 to 2 s, no process left |
| Shell killed | PostgreSQL and children stayed. The next start stopped them, then opened with all data |
| Second copy | Refused |
| Data folder limited to user and SYSTEM | Cluster creation and start work |

**Finding**: the machine also runs a PostgreSQL service of its own. The app must act only on its own data folder, never on processes by name.

**Finding**: starting the server with a hand-picked environment made it write a folder literally named `%SystemDrive%` into the installation. Pass the full environment minus the scrubbed names.

## R8. Installer

**Decision**: electron-builder, NSIS, per user, with an own page for the data folder.

| Trial package | Files | Installer | Silent install |
|---|---|---|---|
| Everything Next.js traced, normal compression | 4,499 | 191 MB | 302 s, 9 files missing |
| Only what runs, no compression | 3,403 | 154 MB | 257 s, complete |

- The data folder step showed its default, created the folder and passed it on; a silent install took it from `/DATADIR=`. The installed app started from a Vietnamese path. Uninstalling kept the data.
- **Missing files**: with a long installation path the installer reported success although files beyond 259 characters were left out. See the path length rule in contracts/packaging.md.
- **Install time, settled in T007** (same machine, 2026-12-31, silent runs one after the other, normal compression, PostgreSQL without the files named in contracts/packaging.md; 2,690 files):

| Package | Installer | Install | Install over it | Uninstall |
|---|---|---|---|---|
| Builder's default (7z) | 146 MB | 185 s, 185 s | not measured | 270 s |
| `useZip` | 186 MB | 58 s, 65 s | not measured | 253 s, 249 s |
| `useZip` and own `customRemoveFiles` | 186 MB | 55 s | 80 s, 78 s | 26 s |

- **Why**: this machine needs about 23 ms for every small file copied. The default unpacks to a temporary folder and copies from there, so each file is written twice; `useZip` unpacks into place. The builder's uninstaller removes files one by one, and an update runs it first, so an update would have taken over 5 minutes.
- **Decision**: the last row. `useZip` also ends with an error message when a path is too long, where the default left files out silently. The reduced PostgreSQL created a cluster and ran all migrations. Bundling `node_modules` into fewer files was not tried, because the time is already under the 2 minutes set in T007.

- **Running app** (read in the templates of app-builder-lib 26.18.0, not tried): the builder's check ends every process under the installation folder, by force when needed. `customCheckAppRunning` replaces it, in the installer and the uninstaller.

**Alternative**: asking for the folder on the first start of the app. Rejected: the user asked for it in the installer.

## R9. Port protection

**Decision**: a random header value per start, checked in `src/proxy.ts`. The app has no sign-in, and any account on the machine can reach a loopback port, which would undo limiting the data folder to one account.

## R10. What the data folder file is

**Decision**: a small text file, not a registry value. `reg query` answers in the console code page and loses Vietnamese letters.

## R11. The bridge into the Next.js server (T006)

**Result**: works as designed; no contract changes. On 2026-12-31 a throwaway Electron 45.8.3 script started the standalone build of this branch through `desktop/server-entry.js`. A page, a server action, `src/instrumentation.ts` and `src/proxy.ts` ran in one process, saw the same bridge object (a mark set in one was read in the others), and `src/lib/env.ts` returned the key from it. The key, the database password and the session value were in neither `process.env` nor the arguments. The session header added by the shell reached `src/proxy.ts`.

**Also seen**: the asynchronous `safeStorage` calls round-trip a text with Vietnamese letters.

**For later tasks**: `next build` copies `.env` and `.env.production` of the checkout into `.next/standalone`. A developer's real keys would be shipped, so the rule in contracts/packaging.md, that only the four listed parts are copied and anything else fails the build, also protects keys.
