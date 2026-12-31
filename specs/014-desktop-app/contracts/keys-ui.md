# Contract: keys in the app

Used by `/welcome` and `/setup/connections`. Both show the same `KeyForm` per service.

## Server actions

Input is parsed with Zod. The result never contains a submitted or saved value.

`saveKeys(service, fields)` returns one of:

| Result | Sentence |
|---|---|
| saved | "Connected as {name}." For Zephyr: "Saved. These values have not been tested with Zephyr." |
| saved, extra permissions | "Connected as {name}. Your token also has: {scopes}. The app needs only repo and read:org." |
| GitHub `token_rejected` | "GitHub did not accept this token. Nothing was saved." |
| GitHub `fine_grained_token` | "This is a fine-grained token. Create a classic one. Nothing was saved." |
| GitHub `missing_scope` | "The token lacks {scopes}. Add them on GitHub, then save again. Nothing was saved." |
| GitHub `rate_limited` | "GitHub's request limit is reached. Try again after {time}. Nothing was saved." |
| Jira rejected | "Jira did not accept the email and API token. Nothing was saved." |
| unreachable | "{Service} could not be reached. Check your network, then try again. Nothing was saved." |
| invalid field | The field is named: "The Jira address must start with https://." |
| Zephyr without Jira | "Zephyr adds test steps to Jira issues, so save Jira first. Nothing was saved." |
| encryption unavailable | "Windows cannot protect the key on this computer, so it was not saved." |
| the file could not be written | "The key could not be written to the data folder, so it was not saved." |
| the shell did not answer | "The app did not answer. Start it again, then check whether the key was saved." |

A refusal is followed by "The key you had is still in use." when one was saved before.

`removeKeys(service)` runs after a confirmation dialog that names the service and what stops working.

`finishWelcome()` sets the first-start state, starts a fetch when a GitHub key is saved, so the inbox fills itself, and goes to `/`.

All of them answer "not available" when the app is not the desktop app.

## Form

- Secret fields are `type="password"`, `autocomplete="off"`, never prefilled. Address and email are not prefilled either.
- After any answer the secret fields are empty. Address and email stay, so only the mistake is typed again.
- A saved service shows its status, **Replace** and **Remove**. No part of the key is shown.
- Errors are linked to their field and announced. Focus goes to the first wrong field.

## Pages

**`/welcome`**: title, one sentence saying the keys stay on this computer and go only to the service they belong to, then GitHub (needed for the inbox), Jira and Zephyr (optional). One button at the end: **Go to the inbox** when GitHub is saved, **Skip for now** otherwise.

**`/setup/connections`**: the rows of today; GitHub and Jira get the form in place of the `.env` steps, Zephyr gets its own row, enabled when Jira is saved. Below: the data folder's location and **Open folder**.

Outside the desktop app both pages keep today's `.env` instructions, and `/welcome` redirects to `/`.

## Reading keys

`src/lib/env.ts` stays the only reader. In the desktop app its source is the bridge's key set, and `.env` and the matching environment variables are ignored. Callers do not change.
