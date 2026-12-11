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
