import { ESLint } from "eslint";
import { expect, it, vi } from "vitest";

// Loading the project's ESLint config the first time is slow.
vi.setConfig({ testTimeout: 60_000 });

// The server-import boundary (plan.md "Structure Decision"): client code may not import
// src/server, the server entry points under src/app may.
async function lint(filePath: string, code: string) {
  const eslint = new ESLint();
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports");
}

const importDb = 'import { getDb } from "@/server/db/client";\nvoid getDb;\n';

it("blocks a component from importing server code", async () => {
  expect(await lint("src/components/x.tsx", importDb)).not.toHaveLength(0);
});

it("blocks the shared lib from importing server code", async () => {
  expect(await lint("src/lib/x.ts", importDb)).not.toHaveLength(0);
});

it("allows page, layout, server actions and route handlers to import server code", async () => {
  for (const file of [
    "src/app/page.tsx",
    "src/app/setup/layout.tsx",
    "src/app/setup/actions.ts",
    "src/app/api/fetch/status/route.ts",
  ]) {
    expect(await lint(file, importDb)).toHaveLength(0);
  }
});

it("blocks other files under src/app from importing server code", async () => {
  expect(await lint("src/app/loading.tsx", importDb)).not.toHaveLength(0);
});

// Feature 004: the PR page and its actions are server entry points; its components are not.
it("allows the PR page and its server actions to import server code", async () => {
  for (const file of [
    "src/app/pr/actions.ts",
    "src/app/pr/review-actions.ts",
    "src/app/pr/[owner]/[repo]/[number]/page.tsx",
  ]) {
    expect(await lint(file, importDb)).toHaveLength(0);
  }
});

it("blocks the PR components and any client file from importing server code", async () => {
  expect(
    await lint("src/components/sections/pr/PrFrame.tsx", importDb),
  ).not.toHaveLength(0);
  expect(
    await lint("src/app/pr/Client.tsx", `"use client";\n${importDb}`),
  ).not.toHaveLength(0);
});

// Feature 011: the one Jira and Zephyr module is server-only like the GitHub module (constitution XIV).
const importIssues =
  'import { checkJira } from "@/server/issues";\nvoid checkJira;\n';

it("blocks client code from importing the Jira module", async () => {
  for (const file of [
    "src/components/sections/review/LinkedIssues.tsx",
    "src/lib/x.ts",
    "src/app/loading.tsx",
  ])
    expect(await lint(file, importIssues)).not.toHaveLength(0);
});

it("allows a server action to import the Jira module", async () => {
  expect(await lint("src/app/setup/actions.ts", importIssues)).toHaveLength(0);
});

// Feature 014: the desktop shell and the web app share src/lib/desktop and nothing else.
it("lets desktop/ import only the shared desktop folder", async () => {
  expect(
    await lint(
      "desktop/x.ts",
      'import { x } from "@/lib/desktop/messages";\nimport { y } from "../src/lib/desktop/messages";\nvoid x;\nvoid y;\n',
    ),
  ).toHaveLength(0);
  for (const path of ["@/lib/env", "@/server/exec", "../src/server/exec"])
    expect(
      await lint("desktop/x.ts", `import * as x from "${path}";\nvoid x;\n`),
    ).toHaveLength(1);
});

it("keeps the web app, its server code included, from importing the shell", async () => {
  const code = 'import * as x from "../../desktop/keys";\nvoid x;\n';
  for (const file of [
    "src/server/x.ts",
    "src/lib/x.ts",
    "src/app/page.tsx",
    "src/components/x.tsx",
  ])
    expect(await lint(file, code)).toHaveLength(1);
});
