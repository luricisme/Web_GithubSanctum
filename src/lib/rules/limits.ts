// Limits of rule sets and rules (specs/006-setup-rules-models/research.md R9). Rule text goes into
// prompts later (feature 007), so the sizes are kept small.
export const MAX_RULE_SETS = 50;
export const MAX_RULES_PER_SET = 100;
export const MAX_NAME = 80;
export const MAX_TITLE = 120;
export const MAX_TEXT = 2000;
export const MAX_PATTERNS = 20;
export const MAX_PATTERN = 200;
export const MAX_REPOS = 200;
export const MAX_FILE_BYTES = 256 * 1024;

export const SEVERITIES = ["blocker", "major", "minor", "nit"] as const;
export type Severity = (typeof SEVERITIES)[number];
