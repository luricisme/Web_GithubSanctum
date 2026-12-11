import { connection } from "next/server";
import { RepositoriesPanel } from "@/components/sections/setup/RepositoriesPanel";
import { loadRepositoriesPage } from "@/server/settings/repositories";

// Reads the stored settings per request and sends the real section in its first HTML, like the
// inbox (a blocking route).
export const instant = false;

export default async function RepositoriesPage() {
  await connection();
  const page = await loadRepositoriesPage();
  return <RepositoriesPanel page={page} />;
}
