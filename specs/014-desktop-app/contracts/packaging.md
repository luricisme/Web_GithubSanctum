# Contract: packaging and installer

`npm run desktop:build` on Windows makes `dist/GithubSanctum-Setup-<version>.exe`.

## What goes in

| Part | Source |
|---|---|
| Server | `.next/standalone`, built with `SANCTUM_DESKTOP_BUILD=1`. Only `server.js`, `package.json`, `.next` and `node_modules` are copied. The trace otherwise pulls in `tests`, `docs`, `specs` and `src` (over 50 MB in the trial); the build fails when anything else is in the server's folder |
| Static files | `.next/static` |
| Migrations | `drizzle/` |
| PostgreSQL | `bin`, `lib`, `share` of `@embedded-postgres/windows-x64` 17.x, pinned exactly, without the `wx*` and `testplug` files |
| C++ runtime | `vcruntime140.dll`, `vcruntime140_1.dll`, `msvcp140.dll` from the build machine, next to `postgres.exe` |

The build then sets the UTF-8 code page in the manifest of `initdb.exe`, `pg_ctl.exe` and `postgres.exe`, and fails unless a cluster can be created and started from a folder named `Nguyễn Văn Đức`.

The server's folder must not be called `app` under `resources`: Electron reserves that name.

**Path length.** Next.js writes files up to 183 characters deep, and Windows paths end at 259. In the trial the installer reported success but had left out 9 files whose full path was longer. So the build fails when a packed file's relative path is longer than 185 characters, and the installation folder is fixed (`%LOCALAPPDATA%\Programs\GithubSanctum`), which leaves room for a profile folder name of about 30 characters. The installer checks the sum first and stops with a message when it is too long.

## Installer

NSIS, for the current user only (the builder's default page that offers "all users" is switched off), no administrator rights, with these steps: **data folder**, install, finish. The installation folder is not a choice (path length, above).

| Data folder step | |
|---|---|
| First install | Default filled in, **Browse** next to it |
| Folder holds data of this app | Says the data will be used |
| Under a OneDrive or Dropbox folder | Warns; the user can go on |
| Network drive, inside the installation folder, not writable, not empty | Refuses and says why |
| Update | Step is skipped, `location.txt` is kept |
| Silent install | `/S /DATADIR=<path>`; default without it |

Uninstalling leaves the data folder and says where it is.

## CI

One new job, `desktop`, on `windows-latest`: build, silent install into a folder with Vietnamese letters, start, save a key against the fixture GitHub, quit, start again, uninstall. The installer is kept as an artifact. `CI gate` requires the job.
