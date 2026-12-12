import { describe, expect, it } from "vitest";
import {
  buildNotice,
  deriveState,
  type DeriveInput,
  type RunInfo,
} from "@/lib/inbox/derive";
import { toInboxRow, type StoredPrLike } from "@/lib/inbox/rows";
import { inboxRowSchema, inboxViewSchema } from "@/lib/inbox/schema";

const run = (over: Partial<RunInfo> = {}): RunInfo => ({
  status: "success",
  errorCode: null,
  retryAt: null,
  finishedAt: new Date("2026-12-10T01:00:00Z"),
  ssoCount: 0,
  ...over,
});

const input = (over: Partial<DeriveInput> = {}): DeriveInput => ({
  forced: undefined,
  hasToken: true,
  hasStoredRows: true,
  visibleCount: 3,
  scopeEmpty: false,
  latest: run(),
  hasGoodRun: true,
  ...over,
});

describe("deriveState (contracts/inbox-data-and-states.md)", () => {
  it("shows the data when there is some", () => {
    expect(deriveState(input())).toBe("ready");
  });

  it("lets a forced state win", () => {
    expect(deriveState(input({ forced: "loading" }))).toBe("loading");
  });

  it("is empty-unconnected with no token and nothing stored", () => {
    expect(
      deriveState(
        input({ hasToken: false, hasStoredRows: false, hasGoodRun: false }),
      ),
    ).toBe("empty-unconnected");
  });

  it("is empty-unconnected after a connection failure with nothing stored", () => {
    for (const errorCode of [
      "token_rejected",
      "missing_scope",
      "fine_grained_token",
    ] as const) {
      expect(
        deriveState(
          input({
            hasStoredRows: false,
            hasGoodRun: false,
            latest: run({ status: "failed", errorCode }),
          }),
        ),
      ).toBe("empty-unconnected");
    }
  });

  it("is loading while the first fetch runs and nothing is stored", () => {
    expect(
      deriveState(
        input({
          hasStoredRows: false,
          hasGoodRun: false,
          latest: run({ status: "running" }),
        }),
      ),
    ).toBe("loading");
  });

  it("is failed after a failed first fetch", () => {
    expect(
      deriveState(
        input({
          hasStoredRows: false,
          hasGoodRun: false,
          latest: run({ status: "failed", errorCode: "network" }),
        }),
      ),
    ).toBe("failed");
  });

  it("keeps showing stored rows while a later fetch runs or fails", () => {
    expect(deriveState(input({ latest: run({ status: "running" }) }))).toBe(
      "ready",
    );
    expect(
      deriveState(
        input({ latest: run({ status: "failed", errorCode: "network" }) }),
      ),
    ).toBe("ready");
  });

  it("is empty-hidden when the scope leaves nothing", () => {
    expect(deriveState(input({ scopeEmpty: true, visibleCount: 0 }))).toBe(
      "empty-hidden",
    );
  });

  it("is empty-none when data exists but nothing is visible, or after an empty fetch", () => {
    expect(deriveState(input({ visibleCount: 0 }))).toBe("empty-none");
    expect(deriveState(input({ hasStoredRows: false, visibleCount: 0 }))).toBe(
      "empty-none",
    );
  });
});

describe("buildNotice", () => {
  const now = new Date("2026-12-10T02:00:00Z");
  const base = {
    lastGoodAt: new Date("2026-12-10T01:00:00Z"),
    hasStoredRows: true,
    now,
  };

  it("has no notice for a successful run, or when nothing is stored", () => {
    expect(buildNotice({ ...base, latestFinished: run() })).toBeNull();
    expect(
      buildNotice({
        ...base,
        hasStoredRows: false,
        latestFinished: run({ status: "failed", errorCode: "network" }),
      }),
    ).toBeNull();
    expect(buildNotice({ ...base, latestFinished: undefined })).toBeNull();
  });

  it("says the data is out of date after a failed run, in plain words", () => {
    const notice = buildNotice({
      ...base,
      latestFinished: run({ status: "failed", errorCode: "token_rejected" }),
    });
    expect(notice).toMatchObject({
      kind: "out_of_date",
      code: "token_rejected",
      retryAt: null,
    });
    expect(notice?.text).toContain("Showing the fetch from");
    expect(notice?.text).toContain("did not accept your token");
  });

  it("says when a rate limit ends while it is in force, and falls back to out of date after", () => {
    const future = new Date("2026-12-10T03:00:00Z");
    const limited = buildNotice({
      ...base,
      latestFinished: run({
        status: "failed",
        errorCode: "rate_limited",
        retryAt: future,
      }),
    });
    expect(limited).toMatchObject({
      kind: "rate_limited",
      retryAt: future.toISOString(),
    });
    expect(limited?.text).toMatch(/after \d{2}:\d{2}/);

    const expired = buildNotice({
      ...base,
      latestFinished: run({
        status: "failed",
        errorCode: "rate_limited",
        retryAt: new Date("2026-12-10T01:30:00Z"),
      }),
    });
    expect(expired?.kind).toBe("out_of_date");
  });

  it("explains a partial run and counts the organisations", () => {
    const notice = buildNotice({
      ...base,
      latestFinished: run({
        status: "partial",
        errorCode: "sso_required",
        ssoCount: 2,
      }),
    });
    expect(notice?.kind).toBe("partial");
    expect(notice?.text).toContain("2 organisations need you to authorise");
  });

  it("names the organisations when it knows them", () => {
    const notice = buildNotice({
      ...base,
      latestFinished: run({
        status: "partial",
        errorCode: "sso_required",
        ssoCount: 2,
        ssoOrganizations: ["acme", "globex"],
      }),
    });
    expect(notice?.text).toBe(
      "Some organisations could not be fetched: acme, globex. Authorise your token for them on GitHub.",
    );
  });
});

const stored = (over: Partial<StoredPrLike> = {}): StoredPrLike => ({
  list: "mine",
  nodeId: "PR_1",
  reviewReason: null,
  owner: "acme",
  repo: "web",
  number: 7,
  title: "A title",
  url: "https://github.com/acme/web/pull/7",
  authorLogin: "mia",
  headRef: "feature",
  baseRef: "main",
  isDraft: false,
  ciState: "passing",
  reviewState: "approved",
  unresolvedThreads: 2,
  changedFiles: 3,
  additions: 4,
  deletions: 5,
  updatedAt: new Date("2026-12-10T05:00:00Z"),
  ...over,
});

describe("toInboxRow", () => {
  const now = new Date("2026-12-10T08:00:00Z");

  it("words the times from the injected clock", () => {
    const row = toInboxRow(stored(), now);
    expect(row.updatedLabel).toBe("3 h ago");
    expect(row.updatedExact).toMatch(/UTC$/);
    expect(row.updatedAt).toBe("2026-12-10T05:00:00.000Z");
    expect(row.updatedOffsetMinutes).toBe(180);
    expect(row.id).toBe("mine:PR_1");
  });

  it("labels drafts and reviewed-then-changed PRs, and never uses the new label", () => {
    const draft = toInboxRow(stored({ isDraft: true }), now);
    expect(draft.labels).toEqual(["draft"]);
    const changed = toInboxRow(
      stored({
        list: "review",
        reviewReason: "reviewed_changed",
        isDraft: true,
      }),
      now,
    );
    expect(changed.labels).toEqual(["draft", "changed_since_my_review"]);
    expect(changed.reviewReason).toBe("reviewed_changed");
    const requested = toInboxRow(
      stored({ list: "review", reviewReason: "requested" }),
      now,
    );
    expect(requested.labels).toEqual([]);
    expect(requested.tab).toBe("review");
    for (const row of [draft, changed, requested]) {
      expect(row.labels).not.toContain("new" as never);
    }
  });

  it("produces rows that satisfy the schema, and the schema refuses another host's URL", () => {
    const row = toInboxRow(stored(), now);
    expect(inboxRowSchema.safeParse(row).success).toBe(true);
    expect(
      inboxRowSchema.safeParse({ ...row, url: "https://evil.test/x" }).success,
    ).toBe(false);
    expect(
      inboxRowSchema.safeParse({ ...row, labels: ["changed_since_my_review"] })
        .success,
    ).toBe(false);
  });
});

describe("inboxViewSchema", () => {
  it("accepts a minimal view", () => {
    const view = {
      state: "empty-none",
      rows: [],
      repositories: { mine: [], review: [] },
      lastFetch: null,
      notice: null,
      failure: null,
      links: {
        connections: "/setup/connections",
        repositories: "/setup/repositories",
        schedule: "/setup/schedule",
      },
      running: false,
    };
    expect(inboxViewSchema.safeParse(view).success).toBe(true);
    expect(
      inboxViewSchema.safeParse({
        ...view,
        state: "failed",
        failure: { code: "network", text: "GitHub could not be reached." },
      }).success,
    ).toBe(true);
    expect(inboxViewSchema.safeParse({ ...view, state: "nope" }).success).toBe(
      false,
    );
  });
});

describe("toInboxRow: newActivity (feature 004)", () => {
  const stored: StoredPrLike = {
    list: "mine",
    nodeId: "PR_1",
    reviewReason: null,
    owner: "acme",
    repo: "web",
    number: 1,
    title: "A change",
    url: "https://github.com/acme/web/pull/1",
    authorLogin: "ada",
    headRef: "feature",
    baseRef: "main",
    isDraft: false,
    ciState: "passing",
    reviewState: "pending",
    unresolvedThreads: 0,
    changedFiles: 1,
    additions: 1,
    deletions: 1,
    updatedAt: new Date("2026-12-10T07:00:00Z"),
    activity: {
      comments: ["2026-12-10T05:00:00Z", "2026-12-10T07:00:00Z"],
      reviews: ["2026-12-10T06:00:00Z"],
      commits: [],
    },
  };
  const now = new Date("2026-12-10T08:00:00Z");

  it("is all zero when the PR was never opened", () => {
    expect(toInboxRow(stored, now).newActivity).toEqual({
      comments: 0,
      reviews: 0,
      commits: 0,
    });
  });

  it("counts what came after the baseline, per kind", () => {
    const row = toInboxRow(stored, now, new Date("2026-12-10T05:30:00Z"));
    expect(row.newActivity).toEqual({ comments: 1, reviews: 1, commits: 0 });
    expect(inboxRowSchema.safeParse(row).success).toBe(true);
  });

  it("is all zero when the baseline is after everything", () => {
    const row = toInboxRow(stored, now, new Date("2026-12-10T07:30:00Z"));
    expect(row.newActivity).toEqual({ comments: 0, reviews: 0, commits: 0 });
  });

  it("caps a count at 100 and treats a row with no stored activity as zeros", () => {
    const many = {
      ...stored,
      activity: {
        comments: Array.from({ length: 130 }, (_, index) =>
          new Date(Date.UTC(2026, 11, 10, 6, index)).toISOString(),
        ),
        reviews: [],
        commits: [],
      },
    };
    expect(
      toInboxRow(many, now, new Date("2026-12-10T00:00:00Z")).newActivity
        .comments,
    ).toBe(100);
    const bare: StoredPrLike = { ...stored, activity: undefined };
    expect(
      toInboxRow(bare, now, new Date("2026-12-10T00:00:00Z")).newActivity,
    ).toEqual({ comments: 0, reviews: 0, commits: 0 });
  });
});
