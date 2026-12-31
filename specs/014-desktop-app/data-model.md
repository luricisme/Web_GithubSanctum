# Data model: Desktop app

No table is added and no migration is needed. The new state lives in files, plus one row in the existing `app_meta` table.

## Files

| Path | Content | Written by |
|---|---|---|
| `%LOCALAPPDATA%\GithubSanctum\location.txt` | The data folder's absolute path, one line, UTF-16LE with BOM. The only file at a fixed place. | Installer; the app when the user points it at a moved folder |
| `<data>\pgdata\` | PostgreSQL 17 cluster, database `sanctum` | PostgreSQL |
| `<data>\keys.bin` | The saved key set, encrypted (below) | Electron main process |
| `<data>\backups\<UTC time>\` | A copy of `pgdata` taken while the database was stopped. A copy in progress ends in `.part`. The newest five are kept. | Electron main process |
| `<data>\logs\` | `app.log` and `postgres.log`, rotated at 5 MB. Never a key. | Electron main process, PostgreSQL |
| `<data>\electron\` | Chromium profile (theme choice, cache) | Electron |

Default `<data>`: `%LOCALAPPDATA%\GithubSanctum\data`. A folder counts as "data of this app" when it holds `pgdata\PG_VERSION`.

Only the signed-in user and SYSTEM have access to `<data>`; inherited permissions are removed when the app first uses the folder.

## Saved key set (`keys.bin`)

JSON, validated with Zod after decryption, encrypted as a whole with Electron `safeStorage` (Windows account protection).

| Field | Type | Rule |
|---|---|---|
| `version` | `1` | |
| `database` | string | Random, 32 bytes, made on first start. Never shown, never editable. |
| `github` | `{ token }` or absent | Saved only after GitHub accepted it with `repo` and `read:org` |
| `jira` | `{ baseUrl, email, apiToken }` or absent | All three or none; `baseUrl` is an `https` origin; saved only after Jira accepted it |
| `zephyr` | `{ baseUrl, accessKey, secretKey }` or absent | All three or none; only while `jira` is present. Removing `jira` keeps the values but they are unused. |

Written to `keys.bin.part`, then renamed, so an interrupted write leaves the previous set.

**The database password and an unreadable file.** When `keys.bin` cannot be decrypted (another account or computer), the user's keys are gone but the data must still open. The app starts PostgreSQL once with a temporary `pg_hba.conf` that trusts loopback, sets a new password, restores the file and restarts. The user is then asked for their keys.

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
