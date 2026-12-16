/**
 * Builds the recorded-format GitHub answers for the PR detail page (feature 004,
 * specs/004-pr-detail-readonly/contracts/ci-checks.md "Fixture PRs"). One place defines them; the
 * fixture stack serves `buildPrFixtures()` from memory and
 *
 *   npx tsx tests/support/build-pr-fixtures.ts
 *
 * writes the same answers as JSON under tests/fixtures/github/ for the unit and contract tests.
 * Everything is fictional (the 002 sample set): no name, text or id comes from a real response.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FIXTURE_DIR, type Fixture } from "./fixtures";
import { ME, oid } from "./search-nodes";

export { ME, oid } from "./search-nodes";
export { activityFields, searchNode, type ActivityInput } from "./search-nodes";

const HEADERS = { "content-type": "application/json; charset=utf-8" };
const RECORDED_AT = "2026-12-11";

type Json = Record<string, unknown>;
export type NamedFixture = { file: string; fixture: Fixture };

// ---------------------------------------------------------------------------------------------
// Small builders

const sha = (text: string) => createHash("sha1").update(text).digest("hex");

/** A unified-diff hunk: every line starts with " ", "+" or "-"; counts are worked out here. */
export function patch(oldStart: number, newStart: number, lines: string[]) {
  const countable = lines.filter((line) => !line.startsWith("\\"));
  const oldCount = countable.filter((line) => !line.startsWith("+")).length;
  const newCount = countable.filter((line) => !line.startsWith("-")).length;
  const header = `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`;
  return [header, ...lines].join("\n");
}

/** The first `bodyLines` lines of a patch, as GitHub's `diffHunk` (header included). */
export function hunkTo(text: string, bodyLines: number): string {
  return text
    .split("\n")
    .slice(0, bodyLines + 1)
    .join("\n");
}

type Login = string | null;
const who = (login: Login) => (login === null ? null : { login });

export function issueComment(
  id: string,
  author: Login,
  createdAt: string,
  body: string,
  url?: string,
): Json {
  return {
    __typename: "IssueComment",
    id,
    body,
    createdAt,
    url: url ?? `https://github.com/example/comment/${id}`,
    author: who(author),
  };
}

export function reviewItem(
  id: string,
  author: Login,
  state: string,
  submittedAt: string,
  body: string,
  lineComments: number,
): Json {
  return {
    __typename: "PullRequestReview",
    id,
    state,
    body,
    submittedAt,
    url: `https://github.com/example/review/${id}`,
    author: who(author),
    comments: { totalCount: lineComments },
  };
}

export function commitItem(
  id: string,
  oidValue: string,
  headline: string,
  authoredDate: string,
  login: Login,
  name = "Fixture Author",
): Json {
  return {
    __typename: "PullRequestCommit",
    id,
    url: `https://github.com/example/commit/${oidValue}`,
    commit: {
      oid: oidValue,
      messageHeadline: headline,
      authoredDate,
      author: { name, user: who(login) },
      committer: { user: who(login) },
    },
  };
}

export function threadComment(
  id: string,
  author: Login,
  createdAt: string,
  body: string,
  diffHunk: string,
): Json {
  return {
    id,
    body,
    createdAt,
    url: `https://github.com/example/threadcomment/${id}`,
    diffHunk,
    author: who(author),
  };
}

export function thread(input: {
  id: string;
  path: string;
  side?: "LEFT" | "RIGHT";
  line: number | null;
  startLine?: number | null;
  originalLine?: number | null;
  isResolved?: boolean;
  isOutdated?: boolean;
  resolvedBy?: Login;
  comments: Json[];
  total?: number;
}): Json {
  const side = input.side ?? "RIGHT";
  return {
    id: input.id,
    isResolved: input.isResolved ?? false,
    isOutdated: input.isOutdated ?? false,
    path: input.path,
    line: input.line,
    startLine: input.startLine ?? null,
    originalLine: input.originalLine ?? input.line,
    originalStartLine: input.startLine ?? null,
    diffSide: side,
    startDiffSide: input.startLine ? side : null,
    resolvedBy: who(input.resolvedBy ?? null),
    comments: {
      totalCount: input.total ?? input.comments.length,
      nodes: input.comments,
    },
  };
}

export type RestFile = {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  sha: string;
  previous_filename?: string;
  patch?: string;
};

export function restFile(input: {
  filename: string;
  status?: string;
  patch?: string;
  previous?: string;
  additions?: number;
  deletions?: number;
  /** Lets a test change the blob sha, as a new commit to the file would. */
  shaSeed?: string;
}): RestFile {
  const lines = (input.patch ?? "").split("\n");
  const additions =
    input.additions ??
    lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
  const deletions =
    input.deletions ??
    lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
  return {
    filename: input.filename,
    status: input.status ?? "modified",
    additions,
    deletions,
    changes: additions + deletions,
    sha: sha(`${input.filename}\n${input.shaSeed ?? ""}\n${input.patch ?? ""}`),
    ...(input.previous ? { previous_filename: input.previous } : {}),
    ...(input.patch ? { patch: input.patch } : {}),
  };
}

type NodeInput = {
  id: string;
  number: number;
  title: string;
  owner: string;
  repo: string;
  author: Login;
  state?: string;
  isDraft?: boolean;
  isFork?: boolean;
  body?: string;
  head?: string;
  base?: string;
  reviewDecision?: string | null;
  rollup?: string | null;
  changedFiles?: number;
  additions?: number;
  deletions?: number;
  timeline: Json[];
  timelineTotal?: number;
  timelineNext?: string | null;
  threads: Json[];
  threadsTotal?: number;
  threadsNext?: string | null;
};

/** The `pullRequest` node of the `PrDetail` GraphQL document. */
export function prNode(input: NodeInput): Json {
  return {
    id: input.id,
    number: input.number,
    title: input.title,
    url: `https://github.com/${input.owner}/${input.repo}/pull/${input.number}`,
    state: input.state ?? "OPEN",
    merged: (input.state ?? "OPEN") === "MERGED",
    isDraft: input.isDraft ?? false,
    body: input.body ?? "",
    createdAt: "2026-12-08T08:00:00Z",
    updatedAt: "2026-12-10T07:30:00Z",
    author: who(input.author),
    baseRefName: input.base ?? "main",
    headRefName: input.head ?? `feature/${input.id.replace("PR_", "")}`,
    headRefOid: oid(input.number),
    isCrossRepository: input.isFork ?? false,
    reviewDecision: input.reviewDecision ?? null,
    changedFiles: input.changedFiles ?? 0,
    additions: input.additions ?? 0,
    deletions: input.deletions ?? 0,
    commits: {
      nodes: [
        {
          commit: {
            statusCheckRollup: input.rollup ? { state: input.rollup } : null,
          },
        },
      ],
    },
    timelineItems: {
      totalCount: input.timelineTotal ?? input.timeline.length,
      pageInfo: {
        hasNextPage: input.timelineNext != null,
        endCursor: input.timelineNext ?? null,
      },
      nodes: input.timeline,
    },
    reviewThreads: {
      totalCount: input.threadsTotal ?? input.threads.length,
      pageInfo: {
        hasNextPage: input.threadsNext != null,
        endCursor: input.threadsNext ?? null,
      },
      nodes: input.threads,
    },
  };
}

function fixture(
  request: Fixture["request"],
  body: unknown,
  note: string,
  extra: Partial<Pick<Fixture, "variant">> = {},
): Fixture {
  return {
    request,
    ...extra,
    response: { status: 200, headers: { ...HEADERS }, body },
    recordedAt: RECORDED_AT,
    note,
  };
}

export function detailFixture(
  owner: string,
  repo: string,
  number: number,
  pullRequest: Json | null,
  options: { viewer?: string; errors?: Json[]; variant?: "later" } = {},
): Fixture {
  return fixture(
    {
      method: "POST",
      path: "/graphql",
      operation: "PrDetail",
      variables: { owner, name: repo, number },
    },
    {
      data: {
        repository: { pullRequest },
        viewer: { login: options.viewer ?? ME },
      },
      ...(options.errors ? { errors: options.errors } : {}),
    },
    `PrDetail for ${owner}/${repo}#${number} (fictional).`,
    options.variant ? { variant: options.variant } : {},
  );
}

/** The REST pages of a PR's files: 100 per page, and an empty page after a full last one. */
export function filesFixtures(
  owner: string,
  repo: string,
  number: number,
  files: RestFile[],
  options: { variant?: "later" } = {},
): Fixture[] {
  const pages = Math.max(1, Math.floor(files.length / 100) + 1);
  return Array.from({ length: pages }, (_, index) =>
    fixture(
      {
        method: "GET",
        path: `/repos/${owner}/${repo}/pulls/${number}/files`,
        query: { page: String(index + 1) },
      },
      files.slice(index * 100, (index + 1) * 100),
      `Changed files, page ${index + 1}, of ${owner}/${repo}#${number} (fictional).`,
      options.variant ? { variant: options.variant } : {},
    ),
  );
}

const slug = (text: string) => text.replace(/[^a-z0-9]+/gi, "-").toLowerCase();

/** A follow-up page of the timeline (operation `PrTimeline`), for a PR with more than 100 items. */
export function timelineFollowUp(
  id: string,
  after: string,
  nodes: Json[],
  next: string | null,
): Fixture {
  return fixture(
    {
      method: "POST",
      path: "/graphql",
      operation: "PrTimeline",
      variables: { id, after },
    },
    {
      data: {
        node: {
          timelineItems: {
            pageInfo: { hasNextPage: next !== null, endCursor: next },
            nodes,
          },
        },
      },
    },
    `PrTimeline page after ${after} (fictional).`,
  );
}

/** A follow-up page of review threads (operation `PrReviewThreads`). */
export function threadsFollowUp(
  id: string,
  after: string,
  nodes: Json[],
  next: string | null,
): Fixture {
  return fixture(
    {
      method: "POST",
      path: "/graphql",
      operation: "PrReviewThreads",
      variables: { id, after },
    },
    {
      data: {
        node: {
          reviewThreads: {
            pageInfo: { hasNextPage: next !== null, endCursor: next },
            nodes,
          },
        },
      },
    },
    `PrReviewThreads page after ${after} (fictional).`,
  );
}

function named(
  owner: string,
  repo: string,
  number: number,
  detail: Fixture,
  files: Fixture[],
  suffix = "",
): NamedFixture[] {
  const base = `${slug(owner)}-${slug(repo)}-${number}${suffix}`;
  return [
    { file: `post-graphql-prdetail-${base}.json`, fixture: detail },
    ...files.map((fixtureItem, index) => ({
      file: `get-repos-${base}-pulls-files-page-${index + 1}.json`,
      fixture: fixtureItem,
    })),
  ];
}

// ---------------------------------------------------------------------------------------------
// F1: lumen-works/billing-api#482 (mine). Threads in every state, general comments, reviews,
// commits, a suggestion block, a comment by me. 6 unresolved threads (one outdated) match the
// inbox row; 2 resolved; one range thread; one thread with 60 comments.

const CALC = patch(3, 3, [
  ' import { roundMoney } from "../money";',
  " ",
  "+const DAYS_IN_CYCLE = 30;",
  "+",
  " export function prorate(amount: number, daysLeft: number): number {",
  "-  return roundMoney(amount * (daysLeft / 30));",
  "+  const ratio = daysLeft / DAYS_IN_CYCLE;",
  "+  if (ratio <= 0) return 0;",
  "+  return roundMoney(amount * ratio);",
  " }",
  " ",
  "-export const LEGACY_RATE = 0.5;",
  "+export function creditFor(unused: number): number {",
  "+  return roundMoney(unused * 0.5);",
  "+}",
  " ",
  " export default prorate;",
]);

const CALC_TEST = patch(0, 1, [
  '+import { prorate } from "./calc";',
  "+",
  '+describe("prorate", () => {',
  '+  it("charges the days left", () => {',
  "+    expect(prorate(300, 15)).toBe(150);",
  "+  });",
  "+",
  '+  it("charges nothing when no days are left", () => {',
  "+    expect(prorate(300, 0)).toBe(0);",
  "+  });",
  "+});",
]);

const PLAN_CHANGE = patch(20, 20, [
  " export async function changePlan(id: string, plan: Plan) {",
  "-  await save(id, plan);",
  "+  const current = await load(id);",
  "+  const credit = creditFor(current.unusedAmount);",
  "+  const charge = prorate(plan.price, current.daysLeft);",
  "+  await save(id, plan, { credit, charge });",
  " }",
]);

const DOCS = patch(1, 1, [
  " # Proration",
  " ",
  "+Charges are prorated by the days left in the cycle.",
  "+Credits use half of the unused amount.",
  " See billing.md for the cycle rules.",
]);

export function f1Files(variant?: "later") {
  return [
    restFile({
      filename: "src/proration/calc.ts",
      patch: CALC,
      shaSeed: variant,
    }),
    restFile({
      filename: "src/proration/calc.test.ts",
      status: "added",
      patch: CALC_TEST,
    }),
    restFile({ filename: "src/billing/plan-change.ts", patch: PLAN_CHANGE }),
    restFile({ filename: "docs/proration.md", patch: DOCS }),
  ];
}

const F1_BODY = [
  "Adds proration for plan changes in the middle of a billing cycle.",
  "",
  "- Charges the remaining days",
  "- Credits half of the unused amount",
  "",
  "| Case | Result |",
  "|------|--------|",
  "| upgrade | charge |",
  "| downgrade | credit |",
  "",
  "- [x] tests",
  "- [ ] docs",
].join("\n");

export function f1Timeline(): Json[] {
  return [
    commitItem(
      "PRC_f1_1",
      oid(4821),
      "Add proration for mid-cycle plan changes",
      "2026-12-08T09:00:00Z",
      ME,
    ),
    commitItem(
      "PRC_f1_2",
      oid(4822),
      "Credit the unused amount on a downgrade",
      "2026-12-08T10:30:00Z",
      ME,
    ),
    reviewItem(
      "PRR_f1_1",
      "priya-nair",
      "CHANGES_REQUESTED",
      "2026-12-09T08:00:00Z",
      "Close. Please address the inline comments.",
      6,
    ),
    issueComment(
      "IC_f1_1",
      "priya-nair",
      "2026-12-09T08:20:00Z",
      "Also: does this respect the grace period?",
    ),
    issueComment(
      "IC_f1_2",
      ME,
      "2026-12-09T09:00:00Z",
      "Good point, checking the contract for the grace period.",
    ),
    reviewItem(
      "PRR_f1_2",
      "tomas-berg",
      "COMMENTED",
      "2026-12-09T12:00:00Z",
      "",
      2,
    ),
    commitItem(
      "PRC_f1_3",
      oid(4823),
      "Rename the ratio and guard zero days",
      "2026-12-09T15:00:00Z",
      ME,
    ),
    issueComment(
      "IC_f1_3",
      "tomas-berg",
      "2026-12-10T06:30:00Z",
      "Nit: the docs table is missing the grace period row.",
    ),
    reviewItem(
      "PRR_f1_3",
      "priya-nair",
      "COMMENTED",
      "2026-12-10T07:00:00Z",
      "Thanks for the update. Two threads are still open.",
      1,
    ),
  ];
}

export function f1Threads(): Json[] {
  const manyComments = Array.from({ length: 50 }, (_, index) =>
    threadComment(
      `TC_f1_5_${index + 1}`,
      index % 2 === 0 ? "tomas-berg" : ME,
      `2026-12-09T${String(10 + Math.floor(index / 10)).padStart(2, "0")}:${String((index % 10) * 5).padStart(2, "0")}:00Z`,
      index % 2 === 0
        ? `Question ${index / 2 + 1} about the save order.`
        : `Answer ${(index - 1) / 2 + 1}: save runs after the credit is computed.`,
      hunkTo(PLAN_CHANGE, 6),
    ),
  );
  return [
    thread({
      id: "PRT_f1_1",
      path: "src/proration/calc.ts",
      line: 8,
      comments: [
        threadComment(
          "TC_f1_1_1",
          "priya-nair",
          "2026-12-09T08:05:00Z",
          "Why a fixed 30-day cycle? Months differ in length.",
          hunkTo(CALC, 7),
        ),
        threadComment(
          "TC_f1_1_2",
          ME,
          "2026-12-09T08:40:00Z",
          "The contract bills in 30-day cycles, I will say so in a comment.",
          hunkTo(CALC, 7),
        ),
      ],
    }),
    thread({
      id: "PRT_f1_2",
      path: "src/proration/calc.ts",
      line: 10,
      startLine: 8,
      comments: [
        threadComment(
          "TC_f1_2_1",
          "priya-nair",
          "2026-12-09T08:10:00Z",
          "Consider simplifying:\n\n```suggestion\n  return roundMoney(amount * (daysLeft / DAYS_IN_CYCLE));\n```",
          hunkTo(CALC, 9),
        ),
      ],
    }),
    thread({
      id: "PRT_f1_3",
      path: "src/proration/calc.ts",
      side: "LEFT",
      line: 9,
      comments: [
        threadComment(
          "TC_f1_3_1",
          "tomas-berg",
          "2026-12-09T12:05:00Z",
          "Was the legacy rate used anywhere else?",
          hunkTo(CALC, 12),
        ),
      ],
    }),
    thread({
      id: "PRT_f1_4",
      path: "src/proration/calc.test.ts",
      line: 8,
      comments: [
        threadComment(
          "TC_f1_4_1",
          "priya-nair",
          "2026-12-09T08:15:00Z",
          "Please add a test for a negative number of days.",
          hunkTo(CALC_TEST, 8),
        ),
      ],
    }),
    thread({
      id: "PRT_f1_5",
      path: "src/billing/plan-change.ts",
      line: 24,
      comments: manyComments,
      total: 60,
    }),
    thread({
      id: "PRT_f1_6",
      path: "src/billing/plan-change.ts",
      line: null,
      originalLine: 12,
      isOutdated: true,
      comments: [
        threadComment(
          "TC_f1_6_1",
          "tomas-berg",
          "2026-12-08T16:00:00Z",
          "This write is not awaited.",
          "@@ -8,4 +8,4 @@\n function legacySave(id: string, plan: Plan) {\n-  db.write(id);\n+  db.write(id, plan);\n }",
        ),
      ],
    }),
    thread({
      id: "PRT_f1_7",
      path: "src/proration/calc.ts",
      line: 5,
      isResolved: true,
      resolvedBy: "priya-nair",
      comments: [
        threadComment(
          "TC_f1_7_1",
          "priya-nair",
          "2026-12-09T08:12:00Z",
          "Please name this constant.",
          hunkTo(CALC, 3),
        ),
        threadComment(
          "TC_f1_7_2",
          ME,
          "2026-12-09T09:10:00Z",
          "Done: DAYS_IN_CYCLE.",
          hunkTo(CALC, 3),
        ),
      ],
    }),
    thread({
      id: "PRT_f1_8",
      path: "docs/proration.md",
      line: 3,
      isResolved: true,
      resolvedBy: "tomas-berg",
      comments: [
        threadComment(
          "TC_f1_8_1",
          "tomas-berg",
          "2026-12-09T12:10:00Z",
          "Typo: prorated.",
          hunkTo(DOCS, 3),
        ),
      ],
    }),
  ];
}

function f1Node(timeline: Json[], later = false): Json {
  return prNode({
    id: "PR_mine-01",
    number: 482,
    title: "Add proration for mid-cycle plan changes",
    owner: "lumen-works",
    repo: "billing-api",
    author: ME,
    body: F1_BODY,
    reviewDecision: "CHANGES_REQUESTED",
    rollup: "FAILURE",
    changedFiles: 4,
    additions: 38,
    deletions: 12,
    timeline,
    threads: later ? withReply(f1Threads()) : f1Threads(),
  });
}

/** The `later` variant of F1 adds a reply by someone else to the first thread. */
function withReply(threads: Json[]): Json[] {
  return threads.map((item) => {
    if (item.id !== "PRT_f1_1") return item;
    const comments = item.comments as { nodes: Json[]; totalCount?: number };
    return {
      ...item,
      comments: {
        ...comments,
        totalCount: (comments.totalCount ?? comments.nodes.length) + 1,
        nodes: [
          ...comments.nodes,
          threadComment(
            "TC_f1_1_3",
            "priya-nair",
            "2026-12-10T07:45:00Z",
            "Thanks, that reads clearly now.",
            hunkTo(CALC, 7),
          ),
        ],
      },
    };
  });
}

function f1(): NamedFixture[] {
  const plain = named(
    "lumen-works",
    "billing-api",
    482,
    detailFixture("lumen-works", "billing-api", 482, f1Node(f1Timeline())),
    filesFixtures("lumen-works", "billing-api", 482, f1Files()),
  );
  // The `later` variant: a comment, a review and a commit by others and one comment by me, all
  // after the first round and before the fixed clock (the inbox search has the same items).
  const later = named(
    "lumen-works",
    "billing-api",
    482,
    detailFixture(
      "lumen-works",
      "billing-api",
      482,
      f1Node(
        [
          ...f1Timeline(),
          issueComment(
            "IC_f1_4",
            "priya-nair",
            "2026-12-10T07:30:00Z",
            "One more thing: please update the changelog.",
          ),
          issueComment(
            "IC_f1_5",
            ME,
            "2026-12-10T07:35:00Z",
            "Will do, in the next push.",
          ),
          reviewItem(
            "PRR_f1_4",
            "tomas-berg",
            "COMMENTED",
            "2026-12-10T07:40:00Z",
            "The proration reads well now.",
            0,
          ),
          commitItem(
            "PRC_f1_4",
            oid(4824),
            "Update the changelog",
            "2026-12-10T07:50:00Z",
            "priya-nair",
          ),
        ],
        true,
      ),
      { variant: "later" },
    ),
    [],
    "-later",
  );
  return [...plain, ...later];
}
// ---------------------------------------------------------------------------------------------
// F2: lumen-works/web-app#1207 (awaiting my review, a fork PR). 14 files of every kind, a thread
// on a file that is not in the diff, a review by me, a pending review (dropped), a dismissed one
// and a comment by a deleted user.

const FORM = patch(8, 8, [
  " export function CheckoutForm() {",
  "-  const [errors, setErrors] = useState({});",
  "+  const errors = useValidation(schema);",
  "+  const submit = useSubmit(errors);",
  "   return (",
  "     <form onSubmit={submit}>",
]);
const VALIDATION = patch(1, 1, [
  '-import { validate } from "legacy";',
  '+import { check } from "./schema";',
  " ",
  " export function validateForm(values: Values) {",
  "-  return validate(values);",
  "+  return check(values);",
  " }",
]);
const SCHEMA = patch(0, 1, [
  '+import { object, string } from "validation-lib";',
  "+",
  "+export const schema = object({",
  "+  email: string().email(),",
  "+  postalCode: string().min(3),",
  "+});",
]);
const LEGACY = patch(1, 0, [
  "-export function validate(values: Values) {",
  "-  return Object.keys(values).length > 0;",
  "-}",
]);
const FIELD = patch(1, 1, [
  " export function Field({ label, children }: Props) {",
  "-  return <label>{label}{children}</label>;",
  "+  return (",
  "+    <label>",
  "+      {label}",
  "+      {children}",
  "+    </label>",
  "+  );",
  " }",
]);
const PACKAGE = patch(14, 14, [
  '   "dependencies": {',
  '-    "legacy": "^1.2.0",',
  '+    "validation-lib": "^3.0.1",',
  '     "react": "^19.0.0"',
]);
const DOCS_CHECKOUT = patch(1, 1, [
  " # Checkout",
  " ",
  "-Validation uses the legacy helper.",
  "+Validation uses validation-lib.",
]);
const FORM_TEST = patch(1, 1, [
  ' it("shows an error for an empty email", () => {',
  "-  expect(legacyErrors({})).toHaveLength(1);",
  "+  expect(schemaErrors({})).toHaveLength(1);",
  " });",
]);
const VALIDATION_TEST = patch(0, 1, [
  '+it("accepts a valid email", () => {',
  '+  expect(check({ email: "a@b.co" })).toEqual([]);',
  "+});",
]);
const EN = patch(3, 3, [
  '   "checkout": {',
  '-    "email": "E-mail",',
  '+    "email": "Email address",',
  // One long line (invented text) so the diff has a line that must wrap (feature 008, FR-003).
  '+    "postalCode": "Enter the postal code exactly as it appears on the parcel label, including every space and letter, so the carrier can match the address on the first attempt and nobody has to contact the customer again to correct it",',
  "   }",
]);

export function f2Files(variant?: "later") {
  return [
    restFile({
      filename: "src/checkout/form.tsx",
      patch: FORM,
      shaSeed: variant,
    }),
    restFile({ filename: "src/checkout/validation.ts", patch: VALIDATION }),
    restFile({
      filename: "src/checkout/schema.ts",
      status: "added",
      patch: SCHEMA,
    }),
    restFile({
      filename: "src/checkout/legacy-validate.ts",
      status: "removed",
      patch: LEGACY,
    }),
    restFile({
      filename: "src/checkout/Field.tsx",
      status: "renamed",
      previous: "src/checkout/Input.tsx",
      patch: FIELD,
    }),
    restFile({
      filename: "src/checkout/types.ts",
      status: "renamed",
      previous: "src/checkout/model.ts",
    }),
    restFile({ filename: "assets/checkout-banner.png", status: "added" }),
    restFile({ filename: "src/checkout/.gitkeep", status: "added" }),
    // Too large for GitHub to show: changed lines but no patch.
    restFile({
      filename: "generated/schema.gen.ts",
      additions: 4200,
      deletions: 3900,
    }),
    restFile({ filename: "package.json", patch: PACKAGE }),
    restFile({ filename: "docs/checkout.md", patch: DOCS_CHECKOUT }),
    restFile({ filename: "tests/checkout/form.test.tsx", patch: FORM_TEST }),
    restFile({
      filename: "tests/checkout/validation.test.ts",
      status: "added",
      patch: VALIDATION_TEST,
    }),
    restFile({ filename: "src/i18n/en.json", patch: EN }),
  ];
}

export function f2Timeline(): Json[] {
  return [
    commitItem(
      "PRC_f2_1",
      oid(12071),
      "Move checkout validation to validation-lib",
      "2026-12-09T09:00:00Z",
      "priya-nair",
    ),
    issueComment(
      "IC_f2_1",
      null,
      "2026-12-09T09:30:00Z",
      "This was discussed in the validation RFC.",
    ),
    reviewItem(
      "PRR_f2_me",
      ME,
      "COMMENTED",
      "2026-12-09T11:00:00Z",
      "First pass: two questions inline.",
      2,
    ),
    reviewItem("PRR_f2_pending", ME, "PENDING", "2026-12-09T11:05:00Z", "", 0),
    reviewItem(
      "PRR_f2_dismissed",
      "tomas-berg",
      "DISMISSED",
      "2026-12-09T12:00:00Z",
      "Stale after the rewrite.",
      0,
    ),
    commitItem(
      "PRC_f2_2",
      oid(12072),
      "Keep the old error messages",
      "2026-12-10T05:00:00Z",
      "priya-nair",
    ),
    issueComment(
      "IC_f2_2",
      "priya-nair",
      "2026-12-10T05:10:00Z",
      "Pushed the changes you asked for.",
    ),
  ];
}

export function f2Threads(): Json[] {
  return [
    thread({
      id: "PRT_f2_1",
      path: "src/checkout/form.tsx",
      line: 11,
      comments: [
        threadComment(
          "TC_f2_1_1",
          ME,
          "2026-12-09T11:01:00Z",
          "Is `useSubmit` memoised?",
          hunkTo(FORM, 5),
        ),
      ],
    }),
    thread({
      id: "PRT_f2_2",
      path: "src/checkout/validation.ts",
      line: 4,
      isResolved: true,
      resolvedBy: ME,
      comments: [
        threadComment(
          "TC_f2_2_1",
          ME,
          "2026-12-09T11:02:00Z",
          "Rename `check` to `validate`?",
          hunkTo(VALIDATION, 6),
        ),
        threadComment(
          "TC_f2_2_2",
          "priya-nair",
          "2026-12-09T13:00:00Z",
          "Keeping `check`: it matches the library.",
          hunkTo(VALIDATION, 6),
        ),
      ],
    }),
    thread({
      id: "PRT_f2_3",
      path: "src/checkout/schema.ts",
      line: null,
      originalLine: 3,
      isOutdated: true,
      comments: [
        threadComment(
          "TC_f2_3_1",
          "tomas-berg",
          "2026-12-09T12:30:00Z",
          "Export the inferred type as well.",
          "@@ -0,0 +1,3 @@\n+import { object } from 'validation-lib';\n+\n+export const schema = object({",
        ),
      ],
    }),
    thread({
      id: "PRT_f2_4",
      path: "src/checkout/Old.tsx",
      line: 5,
      comments: [
        threadComment(
          "TC_f2_4_1",
          "tomas-berg",
          "2026-12-09T12:40:00Z",
          "This file is gone in the PR, but the question stands.",
          "@@ -1,5 +1,5 @@\n export function Old() {\n   return null;\n }",
        ),
        threadComment(
          "TC_f2_4_2",
          "priya-nair",
          "2026-12-09T13:20:00Z",
          "Removed on purpose.",
          "@@ -1,5 +1,5 @@\n export function Old() {\n   return null;\n }",
        ),
        threadComment(
          "TC_f2_4_3",
          "tomas-berg",
          "2026-12-09T13:30:00Z",
          "Fine, then.",
          "@@ -1,5 +1,5 @@\n export function Old() {\n   return null;\n }",
        ),
      ],
    }),
    thread({
      id: "PRT_f2_5",
      path: "src/checkout/Field.tsx",
      side: "LEFT",
      line: 2,
      comments: [
        threadComment(
          "TC_f2_5_1",
          ME,
          "2026-12-09T11:04:00Z",
          "The old markup had a wrapper element; is it needed?",
          hunkTo(FIELD, 2),
        ),
      ],
    }),
  ];
}

function f2Node(timeline: Json[]): Json {
  return prNode({
    id: "PR_review-01",
    number: 1207,
    title: "Migrate the checkout form to the new validation library",
    owner: "lumen-works",
    repo: "web-app",
    author: "priya-nair",
    isFork: true,
    body: "Moves checkout validation to `validation-lib`.\n\nSee the [RFC](https://github.com/lumen-works/rfcs/pull/12).",
    reviewDecision: "REVIEW_REQUIRED",
    rollup: "SUCCESS",
    changedFiles: 14,
    additions: 420,
    deletions: 188,
    timeline,
    threads: f2Threads(),
  });
}

function f2(): NamedFixture[] {
  const plain = named(
    "lumen-works",
    "web-app",
    1207,
    detailFixture("lumen-works", "web-app", 1207, f2Node(f2Timeline())),
    filesFixtures("lumen-works", "web-app", 1207, f2Files()),
  );
  // The `later` variant: one more commit, and `form.tsx` has a new blob sha, as a push would give.
  const later = named(
    "lumen-works",
    "web-app",
    1207,
    detailFixture(
      "lumen-works",
      "web-app",
      1207,
      f2Node([
        ...f2Timeline(),
        commitItem(
          "PRC_f2_3",
          oid(12073),
          "Address the review comments",
          "2026-12-10T07:45:00Z",
          "priya-nair",
        ),
      ]),
      { variant: "later" },
    ),
    filesFixtures("lumen-works", "web-app", 1207, f2Files("later"), {
      variant: "later",
    }),
    "-later",
  );
  return [...plain, ...later];
}
// ---------------------------------------------------------------------------------------------
// F3: lumen-works/web-app#479 (mine). Hostile text: it must show as text or safe formatting only.

const HOSTILE_BODY = [
  '# Heading <img src=x onerror="window.__pwned=1">',
  "",
  "<script>window.__pwned = 1</script>",
  "",
  "[click me](javascript:window.__pwned=1)",
  "",
  '<a href="data:text/html,<script>window.__pwned=1</script>">data link</a>',
  "",
  "![tracker](https://tracker.example/pixel.png)",
  "",
  "Control characters: a\u0007b\u001Bc and a right-to-left override \u202Egnp.exe",
  "",
  "<!-- a hidden comment -->",
  "",
  "<style>body { display: none }</style>",
  "",
  "| a | b |",
  "|---|---|",
  "| `code` | **bold** |",
].join("\n");

const LOREM = "Line of filler text that makes the description very long. ";
const HOSTILE_BIG_BODY = `${HOSTILE_BODY}\n\n${LOREM.repeat(Math.ceil(100_000 / LOREM.length))}`;

const SCRIPT_PATCH = patch(1, 1, [
  " export function open() {",
  '-  return "<b>plain</b>";',
  `+  return "<script>window.__pwned = 1</script>";`,
  " }",
]);

export function f3Files() {
  return [
    restFile({ filename: "src/\u202Egnp.js", patch: SCRIPT_PATCH }),
    restFile({
      filename: `src/${"a-very-long-directory-name/".repeat(8)}dialog.tsx`,
      patch: SCRIPT_PATCH,
    }),
  ];
}

function f3(): NamedFixture[] {
  const node = prNode({
    id: "PR_mine-02",
    number: 479,
    title: "Fix focus loss when the invoice dialog reopens",
    owner: "lumen-works",
    repo: "web-app",
    author: ME,
    body: HOSTILE_BIG_BODY,
    reviewDecision: "REVIEW_REQUIRED",
    rollup: "PENDING",
    changedFiles: 2,
    timeline: [
      commitItem(
        "PRC_f3_1",
        oid(4791),
        "<script>window.__pwned = 1</script> fix focus",
        "2026-12-10T06:00:00Z",
        ME,
      ),
      issueComment(
        "IC_f3_1",
        "ev\u200Bil",
        "2026-12-10T06:10:00Z",
        HOSTILE_BODY,
      ),
      reviewItem(
        "PRR_f3_1",
        "admin\u202E",
        "COMMENTED",
        "2026-12-10T06:20:00Z",
        '<img src=x onerror="window.__pwned=1"> review text',
        0,
      ),
    ],
    threads: [],
  });
  return named(
    "lumen-works",
    "web-app",
    479,
    detailFixture("lumen-works", "web-app", 479, node),
    filesFixtures("lumen-works", "web-app", 479, f3Files()),
  );
}

// ---------------------------------------------------------------------------------------------
// F4: harbor-co/atlas#475, merged since the last fetch. F5: harbor-co/atlas#9999, not found.

function f4(): NamedFixture[] {
  const node = {
    id: "PR_mine-03",
    number: 475,
    title: "Cache tile lookups per viewport",
    url: "https://github.com/harbor-co/atlas/pull/475",
    state: "MERGED",
    merged: true,
  };
  return [
    {
      file: "post-graphql-prdetail-harbor-co-atlas-475.json",
      fixture: detailFixture("harbor-co", "atlas", 475, node),
    },
  ];
}

function f5(): NamedFixture[] {
  return [
    {
      file: "post-graphql-prdetail-harbor-co-atlas-9999.json",
      fixture: detailFixture("harbor-co", "atlas", 9999, null, {
        errors: [
          {
            type: "NOT_FOUND",
            path: ["repository", "pullRequest"],
            message:
              "Could not resolve to a PullRequest with the number of 9999.",
          },
        ],
      }),
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// F6: harbor-co/atlas#5000, not in my lists: 300 files (four REST pages, the last empty), several
// above 400 changed lines, 40 timeline items and 12 threads.

export function f6Files(): RestFile[] {
  return Array.from({ length: 300 }, (_, index) => {
    const big = index % 50 === 7;
    const count = big ? 460 : 12 + (index % 18);
    const lines = Array.from(
      { length: count },
      (__, line) => `+  const value${line} = compute(${index}, ${line});`,
    );
    return restFile({
      filename: `src/modules/m${String(index).padStart(3, "0")}/file${index}.ts`,
      status: "added",
      patch: patch(0, 1, lines),
    });
  });
}

function f6(): NamedFixture[] {
  const files = f6Files();
  const timeline = Array.from({ length: 40 }, (_, index) =>
    index % 3 === 0
      ? commitItem(
          `PRC_f6_${index}`,
          oid(50_000 + index),
          `Step ${index}: split module ${index}`,
          `2026-12-09T${String(8 + Math.floor(index / 6)).padStart(2, "0")}:${String((index % 6) * 10).padStart(2, "0")}:00Z`,
          "someone-else",
        )
      : issueComment(
          `IC_f6_${index}`,
          index % 2 === 0 ? "tomas-berg" : "priya-nair",
          `2026-12-09T${String(8 + Math.floor(index / 6)).padStart(2, "0")}:${String((index % 6) * 10).padStart(2, "0")}:00Z`,
          `Comment ${index} on the module split.`,
        ),
  );
  const threads = Array.from({ length: 12 }, (_, index) =>
    thread({
      id: `PRT_f6_${index}`,
      path: files[index * 20].filename,
      line: 3,
      isResolved: index % 3 === 0,
      resolvedBy: index % 3 === 0 ? "priya-nair" : null,
      comments: [
        threadComment(
          `TC_f6_${index}`,
          "tomas-berg",
          "2026-12-09T14:00:00Z",
          `Thread ${index}: is this module needed?`,
          "@@ -0,0 +1,3 @@\n+  const value0 = compute(0, 0);\n+  const value1 = compute(0, 1);\n+  const value2 = compute(0, 2);",
        ),
      ],
    }),
  );
  const node = prNode({
    id: "PR_big-5000",
    number: 5000,
    title: "Split the atlas modules",
    owner: "harbor-co",
    repo: "atlas",
    author: "someone-else",
    body: "Splits the modules. A very large change.",
    reviewDecision: "REVIEW_REQUIRED",
    rollup: "SUCCESS",
    changedFiles: 300,
    timeline,
    threads,
  });
  return named(
    "harbor-co",
    "atlas",
    5000,
    detailFixture("harbor-co", "atlas", 5000, node),
    filesFixtures("harbor-co", "atlas", 5000, files),
  );
}

// ---------------------------------------------------------------------------------------------

// ---------------------------------------------------------------------------------------------
// Feature 007: the two small reads of the review flow, derived from each open PR's detail fixture so
// they can never disagree with it: the target of a run (`ReviewTarget`) and the review threads
// (`ReviewThreads`). The base commit is a made-up id.

function deriveReviewFixtures(items: NamedFixture[]): NamedFixture[] {
  const derived: NamedFixture[] = [];
  for (const { fixture: item } of items) {
    const request = item.request;
    if (request.operation !== "PrDetail" || !request.variables || item.variant)
      continue;
    const { owner, name, number } = request.variables as {
      owner: string;
      name: string;
      number: number;
    };
    const data = (
      item.response.body as {
        data: { repository: { pullRequest: Json | null } };
      }
    ).data;
    const pr = data.repository.pullRequest;
    if (!pr || pr.state !== "OPEN") continue;
    const fork = pr.isCrossRepository === true;
    const target: Json = {
      id: pr.id,
      state: pr.state,
      isDraft: pr.isDraft,
      title: pr.title,
      // Feature 011: the body of lumen-works/web-app#1207 names three invented issues, only in what a
      // review run reads (the PR page's own body, and so its screenshots, stay as they were).
      body:
        owner === "lumen-works" && name === "web-app" && number === 1207
          ? `${pr.body}\n\nTracked in https://tracker.example.invalid/browse/ABC-7, https://tracker.example.invalid/browse/GHO-1 and https://tracker.example.invalid/browse/FOR-2.`
          : pr.body,
      headRefName: pr.headRefName,
      headRefOid: pr.headRefOid,
      baseRefName: pr.baseRefName,
      baseRefOid: oid(number + 100_000),
      isCrossRepository: fork,
      headRepository: {
        nameWithOwner: fork ? `forked-dev/${name}` : `${owner}/${name}`,
      },
      baseRepository: {
        nameWithOwner: `${owner}/${name}`,
        url: `https://github.com/${owner}/${name}`,
      },
      author: pr.author,
    };
    const tag = `${slug(owner)}-${slug(name)}-${number}`;
    // A second round (variant `later`): the head moved, so a submit started before it must be refused.
    derived.push({
      file: `post-graphql-reviewtarget-${tag}-later.json`,
      fixture: fixture(
        {
          method: "POST",
          path: "/graphql",
          operation: "ReviewTarget",
          variables: { owner, name, number },
        },
        {
          data: {
            repository: {
              pullRequest: { ...target, headRefOid: oid(number + 50_000) },
            },
            viewer: { login: ME },
          },
        },
        `ReviewTarget for ${owner}/${name}#${number}, a second round with a new head (fictional).`,
        { variant: "later" },
      ),
    });
    derived.push({
      file: `post-graphql-reviewtarget-${tag}.json`,
      fixture: fixture(
        {
          method: "POST",
          path: "/graphql",
          operation: "ReviewTarget",
          variables: { owner, name, number },
        },
        {
          data: { repository: { pullRequest: target }, viewer: { login: ME } },
        },
        `ReviewTarget for ${owner}/${name}#${number} (fictional).`,
      ),
    });
    const threads = (pr.reviewThreads as { nodes: unknown[] }).nodes;
    derived.push({
      file: `post-graphql-reviewthreads-${tag}.json`,
      fixture: fixture(
        {
          method: "POST",
          path: "/graphql",
          operation: "ReviewThreads",
          variables: { owner, name, number, after: null },
        },
        {
          data: {
            repository: {
              pullRequest: {
                reviewThreads: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: threads,
                },
              },
            },
          },
        },
        `ReviewThreads for ${owner}/${name}#${number} (fictional).`,
      ),
    });
  }
  return derived;
}

/** Every PR detail fixture with the file name its JSON is written under. */
export function buildNamedPrFixtures(): NamedFixture[] {
  const base = [...f1(), ...f2(), ...f3(), ...f4(), ...f5(), ...f6()];
  return [...base, ...deriveReviewFixtures(base)];
}

/** The same fixtures for the fixture stack, which serves them from memory. */
export function buildPrFixtures(): Fixture[] {
  return buildNamedPrFixtures().map((item) => item.fixture);
}

export function writePrFixtures(dir: string = FIXTURE_DIR): string[] {
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const { file, fixture: content } of buildNamedPrFixtures()) {
    writeFileSync(join(dir, file), `${JSON.stringify(content, null, 2)}\n`);
    written.push(file);
  }
  return written;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = writePrFixtures();
  console.log(`Wrote ${files.length} fixture files to ${FIXTURE_DIR}.`);
}
