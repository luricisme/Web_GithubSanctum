# Data model: Desktop app

No table is added and no migration is needed. The new state lives in files, plus one row in the existing `app_meta` table.

## Files

| Path | Content | Written by |
|---|---|---|
| `%LOCALAPPDATA%\GithubSanctum\location.txt` | The data folder's absolute path, one line, UTF-16LE with BOM. | Installer; the app when the user points it at a moved folder |
| `%LOCALAPPDATA%\GithubSanctum\electron\` | Chromium profile (single-instance lock, theme choice, cache). Not in the data folder: Electron needs it before the data folder is known, and would create a missing folder. Chromium keeps here what it needs to decrypt `keys.bin`; without it the keys count as unreadable. It is written only 10 s after a first start, so `--quit` has a profile of its own in `quit\` and cannot replace it | Electron |
| `<data>\pgdata\` | PostgreSQL 17 cluster, database `sanctum` | PostgreSQL |
| `<data>\database-password` | The database password (below) | Electron main process, once |
| `<data>\keys.bin` | The saved key set, encrypted (below) | Electron main process |
| `<data>\backups\<UTC time>\` | A copy of `pgdata` taken while the database was stopped. A copy in progress ends in `.part`. The newest five are kept. | Electron main process |
| `<data>\logs\` | `app.log` and `postgres.log`, rotated at 5 MB. Never a key. | Electron main process, PostgreSQL |

Default `<data>`: `%LOCALAPPDATA%\GithubSanctum\data`. A folder counts as "data of this app" when it holds `pgdata\PG_VERSION`.

Only the signed-in user and SYSTEM have access to `<data>`; inherited permissions are removed when the app first uses the folder.

## Saved key set (`keys.bin`)

JSON, validated with Zod after decryption, encrypted as a whole with Electron `safeStorage` (Windows account protection).

| Field | Type | Rule |
|---|---|---|
| `version` | `1` | |
| `github` | `{ token }` or absent | Saved only after GitHub accepted it with `repo` and `read:org` |
| `jira` | `{ baseUrl, email, apiToken }` or absent | All three or none; `baseUrl` is an `https` origin; saved only after Jira accepted it |
| `zephyr` | `{ baseUrl, accessKey, secretKey }` or absent | All three or none; only while `jira` is present. Removing `jira` keeps the values but they are unused. |

Written to `keys.bin.part`, then renamed, so an interrupted write leaves the previous set.

When the file cannot be decrypted (another account or computer), the keys count as missing and everything else works.

## Database password (`database-password`)

32 random bytes as text, made before the cluster and given to `initdb` as its password file. It never changes and is never shown. PostgreSQL asks for it on every connection, from the first start on; there is no mode without a password.

It is not encrypted. It protects the port from other accounts on the machine, and the file has the same access rights as `pgdata` beside it: whoever can read the one can read the other without a password. Keeping it out of `keys.bin` means the data still opens when the keys cannot be read. When the file is missing while `pgdata` exists, the app names it and stops; it does not make a new one.

## First-start state

`app_meta` row `key = 'first_start'`, `value = 'done'`. Absent means the first-start screen opens. Set by **Finish** and by **Skip**.

## Migration state

Compares `drizzle.__drizzle_migrations` with the journal shipped in the app:

| Database | Journal | What happens |
|---|---|---|
| No cluster | any | Create the cluster and database, migrate, no backup |
| Same last entry | same | Start |
| Older | newer | Stop, back up, start, migrate. A failed backup stops here with nothing changed |
| Newer | older | Refuse, with a message to install the newer version |
