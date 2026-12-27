// The Setup sections, in navigation order (contracts/setup-page.md). A section is listed once its
// page exists; each feature story adds its own entry.
export type SetupSection = { href: string; label: string };

export const SETUP_SECTIONS: SetupSection[] = [
  { href: "/setup/connections", label: "Connections" },
  { href: "/setup/schedule", label: "Schedule" },
  { href: "/setup/repositories", label: "Repositories" },
  { href: "/setup/rule-sets", label: "Rule sets" },
  { href: "/setup/models", label: "Models" },
  { href: "/setup/defaults", label: "Defaults" },
];
