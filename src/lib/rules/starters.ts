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
    key: "manual-test",
    name: "Katalon - Align manual with automation script",
    description:
      "Goes through the manual test step by step and checks that the Katalon script handles every action and expected result. Needs linked Jira issues turned on for the repository, and Zephyr keys for the test steps.",
    rules: [
      {
        title: "Handle every manual step",
        severity: "blocker",
        rationale:
          "Read the issue file of the test case this script automates: the Test issue that lists this script among its files. The manual test is the guide: go through its Test steps one by one, in order, and find the action that handles each one. Read the whole test before you call something missing, not only the diff: the parent script, all its parts (TC1, TC2), the keywords they call and the JSON data. Match by meaning: the step numbers of the script are not those of the manual test.\n\nReport only a manual step, or a part of it, that no action handles. Write the manual step number and what is missing. Put all gaps that belong to one line in one comment.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.",
        fileScope: ["**/*.groovy"],
        goodExample:
          '// Manual step 5: add one primary beneficiary, then go to the next screen\n"Step 8: Beneficiaries - Add one primary beneficiary"\nPage.As(BeneficiariesPage)\n    .addMultipleRecords(data.Beneficiaries.Primary, 1)\n    .nextScreen()',
        badExample:
          '// Manual step 5: add one primary beneficiary, then go to the next screen\n"Step 8: Beneficiaries - Go through this screen"\nPage.As(BeneficiariesPage).nextScreen()',
      },
      {
        title: "Have a checkpoint for every expected result",
        severity: "blocker",
        rationale:
          'Read the issue file of the test case this script automates: the Test issue that lists this script among its files. The manual test is the guide: for each Test step with an Expected text, find the checkpoint that verifies it, a "VP: Verify ..." or a verify call inside a step. When one Expected text names several results, each needs a checkpoint. The label alone does not count: the call under it must check that result. Read the whole test before you call something missing, not only the diff: the parent script, all its parts (TC1, TC2), the keywords they call and the JSON data.\n\nReport only an expected result with no checkpoint, or one that is checked in part. Write the manual step number and the result that is not checked, and comment on the line right after the action of that step. Put all gaps that belong to one line in one comment.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
        fileScope: ["**/*.groovy"],
        goodExample:
          '// Manual step 7, Expected: a submission message is shown and the status is "Submitted"\n"Step 20: Submit the application"\nPage.As(SubmitPage).submitTheApplication(data.Submit)\n\n"VP: Verify the submission message is displayed"\nPage.As(SubmitPage).verifyMessages(data.Submit.Message)\n\n"VP: Verify the status of the case is \'Submitted\'"\nPage.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)',
        badExample:
          '// Manual step 7, Expected: a submission message is shown and the status is "Submitted"\n// The status is never checked\n"Step 20: Submit the application"\nPage.As(SubmitPage).submitTheApplication(data.Submit)\n\n"VP: Verify the submission message is displayed"\nPage.As(SubmitPage).verifyMessages(data.Submit.Message)',
      },
      {
        title: "Use the values of the manual test",
        severity: "blocker",
        rationale:
          'Read the issue file of the test case: the Test issue that lists this script or JSON data file among its files. When a Test step, its Data or its Expected text names an exact value, compare it with the value the script uses for that step. The value is mostly in the JSON data, which the script reads as data.Something.\n\nReport a value that differs from the manual test or is missing. Write the manual step number and both values. Say nothing when the manual test names no exact value, for example "valid input".\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
        fileScope: ["**/*.groovy", "**/*.json"],
        goodExample:
          '// Manual step 7, Expected: the status is "Submitted"\n"Submit": { "StatusOfCase": "Submitted" }',
        badExample:
          '// Manual step 7, Expected: the status is "Submitted"\n"Submit": { "StatusOfCase": "Pending" }',
      },
      {
        title: "Point out checkpoints the manual test does not have",
        severity: "nit",
        rationale:
          'Read the issue file of the test case this script automates: the Test issue that lists this script among its files. Report a checkpoint (a "VP: Verify ..." or a verify call) that belongs to none of its Test steps. Ask the author to confirm it, and to update the manual test when the checkpoint is worth keeping.\n\nThese are not extra: a check that a screen is displayed or completed on the way to the next one, and everything in the preparation and pre-condition blocks.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Follow what the other linked issues changed",
        severity: "minor",
        rationale:
          "A story, a task or a later comment can change a step or an expected result after the manual test was written. Read the comments of the test case and the issue files linked to it that are not a Bug or a Defect.\n\nReport only a change to a step, an expected result or a value that the script or its JSON data does not follow yet. Write the issue key and what changed. When the issue disagrees with the manual test, say so and ask which one is right; do not choose.\n\nDo not comment on how the script is written. Say nothing about an issue that changes no step, expected result or value.",
        fileScope: ["**/*.groovy", "**/*.json"],
      },
    ],
  },
];

export const starterByKey = (key: string): StarterSet | undefined =>
  STARTER_SETS.find((starter) => starter.key === key);
