# Contract: packaging and installer

`npm run desktop:build` on Windows makes `dist/GithubSanctum-Setup-<version>.exe`.

## What goes in

| Part | Source |
|---|---|
| Server | `.next/standalone`, built with `SANCTUM_DESKTOP_BUILD=1`. Only `server.js`, `package.json`, `.next` and `node_modules` are copied. The trace otherwise pulls in `tests`, `docs`, `specs` and `src` (over 50 MB in the trial); the build fails when anything else is in the server's folder |
| Static files | `.next/static` |
| Migrations | `drizzle/` |
| PostgreSQL | `bin`, `lib`, `share` of `@embedded-postgres/windows-x64` 17.x, pinned exactly, without the `wx*` and `testplug` files, `share/locale`, `share/doc`, and every extension in `share/extension` except `plpgsql` |
| C++ runtime | `vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll` from the build machine, next to `postgres.exe` |

The PostgreSQL files are not changed, so they keep their publisher's signature (research R2). The build fails unless a database can be created, migrated and stopped with the files that are left.

The server's folder must not be called `app` under `resources`: Electron reserves that name.

**Path length.** Next.js writes files up to 183 characters deep, and Windows paths end at 259. In the trial the installer reported success but had left out 9 files whose full path was longer. So the build fails when a packed file's relative path is longer than 185 characters, and the installation folder is fixed (`%LOCALAPPDATA%\Programs\GithubSanctum`), which leaves room for a profile folder name of about 30 characters. The installer checks the sum first and stops with a message when it is too long; the message box of the unpacker would otherwise wait for an answer even in a silent install. It also stops there when the installation folder's path has accented or other non-English letters, which means the account's profile has them.

## Installer

NSIS, for the current user only (the builder's default page that offers "all users" is switched off), no administrator rights, with these steps: **data folder**, install, finish. The installation folder is not a choice (path length, above).

Two settings keep it fast (research R8): `useZip: true` with `differentialPackage: false`, and a `customRemoveFiles` in `desktop/installer.nsh` that renames the installation folder to `<folder>.old` in one step, tries again for 10 seconds while a file is still in use, stops with nothing changed when that fails, and then removes the renamed folder with `rd /s /q`.

| Data folder step | |
|---|---|
| First install | Default filled in, **Browse** next to it |
| Folder holds data of this app | Says the data will be used |
| Under a OneDrive or Dropbox folder | Warns; the user can go on |
| Not a full path on a drive of this computer, network drive, a drive without access rights (not NTFS), inside the installation folder, not writable, not empty, a path with accented or other non-English letters | Refuses and says why |
| `location.txt` names a folder that exists (an update, or a reinstall over kept data) | Step is skipped, `location.txt` is kept, `/DATADIR=` is ignored |
| `location.txt` names a folder that does not exist | Step is shown and names that folder: connect its drive and start again, or choose another. Default filled in |
| Silent install | `/S /DATADIR=<path>`; default without it. A folder that would be refused ends the installer with exit code 2 and nothing changed. When `location.txt` names a missing folder and `/DATADIR=` is absent, `location.txt` is kept and the app reports the folder on its next start |

Uninstalling leaves the data folder and says where it is.

### While the app is running

The app normally runs in the notification area, so this is the usual case for an update. electron-builder's own check ends every program under the installation folder by force, which would include PostgreSQL in the middle of a write. `customCheckAppRunning` in `desktop/installer.nsh` replaces it, for the installer and the uninstaller:

1. When the installation folder has `GithubSanctum.exe`, run it with `--quit` and wait (contracts/desktop-shell.md, "Quit from outside"), at most 90 seconds: a damaged app may never get as far as its own limit of 60.
2. Look for processes that run from the installation folder, for a few seconds, because the last ones may need a moment after `--quit` has answered. None: go on, whatever `--quit` answered; that keeps a damaged installation repairable.
3. Anything else: say that the app is still running, with **Retry** and **Cancel**. Cancel, or a silent run, ends with exit code 2.

No process is ended by force. Until step 2 has passed, no file, registry value or `location.txt` is changed.

## CI

One new job, `desktop`, on `windows-latest`: build, a folder with accented letters is refused, silent install into a folder with spaces, start, save a key against the fixture GitHub, quit, start again, update and uninstall with the app running, install again after the data folder was deleted. Then an update to a made-up next version with one more migration (`desktop:build -- --next`, packed from the same parts into `dist/next`): one backup, everything kept, the first version refuses that data and opens the restored backup. The installer is kept as an artifact. `CI gate` requires the job.
