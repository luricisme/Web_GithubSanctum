import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ScopeEditor } from "@/components/sections/setup/rules/ScopeEditor";
import { RuleSetEditor } from "@/components/sections/setup/rules/RuleSetEditor";
import { ServiceDownHelp } from "@/components/sections/setup/ServiceDownHelp";
import { logSafe } from "@/server/log";
import { loadRuleSetEditor } from "@/server/rules/page";

export const instant = false;

export default async function RuleSetPage({
  params,
}: PageProps<"/setup/rule-sets/[id]">) {
  await connection();
  const { id } = await params;
  if (!/^[1-9][0-9]{0,9}$/.test(id)) notFound();
  let loaded: Awaited<ReturnType<typeof loadRuleSetEditor>> | undefined;
  let down = false;
  try {
    loaded = await loadRuleSetEditor(Number(id));
  } catch (error) {
    logSafe("the rule set could not be loaded", error);
    down = true;
  }
  if (down) return <ServiceDownHelp title="Rule set" subject="this rule set" />;
  if (!loaded) notFound();
  const { set, known } = loaded;
  return (
    <section aria-labelledby="rule-set-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="rule-set-title" className="m-0 text-2xl font-bold">
          {set.name}
        </h1>
        <p className="m-0 text-sm text-ink-2">
          Rules in this set. Each is saved on this machine only.
        </p>
      </header>
      <RuleSetEditor
        key={set.id}
        set={set}
        scopeEditor={
          <ScopeEditor
            setId={set.id}
            version={set.version}
            scope={set.scope}
            repos={set.repos}
            known={known}
          />
        }
      />
    </section>
  );
}
