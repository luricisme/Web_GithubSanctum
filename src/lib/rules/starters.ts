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
      "Goes through the manual test step by step and checks that the Katalon script handles every action and expected result, that its defects are noted, and that it follows what the team agreed in the comments of the linked ticket. Needs linked Jira issues turned on for the repository, and Zephyr keys for the test steps.",
    rules: [
      {
        title: "Handle every manual step",
        severity: "blocker",
        rationale:
          'Read the issue file of the test case this script automates: the Test issue that lists this script among its files. The manual test is the guide: go through its Test steps one by one, in order, and find the action that handles each one. Read the whole test before you call something missing, not only the diff: the parent script, all its parts (TC1, TC2), the keywords they call and the JSON data. Match by meaning: the step numbers of the script are not those of the manual test.\n\nReport only a manual step, or a part of it, that no action handles. Write the manual step number and what is missing. Put all gaps that belong to one line in one comment.\n\nThese are not missing:\n- a step the manual test leaves to a person, such as every step under "Part 2: MANUAL Execution";\n- a step commented out with a comment that names an open defect;\n- login details that a step names: they are data, not a step;\n- in an inflight test, a step after the deployment that the script marks "Out of scope";\n- a step that the comments of the test case, or of the ticket linked to it, agreed to drop or to do in another way, when the script follows that.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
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
          'Read the issue file of the test case this script automates: the Test issue that lists this script among its files. The manual test is the guide: for each Test step with an Expected text, find the checkpoint that verifies it, a "VP: Verify ..." or a verify call inside a step. Split an Expected text into its separate results first. Each one needs a checkpoint: three results with one checkpoint means two are missing. The label alone does not count: the call under it must check that result. Read the whole test before you call something missing, not only the diff: the parent script, all its parts (TC1, TC2), the keywords they call and the JSON data.\n\nReport only an expected result with no checkpoint, or one that is checked in part. Write the manual step number and the result that is not checked, and comment on the line right after the action of that step. Put all gaps that belong to one line in one comment.\n\nEasy to miss: no option is selected by default, a field is already filled in, the text of a warning, a choice that is kept after moving to another screen. When the checkpoint is there but its VP text does not name the section or label that the manual test names, report it as minor.\n\nThese are not missing:\n- the result of a step the manual test leaves to a person, such as every step under "Part 2: MANUAL Execution";\n- a checkpoint commented out with a comment that names an open defect;\n- in an inflight test, the result of a step after the deployment that the script marks "Out of scope";\n- a result that the comments of the test case, or of the ticket linked to it, agreed to drop or change, when the script follows that.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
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
          'Read the issue file of the test case: the Test issue that lists this script or JSON data file among its files. When a Test step, its Data or its Expected text names an exact value, compare it with the value the script uses for that step: an amount, a code, a message, a start or end position. The value is mostly in the JSON data, which the script reads as data.Something.\n\nReport a value that differs from the manual test, and a field or record that the manual test asks to check but the data does not have. Write the manual step number and both values, and ask for a screenshot: what the application shows decides which one is right. Say nothing when the manual test names no exact value, for example "valid input", or when the script uses another value that the comments of the test case, or of the ticket linked to it, agreed on.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
        fileScope: ["**/*.groovy", "**/*.json"],
        goodExample:
          '// Manual step 7, Expected: the status is "Submitted"\n"Submit": { "StatusOfCase": "Submitted" }',
        badExample:
          '// Manual step 7, Expected: the status is "Submitted"\n"Submit": { "StatusOfCase": "Pending" }',
      },
      {
        title: "Note every open defect that affects the test",
        severity: "major",
        rationale:
          'Read the issue file of every linked issue marked OPEN DEFECT and find the manual step or expected result it touches, then the script step that handles it. Read the whole test and its test case (.tc) file, not only the diff.\n\nThe action and the checkpoint stay in the script, so the test fails while the defect is open, and the defect is noted. The note is a line in TC_NOTE, in the description of the test case (.tc) file: "- BUG:KEY:StepN", with ";" between several defects ("Bug:" and "Step-N" are fine too). StepN is the step number of the script, not of the manual test. For a test in parts (TC1, TC2) the note may be in the parent or in the part.\n\nReport:\n- an open defect that touches the test and has no BUG note;\n- a BUG note with a step that is not the one the defect touches;\n- an action or checkpoint that was removed, weakened or commented out because of the defect, with no comment that names its key.\n\nWrite the defect key, the manual step number and the script step. When the .tc file is not in the diff, comment on the script line the defect touches. Say nothing about a defect that does not touch this test or has no issue file.',
        fileScope: ["**/*.groovy", "**/*.tc"],
        goodExample:
          '// .tc file; ABC-9 is open: the status of the case is not updated\nTC_NOTE:\n- Priority:Medium\n- BUG:ABC-9:Step21\n\n// Script: the checkpoint stays on\n"Step 21: Return to the case list"\nPage.As(ApplicationStartupPage).clickMyCases()\n\n"VP: Verify the status of the case is \'Submitted\'"\nPage.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)',
        badExample:
          '// .tc file: no BUG note for ABC-9\nTC_NOTE:\n- Priority:Medium\n\n// Script: the checkpoint is off and nothing says why\n"Step 21: Return to the case list"\nPage.As(ApplicationStartupPage).clickMyCases()\n\n//"VP: Verify the status of the case is \'Submitted\'"\n//Page.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)',
      },
      {
        title: "Clean up after a resolved defect",
        severity: "major",
        rationale:
          'Read the issue file of every linked Bug or Defect that has a resolution, and look in the whole test and its test case (.tc) file for what was done because of it. The note is a line in TC_NOTE, in the description of the test case (.tc) file: "- BUG:KEY:StepN", with ";" between several defects ("Bug:" and "Step-N" are fine too). StepN is the step number of the script, not of the manual test. For a test in parts (TC1, TC2) the note may be in the parent or in the part.\n\nWhen the defect was fixed, ask to:\n- remove its entry from the BUG note and keep the other defects on that line;\n- turn on again the action or checkpoint that was commented out or weakened for it;\n- remove the workaround that was added for it, such as an extra step, retry or delay.\n\nWhen the resolution says it will not be fixed, or that it is not a defect, the script may stay as it is; ask whether the manual test needs an update.\n\nReport only what you can point to: the key in a BUG note or a code comment, or a workaround whose comment describes this defect. Write the defect key and its resolution. When the .tc file is not in the diff, comment on the script line the defect touched.',
        fileScope: ["**/*.groovy", "**/*.tc"],
        goodExample:
          "// ABC-9 is fixed: no BUG note in the .tc file, and the checkpoint is on again\n\"VP: Verify the status of the case is 'Submitted'\"\nPage.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)",
        badExample:
          "// ABC-9 is fixed, but the .tc file still has this note\n- BUG:ABC-9:Step21\n\n// and the checkpoint is still off\n// ABC-9 is open: turn this checkpoint on again when it is fixed\n//\"VP: Verify the status of the case is 'Submitted'\"\n//Page.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)",
      },
      {
        title: "Point out checkpoints the manual test does not have",
        severity: "nit",
        rationale:
          'Read the issue file of the test case this script automates: the Test issue that lists this script among its files. Report a checkpoint (a "VP: Verify ..." or a verify call) that belongs to none of its Test steps, as nit, and a record in the JSON data that is only there to be checked and that no Test step asks for, as minor. Ask the author to confirm it, and to update the manual test when the checkpoint is worth keeping.\n\nThese are not extra: a check that a screen is displayed, active or completed on the way to the next one, everything in the preparation and pre-condition blocks, and a check that the comments of the test case, or of the ticket linked to it, asked for.\n\nDo not comment on how the script is written. Report nothing when there is no issue file or it has no Test steps.',
        fileScope: ["**/*.groovy", "**/*.json"],
      },
      {
        title: "Follow what was agreed in the comments",
        severity: "major",
        rationale:
          "The team discusses a test case in its comments and in the ticket linked to it. Read the issue file of the test case this script automates and the files of the issues linked to it that are not a Test, a Bug or a Defect: the description, and every comment in order (the newest is last). They can change a step, an expected result or a value after the manual test was written.\n\nSomething is agreed when it was decided, or a question was answered, and no later comment reopens it. A question or a proposal alone is not agreed.\n\nRead the whole test before you call something missing, not only the diff: the parent script, all its parts (TC1, TC2), the keywords they call and the JSON data. Report only an agreed change to a step, an expected result, a value or the test data that the script does not follow yet. Write the issue key, the date of the comment, what was agreed and what the script does now. When the manual test still says something else, add that it needs an update.\n\nSay nothing about a comment that only reports progress or a problem of the environment or an account. Do not look for the other tickets a comment mentions, and do not guess what a picture shows: it is not in the issue file. Do not comment on how the script is written.",
        fileScope: ["**/*.groovy", "**/*.json"],
        goodExample:
          '// Comment in ABC-20: "Agreed: pay by card, a bank transfer is not offered on this screen"\n"Step 9: Payment - Pay by card"\nPage.As(PaymentPage).payByCard(data.Payment.Card)',
        badExample:
          '// Comment in ABC-20: "Agreed: pay by card, a bank transfer is not offered on this screen"\n"Step 9: Payment - Pay by bank transfer"\nPage.As(PaymentPage).payByTransfer(data.Payment.Transfer)',
      },
      {
        title: "Point out questions that are still open in the comments",
        severity: "minor",
        rationale:
          "Read the comments of the test case this script automates and of the issues linked to it that are not a Test, a Bug or a Defect, in order (the newest is last). A question or a request about a step, an expected result, a value or the test data is open when no later comment answers it, or when a later comment says the problem is still there.\n\nReport an open one only when the script depends on it: the script had to choose an answer, work around it or leave something out. Comment on the line that depends on it, one comment for each question. Write the issue key, the date of the comment, the question in one sentence and what the script does now, and ask to settle it before the merge. Do not choose the answer.\n\nSay nothing about a question that was answered, that does not touch this script, or that is about the environment or an account. Do not look for the other tickets a comment mentions, and do not guess what a picture shows: it is not in the issue file.",
        fileScope: ["**/*.groovy", "**/*.json"],
      },
    ],
  },
];

export const starterByKey = (key: string): StarterSet | undefined =>
  STARTER_SETS.find((starter) => starter.key === key);
