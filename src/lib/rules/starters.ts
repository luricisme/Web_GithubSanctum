import type { Severity } from "@/lib/rules/limits";

// The starter rule sets (specs/006-setup-rules-models, User Story 4). Typed data shipped with the app:
// short, general guidance in English, nothing taken from real repositories or pull requests. Adding
// one copies it into an ordinary rule set; the starter itself never changes.

export type StarterRule = {
  title: string;
  severity: Severity;
  rationale: string;
  fileScope?: string[];
  goodExample?: string;
  badExample?: string;
};

export type StarterSet = {
  key: string;
  name: string;
  description: string;
  rules: StarterRule[];
};

export const STARTER_SETS: StarterSet[] = [
  {
    key: "general",
    name: "General practice",
    description: "Habits that make code easier to read, change and trust.",
    rules: [
      {
        title: "Name things for what they hold or do",
        severity: "minor",
        rationale:
          "A name is read far more often than it is written. A precise name saves the next reader a trip through the code.",
      },
      {
        title: "Keep functions small and focused",
        severity: "minor",
        rationale:
          'A function that does one thing is easier to review, test and reuse. Split it when you need an "and" to describe it.',
      },
      {
        title: "Handle errors where you can act on them",
        severity: "major",
        rationale:
          "Catching an error only to ignore it hides failures. Handle it where something useful can be done, or let it travel up with its context.",
      },
      {
        title: "Comment the why, not the what",
        severity: "nit",
        rationale:
          "Code already says what it does. A comment earns its place by explaining a decision, a constraint or a surprise.",
      },
      {
        title: "Remove dead and commented-out code",
        severity: "nit",
        rationale:
          "Version control remembers old code. Leaving it in the file adds noise and doubt about what is live.",
      },
      {
        title: "Cover the change with a test",
        severity: "major",
        rationale:
          "A change without a test is a promise nobody checks. Add or update a test that fails without the change.",
      },
    ],
  },
  {
    key: "typescript",
    name: "TypeScript",
    description: "Type safety and common pitfalls in TypeScript code.",
    rules: [
      {
        title: "Prefer unknown to any",
        severity: "major",
        rationale:
          "any switches the type checker off for everything it touches. unknown forces a check before use.",
        fileScope: ["**/*.ts", "**/*.tsx"],
        goodExample: "const data: unknown = JSON.parse(text);",
        badExample: "const data: any = JSON.parse(text);",
      },
      {
        title: "Narrow with checks, not casts",
        severity: "major",
        rationale:
          "A cast tells the compiler to trust you. A type guard or a schema check proves it at run time.",
        fileScope: ["**/*.ts", "**/*.tsx"],
      },
      {
        title: "Avoid non-null assertions",
        severity: "minor",
        rationale:
          "The ! operator hides a possible null until it fails in production. Handle the missing value instead.",
        fileScope: ["**/*.ts", "**/*.tsx"],
        goodExample: "if (user === undefined) return;\nuse(user);",
        badExample: "use(user!);",
      },
      {
        title: "Handle promise rejections",
        severity: "major",
        rationale:
          "A promise that is neither awaited nor caught fails silently. Await it, return it, or catch its error on purpose.",
        fileScope: ["**/*.ts", "**/*.tsx"],
      },
      {
        title: "Give exported functions explicit types",
        severity: "minor",
        rationale:
          "An explicit signature is a stable contract; an inferred one changes when the body does.",
        fileScope: ["**/*.ts", "**/*.tsx"],
      },
      {
        title: "Use const and readonly by default",
        severity: "nit",
        rationale:
          "Values that never change are easier to reason about. Reach for let or a mutable type only when you need it.",
        fileScope: ["**/*.ts", "**/*.tsx"],
      },
    ],
  },
  {
    key: "groovy-katalon",
    name: "Groovy and Katalon",
    description:
      "Stable, readable automated tests in Groovy for Katalon Studio.",
    rules: [
      {
        title: "Wait for a condition, not a fixed time",
        severity: "major",
        rationale:
          "A fixed delay is either too short and flaky, or too long and slow. Wait for the element or state the next step needs.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "WebUI.waitForElementVisible(findTestObject('submitButton'), 10)",
        badExample: "WebUI.delay(5)",
      },
      {
        title: "Keep each test case independent",
        severity: "major",
        rationale:
          "A test that needs another one to run first breaks when order or selection changes. Set up and clean up its own data.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Use test objects, not inline locators",
        severity: "minor",
        rationale:
          "A locator written inside a script is copied wherever it is needed. A test object is changed in one place.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Never hard-code credentials or environment addresses",
        severity: "blocker",
        rationale:
          "Secrets in a script end up in version control. Read them from a profile or the environment instead.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Name test cases for the behaviour they prove",
        severity: "nit",
        rationale:
          'A name such as "user cannot check out with an empty cart" tells the reader what broke before they open it.',
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Clean up the data a test creates",
        severity: "minor",
        rationale:
          "Leftover records make the next run behave differently. Remove what you add, even when the test fails.",
        fileScope: ["**/*.groovy"],
      },
    ],
  },
  {
    key: "security",
    name: "Security basics",
    description: "Common ways code leaks data or trusts input it should not.",
    rules: [
      {
        title: "Keep secrets out of source code",
        severity: "blocker",
        rationale:
          "A key or password committed once stays in history. Load secrets from the environment or a secret store.",
      },
      {
        title: "Validate untrusted input at the boundary",
        severity: "major",
        rationale:
          "Anything from a user, a file or another service can be malformed or hostile. Check its shape and limits where it enters.",
      },
      {
        title: "Use parameterised queries",
        severity: "blocker",
        rationale:
          "Building a query by joining strings lets input change its meaning. Pass values as parameters.",
        goodExample: 'db.query("select * from users where id = $1", [id]);',
        badExample: 'db.query("select * from users where id = " + id);',
      },
      {
        title: "Escape output for where it is shown",
        severity: "major",
        rationale:
          "Text placed in a page, a command or a query must be escaped for that place, or it can run as code.",
      },
      {
        title: "Do not log sensitive data",
        severity: "major",
        rationale:
          "Logs live longer and are read by more people than the data. Leave out passwords, tokens and personal details.",
      },
      {
        title: "Grant the least access needed",
        severity: "minor",
        rationale:
          "A narrow permission limits the damage when something goes wrong. Ask for only what the feature uses.",
      },
      {
        title: "Review every new dependency",
        severity: "minor",
        rationale:
          "A package brings its own code and its own dependencies. Check that it is needed, maintained and from a source you trust.",
      },
    ],
  },
];

export const starterByKey = (key: string): StarterSet | undefined =>
  STARTER_SETS.find((starter) => starter.key === key);
