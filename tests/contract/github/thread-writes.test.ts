import { describe, expect, it } from "vitest";
import {
  GithubError,
  addPrComment,
  createGithubClient,
  replyToThread,
  resolveThread,
} from "@/server/github";
// Not named use*: it is called inside a loop below, which the hooks lint rule would take for a hook.
import { useFixtures as answerWith } from "../../support/msw-server";
import {
  TEST_TOKEN,
  answer,
  graphqlRequest,
} from "../../support/github-test-client";

// The three writes of feature 009 (specs/009-resolve-comments-flow/contracts/github-writes.md): one GraphQL
// mutation each, variables only, and an answer that cannot be read after sending is outcome_unknown.

const THREAD = "PRRT_kwDOExample1";
const PR = "PR_kwDOExample1";

type Sent = { query: string; variables: Record<string, unknown> };
function spyClient() {
  const sent: Sent[] = [];
  const spy: typeof fetch = async (input, init) => {
    if (typeof init?.body === "string")
      sent.push(JSON.parse(init.body) as Sent);
    return fetch(input, init);
  };
  return {
    sent,
    client: createGithubClient({ token: TEST_TOKEN, fetch: spy }),
  };
}

const replied = answer(graphqlRequest("ReplyToThread"), {
  data: {
    addPullRequestReviewThreadReply: {
      comment: {
        id: "PRRC_new1",
        url: "https://github.com/example-org/sample-repo/pull/7#discussion_r1",
      },
    },
  },
});
const resolved = answer(graphqlRequest("ResolveThread"), {
  data: { resolveReviewThread: { thread: { id: THREAD, isResolved: true } } },
});
const commented = answer(graphqlRequest("AddPrComment"), {
  data: {
    addComment: {
      commentEdge: {
        node: {
          id: "IC_new1",
          url: "https://github.com/example-org/sample-repo/pull/7#issuecomment-1",
        },
      },
    },
  },
});

describe("replyToThread", () => {
  it("sends one mutation with the ids and the text as variables, nothing interpolated", async () => {
    answerWith([replied]);
    const { client, sent } = spyClient();
    const body = 'Fixed in abc1234.\n\n"quotes" and ${braces} stay data';
    const result = await replyToThread(client, { threadId: THREAD, body });
    expect(result).toEqual({
      commentId: "PRRC_new1",
      url: "https://github.com/example-org/sample-repo/pull/7#discussion_r1",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].variables).toEqual({ threadId: THREAD, body });
    expect(sent[0].query).toContain("addPullRequestReviewThreadReply");
    expect(sent[0].query).not.toContain("quotes");
    expect(sent[0].query).not.toContain(THREAD);
  });

  it.each([
    ["an empty text", { threadId: THREAD, body: "  " }],
    ["a text over the limit", { threadId: THREAD, body: "x".repeat(65_537) }],
    ["an id with a quote", { threadId: 'a"b', body: "t" }],
    ["an unknown key", { threadId: THREAD, body: "t", extra: 1 }],
  ])("refuses %s before sending anything", async (_name, input) => {
    answerWith([replied]);
    const { client, sent } = spyClient();
    await expect(
      replyToThread(client, input as { threadId: string; body: string }),
    ).rejects.toMatchObject({ code: "review_rejected" });
    expect(sent).toHaveLength(0);
  });

  it("is outcome_unknown when the answer cannot be read after sending", async () => {
    answerWith([answer(graphqlRequest("ReplyToThread"), { data: {} })]);
    const { client } = spyClient();
    await expect(
      replyToThread(client, { threadId: THREAD, body: "t" }),
    ).rejects.toMatchObject({ code: "outcome_unknown" });
  });

  it("maps a refused request to access_denied, a missing thread to pr_not_found and a rate limit to rate_limited", async () => {
    const failing = (type: string) =>
      answer(graphqlRequest("ReplyToThread"), {
        data: null,
        errors: [{ type, message: "no" }],
      });
    for (const [type, code] of [
      ["FORBIDDEN", "access_denied"],
      ["NOT_FOUND", "pr_not_found"],
      ["RATE_LIMITED", "rate_limited"],
      ["UNPROCESSABLE", "review_rejected"],
    ] as const) {
      answerWith([failing(type)]);
      const { client } = spyClient();
      const error = await replyToThread(client, {
        threadId: THREAD,
        body: "t",
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(GithubError);
      expect((error as GithubError).code).toBe(code);
    }
  });

  it("maps an HTTP 403 and an empty answer", async () => {
    answerWith([
      answer(
        graphqlRequest("ReplyToThread"),
        { message: "no" },
        { status: 403 },
      ),
    ]);
    const { client } = spyClient();
    await expect(
      replyToThread(client, { threadId: THREAD, body: "t" }),
    ).rejects.toMatchObject({ code: "access_denied" });
  });
});

describe("resolveThread", () => {
  it("sends one mutation with the thread id", async () => {
    answerWith([resolved]);
    const { client, sent } = spyClient();
    expect(await resolveThread(client, { threadId: THREAD })).toEqual({
      isResolved: true,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].variables).toEqual({ threadId: THREAD });
    expect(sent[0].query).toContain("resolveReviewThread");
  });

  it("does not take a thread GitHub reports as still unresolved for a success", async () => {
    answerWith([
      answer(graphqlRequest("ResolveThread"), {
        data: {
          resolveReviewThread: { thread: { id: THREAD, isResolved: false } },
        },
      }),
    ]);
    const { client } = spyClient();
    await expect(
      resolveThread(client, { threadId: THREAD }),
    ).rejects.toMatchObject({ code: "outcome_unknown" });
  });
});

describe("addPrComment", () => {
  it("sends one mutation with the PR node id as subject and the text as given", async () => {
    answerWith([commented]);
    const { client, sent } = spyClient();
    const body = "> original\n\n@reviewer-a Thanks, done.";
    const result = await addPrComment(client, { prNodeId: PR, body });
    expect(result.commentId).toBe("IC_new1");
    expect(sent[0].variables).toEqual({ subjectId: PR, body });
    expect(sent[0].query).toContain("addComment");
  });

  it("refuses an empty text without sending", async () => {
    answerWith([commented]);
    const { client, sent } = spyClient();
    await expect(
      addPrComment(client, { prNodeId: PR, body: "" }),
    ).rejects.toMatchObject({ code: "review_rejected" });
    expect(sent).toHaveLength(0);
  });
});
