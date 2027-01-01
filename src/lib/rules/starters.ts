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
    name: "Manual test and linked issues",
    description:
      "Compares a Katalon script with its manual test steps and the Jira issues linked to it. Needs linked Jira issues turned on for the repository, and Zephyr keys for the test steps.",
    rules: [
      {
        title: "Do every manual step in the script",
        severity: "major",
        rationale:
          "Read the issue file of the test case this script automates: the Test issue that lists this script among its files. Go through its Test steps one by one and find the action that does each step. Read the whole script and the keywords and test cases it calls, not only the diff, before you call a step missing; test data may come from a profile or a data file.\n\nReport a step with no action, an action that uses other data than the step names, and an order that changes what is tested. Write the step number and what is missing. Put all gaps that belong to one line in one comment.\n\nReport nothing when there is no issue file or it has no Test steps.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Verify every expected result",
        severity: "major",
        rationale:
          "Read the issue file of the test case this script automates: the Test issue that lists this script among its files. For each Test step with an Expected text, find the verification point (VP) that proves it. Read the whole script and the keywords and test cases it calls, not only the diff, before you call a VP missing.\n\nReport an expected result with no VP, a VP that proves less than the Expected text says, and a VP that cannot fail the test. A wait alone is not a VP: it can time out while the test goes on. Write the step number and the expected result, and comment on the line right after the action of that step. Put all gaps that belong to one line in one comment.\n\nReport nothing when there is no issue file or it has no Test steps.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "WebUI.click(findTestObject('loginButton'))\nWebUI.verifyElementText(findTestObject('userName'), 'Anna')",
        badExample:
          "WebUI.click(findTestObject('loginButton'))\nWebUI.waitForElementVisible(findTestObject('userName'), 10)",
      },
      {
        title: "Add no action or check the manual test does not have",
        severity: "minor",
        rationale:
          "Read the issue file of the test case this script automates: the Test issue that lists this script among its files. Report an action or a verification point (VP) that belongs to none of its Test steps, and say whether it is an extra action or an extra VP. Ask the author to remove it, or to update the manual test when the check is worth keeping.\n\nThese are not extra: set-up, sign-in, navigation, waits, logging, clean-up, and a workaround that names a linked defect.\n\nReport nothing when there is no issue file or it has no Test steps.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Point out open defects that affect the script",
        severity: "major",
        rationale:
          "Read the issue file of every linked issue marked OPEN DEFECT and decide whether it touches an action, a check or data of this script. Read the whole script, not only the diff.\n\nWhen it does, comment on the line it touches: what the defect does there, and whether the script will fail because of it, works around it, or passes and hides it. A workaround needs a code comment with the defect key, so it can be found and removed later. A script that hides an open defect needs a check that shows it.\n\nSay nothing about a defect that does not touch the script.",
        fileScope: ["**/*.groovy"],
      },
      {
        title: "Remove workarounds for resolved defects",
        severity: "major",
        rationale:
          "Read the issue file of every linked Bug or Defect that has a resolution. Look in the whole script for what was done because of it: a comment with its key, a skipped or commented-out step, an optional or weaker check, an extra delay.\n\nWhen the defect was fixed, ask to remove the workaround and bring back the original step or check. When the resolution says it will not be fixed, the workaround may stay. Report only a workaround you can point to in the code.",
        fileScope: ["**/*.groovy"],
        badExample:
          "// ABC-9: the message is not shown, check skipped\n// WebUI.verifyTextPresent('Saved', false)",
      },
      {
        title: "Follow what the other linked issues changed",
        severity: "minor",
        rationale:
          "A story, a task or a later comment can change the expected behaviour after the manual steps were written. Read the comments of the test case and the issue files linked to it that are not a Bug or a Defect.\n\nWhen one of them changes a step, an expected result or data this script uses, comment on the line it affects and say what changed. When it disagrees with the manual steps, say so and ask which one is right; do not choose.\n\nSay nothing about an issue that does not change the script.",
        fileScope: ["**/*.groovy"],
      },
    ],
  },
];

export const starterByKey = (key: string): StarterSet | undefined =>
  STARTER_SETS.find((starter) => starter.key === key);
