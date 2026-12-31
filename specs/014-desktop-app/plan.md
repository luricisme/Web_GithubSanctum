# Implementation Plan: Desktop app

**Branch**: `014-desktop-app` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/014-desktop-app/spec.md`

## Summary

Wrap the existing Next.js app in Electron and ship it as one Windows installer. The Electron main process starts an embedded PostgreSQL 17 from a data folder chosen in the installer, holds the keys encrypted, and runs the web app as a child process. The web app changes little: `src/lib/env.ts` gets a second source for keys, `/welcome` and key forms are added, and sign-in start and notifications get a desktop form. A trial on 2026-12-31 ran the v0.1.0 app this way ([research.md](research.md)).

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS for development and CI; the packaged app runs on the Node built into Electron (24 in Electron 45)

**Primary Dependencies**: existing stack. New, development only: `electron`, `electron-builder`, `esbuild` (bundles the shell; already installed through `tsx`), `@embedded-postgres/windows-x64` 17.x, all pinned exactly. No new runtime dependency in the web app.

**Storage**: PostgreSQL 17 embedded in the app, files in the user's data folder, existing Drizzle schema and migrations; no new migration. Keys in an encrypted file. Development and CI: `compose.yaml` or a service container, as today.

**Testing**: Vitest (unit, integration), Playwright (e2e, axe, visual) in the fixture stack with a simulated desktop bridge, and a Windows smoke test of the real installer

**Target Platform**: Windows 11, 64-bit

**Project Type**: desktop app around the existing web application

**Performance Goals**: LCP < 2.5s, CLS < 0.1, INP < 200ms (constitution VII); ready within 10 s after the first start (SC-002)

**Constraints**: no administrator rights; works from paths with any letters; keys never in the database, logs, environment or page content

**Scale/Scope**: one user per installation; 1 new page, 1 changed Setup page, 1 shell process

## Constitution Check

Checked against 2.0.0, before research and again after design.

- [x] **I. Spec first**: PASS.
- [x] **II. Single UI foundation**: PASS. Existing `ui` components only.
- [x] **III. Tokens**: PASS. `tokens.css` and `design.md` untouched. The shell's "Starting" page uses the built CSS of the app, no values of its own.
- [x] **IV. Hallmark gate**: PASS. Sloplint for `/welcome`, `/setup/connections` and the "Starting" page. Errors before the app is up use Windows' own message box, not a page.
- [x] **V. Hairline**: PASS. None added.
- [x] **VI. Accessibility**: PASS. Labels, linked errors, focus on the first wrong field, axe on these pages and on "Starting".
- [x] **VII. Responsive & performance**: PASS. 375, 768 and 1280 px; `/welcome` added to Lighthouse.
- [x] **VIII. Quality & testing**: PASS. Each story has tests; the shell's logic is unit tested, its process handling in the smoke test.
- [x] **IX. Agents & tooling**: PASS. No secret in the repository.
- [x] **X. Spec Kit integration**: PASS.
- [x] **XI. Human in the loop**: PASS. No new write.
- [x] **XII. Safe AI & git execution**: PASS. Unchanged; argument arrays for the PostgreSQL programs too.
- [x] **XIII. Local-first data & credentials**: PASS. See the contracts.
- [x] **XIV. GitHub integration contracts**: PASS. Key checks go through the existing GitHub and Jira modules.
- [x] **XV. Test data isolation**: PASS. Fixture GitHub and Jira only.

## UI Plan

| Component / Page | Source (project / 21st / custom) | Tokens used | Hairline? |
|---|---|---|---|
| `/welcome` | project: Button, Input, Label, `KeyForm` | paper, ink, muted, rule, text and space scale | no |
| `KeyForm` | custom from project Input, Label, Button, `StatusNote` | ink, muted, destructive, radius-control, focus | no |
| `/setup/connections` | project: `ConnectionRow`, `KeyForm`, Dialog for Remove | as today | no |
| Data folder row | project: `ConnectionRow`, Button | as today | no |
| "Starting" (`desktop/starting.html`) | custom, text only, with the app's built stylesheet | paper, ink, muted, text and space scale | no |

**Tools & MCP servers used**: Hallmark sloplint, Playwright. 21st MCP is not needed: every part exists in the project.

## Project Structure

### Documentation (this feature)

```text
specs/014-desktop-app/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/   desktop-shell.md, keys-ui.md, packaging.md
└── tasks.md     # by /speckit-tasks
```

### Source Code (repository root)

```text
desktop/
├── main.ts              # puts the parts below together
├── start.ts             # start order and its failures, without Electron so it can be tested
├── server.ts            # the Next.js server process and the shell's end of the bridge
├── log.ts               # app.log: rotation, no secrets
├── postgres.ts          # create, start, stop, leftover, backup, migrate, import
├── quit.ts              # clean stop, and --quit for the installer
├── keys.ts              # keys.bin
├── data-folder.ts       # location.txt, access rights
├── window.ts, navigation.ts, tray.ts, starting.html
├── import.ts            # one-time import of v0.1.0 data
├── server-entry.js      # bridge, then the Next.js server
├── build.mjs, builder.json, tsconfig.json
└── installer.nsh        # data folder step, stopping a running app
scripts/
├── desktop-build.ts     # collects the parts, runs electron-builder
└── desktop-smoke.ts
src/
├── server/desktop.ts                 # answers the shell's `busy?`
├── server/keys.ts                    # check, save and remove keys
├── lib/desktop/                      # shared with desktop/: messages.ts, bridge.ts, scrubbed-names.ts
├── lib/env.ts                        # key source: bridge or .env
├── lib/keys/schema.ts, messages.ts
├── app/welcome/                      # page and actions
├── app/setup/connections/            # forms, data folder row
├── components/sections/keys/KeyForm.tsx
├── server/autostart.ts, notifier.ts  # desktop form of the same interfaces
└── proxy.ts                          # session header
```

**Structure Decision**: the shell is a separate top-level folder because it runs in another process and must not be imported by the web app, or the other way round. They meet only in the bridge: `src/lib/desktop/bridge.ts` on one side, `desktop/server-entry.js` on the other. `src/lib/desktop/` is the only part of `src/` that `desktop/` imports.

## Order of work

1. **Bridge**: prove that keys and the session value reach the Next.js server through `globalThis`, including `proxy.ts`. The trial did not cover this. At the same time, bring the install time down (research R8): the trial took over 4 minutes.
2. **Shell and database** (stories 1 and 4).
3. **Keys and pages** (stories 2 and 3).
4. **Background** (story 5), **installer and CI job** (story 1), **import** (story 6).
5. **Texts and README**; then a check on a clean machine, which only a person can do.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| The packaged app runs on Node 24, while the stack names Node 22 | Electron brings its own Node | An Electron version with Node 22 no longer gets security fixes. The constitution's Node line is amended to say so |
