# Research: Desktop app

Decisions come from a throwaway trial on 2026-12-31 on one Windows 11 machine: release v0.1.0 built as a standalone server, Electron 45.8.3, PostgreSQL 17.12 from `@embedded-postgres/windows-x64`, electron-builder 26.18.0. The trial code is not kept.

## R1. PostgreSQL server, not PGlite

**Decision**: ship the real PostgreSQL 17 server.

**Rationale**: all nine migrations, the driver and the scheduler lock work unchanged. First start 13 to 15 s to create the cluster; later starts about 2 s.

**Alternatives**: PGlite 0.6.4 opens folders with Vietnamese names and needs no port, but it stopped at the first migration ("cannot insert multiple commands into a prepared statement"), is PostgreSQL 19, and one process owns the data, so the scheduler lock would have to change. SQLite means rewriting the schema.

## R2. Folder names with Vietnamese letters

**Finding**: as delivered, `initdb` fails when the data folder **or** the installation folder contains letters outside the Windows code page ("Nguyễn Văn Đức"). Spaces and "José" work. For people with Vietnamese account names the default folders would fail.

**Decision**: set `activeCodePage` to UTF-8 in the manifest of the three PostgreSQL programs at build time. With it all five cases passed: plain, spaces, "José à", Vietnamese data folder, Vietnamese installation folder.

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

**Not covered**: the message bridge into the Next.js server. It is the first task.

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
- **Open problem, install time**: over 4 minutes on this machine, against 5 minutes for the whole of SC-001. The cause was not found; candidates are the number of small files, the virus scanner and the builder extracting twice. The first packaging task measures this again and reduces the file count. If it stays over 2 minutes, SC-001 has to change.

- **Running app** (read in the templates of app-builder-lib 26.18.0, not tried): the builder's check ends every process under the installation folder, by force when needed. `customCheckAppRunning` replaces it, in the installer and the uninstaller.

**Alternative**: asking for the folder on the first start of the app. Rejected: the user asked for it in the installer.

## R9. Port protection

**Decision**: a random header value per start, checked in `src/proxy.ts`. The app has no sign-in, and any account on the machine can reach a loopback port, which would undo limiting the data folder to one account.

## R10. What the data folder file is

**Decision**: a small text file, not a registry value. `reg query` answers in the console code page and loses Vietnamese letters.
