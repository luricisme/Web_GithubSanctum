import { exportRuleSet } from "@/lib/rules/markdown";
import { logSafe } from "@/server/log";
import { getRuleSet } from "@/server/rules/store";

// The Markdown file of one rule set (contracts/rule-set-file.md). A read only: nothing is stored.
export async function GET(
  _request: Request,
  { params }: RouteContext<"/setup/rule-sets/[id]/export">,
) {
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id))
    return new Response("Not found", { status: 404 });
  try {
    const set = await getRuleSet(Number(id));
    if (!set) return new Response("Not found", { status: 404 });
    const slug =
      set.name
        .normalize("NFKD")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase()
        .slice(0, 60) || "rule-set";
    return new Response(exportRuleSet(set), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.md"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    logSafe("the rule set could not be exported", error);
    return new Response("The local database is not running.", { status: 503 });
  }
}
