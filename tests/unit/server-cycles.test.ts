import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { expect, it } from "vitest";

// REVIEW.md finding 14: the folders of src/server import each other in one direction only.

const ROOT = "src/server";

const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts"))
  .map((f) => f.replace(/\\/g, "/"));

/** A folder of src/server, or a file that sits directly in it. */
const moduleOf = (file: string) => file.split("/")[0].replace(/\.ts$/, "");

const graph = new Map<string, Set<string>>();
for (const file of files) {
  const from = moduleOf(file);
  const edges = graph.get(from) ?? new Set<string>();
  graph.set(from, edges);
  const text = readFileSync(join(ROOT, file), "utf8");
  // Type-only imports are erased, so they are not part of a cycle.
  for (const [, clause, spec] of text.matchAll(
    /^(?:import|export)\s([^;]*?)\sfrom\s+"([^"]+)"/gm,
  )) {
    if (clause.startsWith("type ")) continue;
    let target: string | null = null;
    if (spec.startsWith("@/server/")) target = spec.slice("@/server/".length);
    else if (spec.startsWith("."))
      target = posix.join(dirname(file).replace(/\\/g, "/"), spec);
    if (target === null || target.startsWith("..")) continue;
    const to = moduleOf(target);
    if (to !== from) edges.add(to);
  }
}

it("has no import cycle between the server modules", () => {
  const cycles: string[] = [];
  const done = new Set<string>();
  const visit = (node: string, path: string[]) => {
    if (path.includes(node)) {
      cycles.push([...path.slice(path.indexOf(node)), node].join(" -> "));
      return;
    }
    if (done.has(node)) return;
    for (const next of graph.get(node) ?? []) visit(next, [...path, node]);
    done.add(node);
  };
  for (const node of graph.keys()) visit(node, []);
  expect(cycles).toEqual([]);
});
