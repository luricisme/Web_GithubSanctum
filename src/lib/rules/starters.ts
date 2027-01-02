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
  {
    key: "script-structure",
    name: "Katalon - Script structure and steps",
    description:
      "Checks how a Katalon test script is laid out: step numbers, sub-steps, labels that match their calls, the order of the flow and the tag of the test case file.",
    rules: [
      {
        title: "Number the steps in order, each number once",
        severity: "blocker",
        rationale:
          'Read the "Step N: ..." labels of the whole script from top to bottom, not only the diff. Main steps count up by one (1, 2, 3) and sub-steps count up by one inside their parent (3.1, 3.2, 3.3).\n\nReport:\n- a number that is used twice, as blocker;\n- a gap, or a number out of order, as minor.\n\nWrite the wrong number and the one it should be. When one wrong number shifts all the steps after it, write one comment for all of them. Each part of a test (TC1, TC2) counts on its own, and so do the "Step-INT" labels of a pre-condition block.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"Step 1: Login to the system"\nPage.As(LoginPage).logInBySimulator(creds.VIEW_DASHBOARD)\n\n"Step 2: Start a new case"\nPage.As(WelcomePage).startNewCase()\n\n"Step 3: Case Information - Go through this screen with valid input"\nPage.As(CaseInformationPage).completeRequiredFields(data.CaseInformation)',
        badExample:
          '"Step 1: Login to the system"\nPage.As(LoginPage).logInBySimulator(creds.VIEW_DASHBOARD)\n\n// 2 is missing\n"Step 3: Start a new case"\nPage.As(WelcomePage).startNewCase()\n\n// 3 is used twice\n"Step 3: Case Information - Go through this screen with valid input"\nPage.As(CaseInformationPage).completeRequiredFields(data.CaseInformation)',
      },
      {
        title: "Put every sub-step under its own parent step",
        severity: "blocker",
        rationale:
          'A sub-step "Step 3.2: ..." sits inside the if (true) { } block of "Step 3: ...", and its first number is the number of that parent.\n\nReport:\n- a sub-step whose first number is not the number of the step it sits in, as blocker;\n- a sub-step with no parent step around it, as minor.\n\nWrite the parent the sub-step belongs to, or the number it should have.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"Step 3: Create a new order"\nif (true) {\n    "Step 3.1: Complete the \'Product\' tab"\n    Page.As(ProductPage).completeRequiredFields(data.Product)\n\n    "Step 3.2: Complete the \'Funding\' tab"\n    Page.As(FundingPage).completeRequiredFields(data.Funding)\n}',
        badExample:
          '"Step 3: Create a new order"\nif (true) {\n    "Step 3.1: Complete the \'Product\' tab"\n    Page.As(ProductPage).completeRequiredFields(data.Product)\n\n    // sits in step 3, but has the number of step 4\n    "Step 4.1: Complete the \'Funding\' tab"\n    Page.As(FundingPage).completeRequiredFields(data.Funding)\n}',
      },
      {
        title: "Keep actions in a Step and checks in a VP",
        severity: "blocker",
        rationale:
          'A "Step N: ..." label stands for actions and a "VP: Verify ..." label for checks.\n\nReport, and ask to split it into a Step and a VP:\n- a step label that says "... and verify something";\n- an action and a check in one chain of calls;\n- a VP whose call does an action, such as completing a screen, clicking or sending.\n\nThese are fine:\n- a check that the screen is displayed or completed inside the .with { } block of a step;\n- nextScreen, actionOnPopupMessage and waitForPageLoadCompletely after the main action; they need no label of their own.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"Step 9: Submit the application"\nPage.As(SubmitPage).submitTheApplication(data.Submit)\n\n"VP: Verify the submission message is displayed"\nPage.As(SubmitPage).verifyMessages(data.Submit.Message)',
        badExample:
          '"Step 9: Submit the application and verify the message"\nPage.As(SubmitPage)\n    .submitTheApplication(data.Submit)\n    .verifyMessages(data.Submit.Message)',
      },
      {
        title: "Make the description match the call",
        severity: "blocker",
        rationale:
          'Compare the text of every "Step N: ..." and "VP: Verify ..." label with the call under it: the screen, the field, the action and the expected value. Read the keyword and the JSON data when the call alone does not tell.\n\nReport a label that names another screen, field, action or value than the call uses. A wrong label hides what the test really checks. Write what the label says and what the call does, and propose the label that fits. When the call is the wrong one, say that instead.\n\nReport only what this pull request adds or changes.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          "\"VP: Verify the 'Policy Type' dropdown is disabled\"\nPage.As(ProductPage).verifyElementState(data.Product.PolicyTypeDropdown)",
        badExample:
          "// The label is about the list of products, the call checks the 'Policy Type' dropdown\n\"VP: Verify the list of products is displayed\"\nPage.As(ProductPage).verifyElementState(data.Product.PolicyTypeDropdown)",
      },
      {
        title: "Keep the steps in the order of the business flow",
        severity: "blocker",
        rationale:
          "Follow the script as a user would: an action happens on the screen that is open, and a check comes after the action that leads to its result.\n\nReport:\n- a VP of the next screen that comes before the action that goes there;\n- an action on a screen that is not open yet, or that was already left;\n- a check of a result before the action that causes it.\n\nBefore you report, read the keyword: completeRequiredFields often goes to the next screen by itself, unless it gets needToGoNext: false. Write which step has to move, and where to.",
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"Step 4: Funding - Go through this screen with valid input"\nPage.As(FundingPage).completeRequiredFields(data.Funding, [needToGoNext: false])\nPage.As(FundingPage).nextScreen()\n\n"VP: Verify \'Features\' screen is displayed"\nPage.As(FeaturesPage).verifyPageIsDisplayed()',
        badExample:
          "\"Step 4: Funding - Go through this screen with valid input\"\nPage.As(FundingPage).completeRequiredFields(data.Funding, [needToGoNext: false])\n\n// Still on 'Funding': nextScreen comes later\n\"VP: Verify 'Features' screen is displayed\"\nPage.As(FeaturesPage).verifyPageIsDisplayed()\n\n\"Step 5: Go to 'Features' screen\"\nPage.As(FundingPage).nextScreen()",
      },
      {
        title: "Name screens and browsers the same way",
        severity: "minor",
        rationale:
          'One screen has one name in the whole script, and it is the name the application shows. In a test with several users or browsers, every step that needs it starts with the same prefix.\n\nReport:\n- two names for one screen, or one name for two screens;\n- a prefix such as "Browser 2 - " that is missing on some steps of that browser, or that is written in several ways.\n\nWrite one comment for each name, with the form to keep.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"Step 6: Browser 1 - Submit the order"\nPage.As(SummaryPage).submitOrder()\n\n"Step 7: Browser 2 - Open the \'Approval Queue\' screen"\nPage.As(ApprovalQueuePage).openQueue(data.Queue)\n\n"Step 8: Browser 2 - Approve the order on the \'Approval Queue\' screen"\nPage.As(ApprovalQueuePage).approveOrder(orderID)',
        badExample:
          '"Step 6: Browser 1 - Submit the order"\nPage.As(SummaryPage).submitOrder()\n\n"Step 7: Browser2: Open the \'Approval Queue\' screen"\nPage.As(ApprovalQueuePage).openQueue(data.Queue)\n\n// No prefix, and another name for the same screen\n"Step 8: Approve the order on the Queue page"\nPage.As(ApprovalQueuePage).approveOrder(orderID)',
      },
      {
        title: "Keep the sections and wording of a script clear",
        severity: "nit",
        rationale:
          'A test script has a "PREPARATION" section, where the data and the credentials are read, and then "TEST STEPS" with the steps.\n\nReport:\n- a section label that is missing or misspelled;\n- a spelling or grammar mistake in a step, a VP or a log message, with the corrected text;\n- a step description that joins words with other characters than a hyphen, such as "_", ">" or "|". Quotes around a name are fine.\n\nPut all wording mistakes of one script in one comment. Say nothing about a missing section in a parent script that only calls its parts, or in a shared module.',
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"PREPARATION"\nif (true) {\n    data = DataHelper.JSON.render(seedFile, [VAR_EMAIL: GlobalVariable.GMAIL_USERNAME])\n}\n\n"TEST STEPS"\n"Step 1: Beneficiaries - Go through this screen with valid input"\nPage.As(BeneficiariesPage).completeRequiredFields(data.Beneficiaries)',
        badExample:
          '// No PREPARATION and TEST STEPS, a spelling mistake, and > between the words\ndata = DataHelper.JSON.render(seedFile, [VAR_EMAIL: GlobalVariable.GMAIL_USERNAME])\n\n"Step 1: Beneficaries > Go through this screen with valid input"\nPage.As(BeneficiariesPage).completeRequiredFields(data.Beneficiaries)',
      },
      {
        title: "Fill in the tag of the test case file",
        severity: "blocker",
        rationale:
          "The <tag> of a test case (.tc) file decides which suite runs the test. Without it the test is never picked up.\n\nReport:\n- a <tag> that is missing or empty, as blocker;\n- a TC_DESCRIPTION whose text is wrapped in quotes, as nit.\n\nTo propose a tag, look at the test cases in the same folder. Say nothing about a shared module, which is not run on its own.",
        fileScope: ["**/*.tc"],
        goodExample:
          "<description>TC_DESCRIPTION: ABC-101 - Submit a new order\nTC_NOTE:\n- Priority:Medium</description>\n<name>ABC-101</name>\n<tag>PROJECT_A,Regression</tag>",
        badExample:
          '<description>TC_DESCRIPTION: "ABC-101 - Submit a new order"\nTC_NOTE:\n- Priority:Medium</description>\n<name>ABC-101</name>\n<tag></tag>',
      },
    ],
  },
  {
    key: "script-code",
    name: "Katalon - Script code quality",
    description:
      "Checks the code of a Katalon test script for mistakes that fail a run or hide a defect: credentials, variable scope, visibility, asserts, waits, retries and browsers.",
    rules: [
      {
        title: "Do not hardcode credentials",
        severity: "blocker",
        rationale:
          "Report a user name with its password, a token or a key that is written in a script or keyword. Credentials come from GlobalVariable or the credentials of the profile, where the password is stored encrypted, and a keyword decodes it with DataUtil.decodeSensitiveInfo.\n\nNever repeat the secret in the comment. Add that it has to be changed, because it stays in the history of the repository.\n\nA user name or user ID alone, used to look something up, is test data and not a credential.",
        fileScope: ["**/*.groovy"],
        goodExample:
          '"PREPARATION"\ncreds = GlobalVariable.CREDENTIALS_HUB["PROJECT_A"]\n\n"TEST STEPS"\n"Step 1: Login to the system"\nPage.As(LoginPage).logInBySimulator(creds.VIEW_DASHBOARD)',
        badExample:
          '"TEST STEPS"\n"Step 1: Login to the system"\nPage.As(LoginPage).logInUrl(GlobalVariable.URL, "tester01", "Secret123")',
      },
      {
        title: "Declare a variable where all its uses can see it",
        severity: "blocker",
        rationale:
          "A variable declared with def or a type inside a block, such as if (true) { }, exists only in that block. A variable declared that way at the top of a script is not visible inside a method, and the @TearDown method is one. Using it there stops the run with MissingPropertyException.\n\nReport:\n- a variable that is declared with def or a type inside a block and used after that block;\n- a variable that is declared with def or a type anywhere in the script and used in @TearDown.\n\nThe fix is to assign it without def, which every block and method of the script can see.\n\nSay nothing about a variable that is only assigned without def: the scripts share their data that way.",
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '"PREPARATION"\nif (true) {\n    data = DataHelper.JSON.render(seedFile, [VAR_EMAIL: GlobalVariable.GMAIL_USERNAME])\n    status = "Failed"\n}\n\n"TEST STEPS"\n"Step 1: Create a new order"\nPage.As(OrderPage).createOrder(data.Order)\nstatus = "Passed"\n\n@TearDown\ndef tearDown() {\n    Page.As(OrderPage).saveStatus(status)\n}',
        badExample:
          '"PREPARATION"\ndef status = "Failed"                 // not visible in tearDown()\nif (true) {\n    def data = DataHelper.JSON.render(seedFile, [VAR_EMAIL: GlobalVariable.GMAIL_USERNAME])\n}\n\n"TEST STEPS"\n"Step 1: Create a new order"\nPage.As(OrderPage).createOrder(data.Order)   // data ended with the block above\n\n@TearDown\ndef tearDown() {\n    Page.As(OrderPage).saveStatus(status)\n}',
      },
      {
        title: "Use isVisible when the element must be visible",
        severity: "blocker",
        rationale:
          "Perform.isPresent is true for an element that is in the page but hidden, so a check built on it passes when the user sees nothing.\n\nReport isPresent where the code, its label or its message is about something that is displayed or visible. Ask for Perform.isVisible in a condition, and for Perform.verifyElement with Expectation.Visible in a check: isVisible only returns true or false and does not fail the test.\n\nisPresent is right when a hidden element is meant, for example an upload field or a value that is only in the page.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "// In a condition\nif (Perform.isVisible(popupWarning)) {\n    Perform.click(btnClose)\n}\n\n// In a check\nPerform.verifyElement(lblConfirmation, Expectation.Visible)",
        badExample:
          "// Also true when the popup is in the page but hidden\nif (Perform.isPresent(popupWarning)) {\n    Perform.click(btnClose)\n}\n\n// Checks nothing: the result is not used\nPerform.isPresent(lblConfirmation)",
      },
      {
        title: "Use the verify methods of Perform, not assert",
        severity: "minor",
        rationale:
          "A native assert stops the test at once and writes no clear line in the report. The verify methods of Perform log the actual and the expected value and follow the failure handling.\n\nReport an assert statement in a script or keyword. Propose Perform.verifyMatch(actual, expected), or Perform.verifyEqual(actual, expected, FailureHandling.CONTINUE_ON_FAILURE). Look at the signature in this repository first: in most of them verifyEqual does not work without the failure handling.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "String actualStatus = Perform.getText(lblStatus)\nPerform.verifyMatch(actualStatus, data.Submit.StatusOfCase)",
        badExample:
          "String actualStatus = Perform.getText(lblStatus)\nassert actualStatus == data.Submit.StatusOfCase",
      },
      {
        title: "Wait for a condition, not for a fixed time",
        severity: "minor",
        rationale:
          "A fixed delay is too short on a slow day and wasted time on all others.\n\nReport Thread.sleep and WebUI.delay, and name what to wait for instead: Perform.waitElement for an element, Perform.waitUntil for any other condition, or the wait of this repository for loading icons and page load.\n\nPerform.waitElement does not fail the test when the time is over, so a checkpoint must still follow it.\n\nA short delay with a comment that says why no condition can be used is fine.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "Perform.click(btnSave)\nPerform.waitElement(lblSaved, ElementState.Visible, GlobalVariable.LONG_TIMEOUT)\nPerform.verifyElement(lblSaved, Expectation.Visible)",
        badExample:
          "Perform.click(btnSave)\nThread.sleep(10000)\nPerform.verifyElement(lblSaved, Expectation.Visible)",
      },
      {
        title: "Give evidence for a retry or workaround",
        severity: "minor",
        rationale:
          "A retry or workaround can hide a real defect. It needs evidence: a ticket, a run log or a screenshot, named in a code comment or in the description of the pull request.\n\nReport as minor a new retry, workaround or if (...isDisplayed()) around a screen that shows up only sometimes, when there is no evidence. Ask whether it also happens by hand.\n\nReport as blocker a retry that presses Next again and again and does not look at the error message on the screen. It has to stop and fail as soon as the screen shows an error.",
        fileScope: ["**/*.groovy"],
        goodExample:
          "// ABC-12: the 'Notice' screen shows up for some accounts only, the run log is in the ticket\nif (Page.As(NoticePage).isDisplayed()) {\n    Page.As(NoticePage).nextScreen()\n}",
        badExample:
          "// No reason given, and an error on 'Funding' is never noticed\nPerform.waitUntil({\n    Page.As(FundingPage).nextScreen()\n    return Page.As(FeaturesPage).isDisplayed()\n}, GlobalVariable.LONG_TIMEOUT)",
      },
      {
        title: "Close extra browsers safely in TearDown",
        severity: "blocker",
        rationale:
          "A test that opens a second browser closes it in @TearDown, which also runs when the test fails half-way. The browser may not exist by then. Browser.closeAllBrowsers() takes care of that; any other way of closing one needs a null check first.\n\nReport:\n- a browser that @TearDown closes with no null check, as blocker;\n- a second browser that nothing closes, as minor;\n- a browser that is closed in the body of the test, as minor: ask for the reason, or to move it to @TearDown.\n\nDo not ask for a @TearDown when the test opens nothing that needs cleaning up. Do not ask to set an old value back when leaving the new one is the purpose of the test.",
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          "\"Step 7: Browser 2 - Open the 'Approval Queue' screen\"\nBrowser.setupNewBrowserAndSwitchTo(GlobalVariable.URL, 2)\n\n@TearDown\ndef tearDown() {\n    Browser.closeAllBrowsers()\n}",
        badExample:
          "\"Step 7: Browser 2 - Open the 'Approval Queue' screen\"\nBrowser.setupNewBrowserAndSwitchTo(GlobalVariable.URL, 2)\nsecondDriver = Browser.getDriver(2)\n\n@TearDown\ndef tearDown() {\n    // Fails when the test stopped before step 7\n    secondDriver.quit()\n}",
      },
      {
        title: "Remove code that is not needed",
        severity: "minor",
        rationale:
          "Report, as minor:\n- an import, a variable or a method that nothing uses; look through the whole file first;\n- an if (true) { } around one single action;\n- a comment that only repeats the code, and code that is commented out with no reason;\n- a method whose name does not say what it does.\n\nReport, as nit:\n- several calls in a row that each start with Page.As of the same page: propose one chain or .with { };\n- each on a list where nothing uses the result: this team writes forEach.\n\nPut all findings of one kind in a file in one comment. Report only what this pull request adds or changes.",
        fileScope: ["**/*.groovy"],
        goodExample:
          '"Step 5: Coverage - Go through this screen with valid input"\nPage.As(CoveragePage).with {\n    verifyPageIsDisplayed()\n    completeRequiredFields(data.Coverage)\n    verifyPageCompletionCheck()\n}',
        badExample:
          'import pages.common.CommonPage   // not used\n\n"Step 5: Coverage - Go through this screen with valid input"\nif (true) {\n    // complete required fields\n    Page.As(CoveragePage).completeRequiredFields(data.Coverage)\n}',
      },
    ],
  },
  {
    key: "json-data",
    name: "Katalon - JSON test data",
    description:
      "Checks the JSON data of a Katalon test together with the script that reads it: keys, VAR_ placeholders, duplicates, personal data, stray spaces and data that nothing uses.",
    rules: [
      {
        title: "Keep the keys of the script and the JSON the same",
        severity: "blocker",
        rationale:
          "For each data.X.Y that the script reads, find the key in the JSON files that the script renders. A test can have several files that are added together (data = dataP1 + dataP2), and a key is case-sensitive.\n\nReport:\n- a key that the script reads and no file has;\n- a key that this pull request renames, moves or removes in the JSON while the script, another part of the test or another test still reads the old one.\n\nWrite the key, the line that reads it and the file where it should be. Read the files themselves before you report, not only the diff. Say nothing about a key that is read with a default or a null check.",
        fileScope: ["**/Scripts/**/*.groovy", "**/*.json"],
        goodExample:
          '// JSON\n"Beneficiaries": {\n  "Primary": [{ "Type": "text", "Label": "First Name", "Value": "Anna" }]\n}\n\n// Script\nPage.As(BeneficiariesPage).completeRequiredFields(data.Beneficiaries.Primary)',
        badExample:
          '// JSON: the key was renamed\n"Beneficiaries": {\n  "PrimaryBeneficiary": [{ "Type": "text", "Label": "First Name", "Value": "Anna" }]\n}\n\n// Script: still reads the old key and gets null\nPage.As(BeneficiariesPage).completeRequiredFields(data.Beneficiaries.Primary)',
      },
      {
        title: "Pass every VAR_ placeholder to render",
        severity: "blocker",
        rationale:
          'A "${VAR_NAME}" in the JSON gets its value from the map that the script passes to DataHelper.JSON.render for that same file.\n\nReport:\n- a placeholder in the JSON that the script does not pass, as blocker: the run stops, or types the placeholder itself;\n- a VAR_ that the script passes and the file does not use, as minor.\n\nCheck each file with its own render call. When a test has parts (TC1, TC2), check the parent and every part that renders the file on its own. A file that is read with DataHelper.JSON.reader fills in no placeholder at all.',
        fileScope: ["**/Scripts/**/*.groovy", "**/*.json"],
        goodExample:
          '// JSON\n"LastName": "${VAR_LASTNAME}",\n"Email": "${VAR_EMAIL}"\n\n// Script\ndata = DataHelper.JSON.render(seedFile, [\n    VAR_LASTNAME: DateTimeHelper.nowByLetter(),\n    VAR_EMAIL: GlobalVariable.GMAIL_USERNAME\n])',
        badExample:
          '// JSON\n"LastName": "${VAR_LASTNAME}",\n"Email": "${VAR_EMAIL}"\n\n// Script: VAR_EMAIL is not passed, and nothing uses VAR_PHONE\ndata = DataHelper.JSON.render(seedFile, [\n    VAR_LASTNAME: DateTimeHelper.nowByLetter(),\n    VAR_PHONE: GlobalVariable.PHONE_NUMBER\n])',
      },
      {
        title: "Write valid JSON with no duplicates",
        severity: "blocker",
        rationale:
          "Report as blocker:\n- a key that appears twice in the same object: the last one wins and the first is lost without a word;\n- JSON that cannot be parsed, such as a missing comma, quote or bracket.\n\nReport as minor:\n- a comma after the last item;\n- two identical items in one list;\n- one field that is set twice in one list with different values, unless the screen asks for it twice (another Index or Section).\n\nRead the whole object in the file before you report: the diff may show only a part of it.",
        fileScope: ["**/*.json"],
        goodExample:
          '"Owner": {\n  "FirstName": "Anna",\n  "Address": { "City": "Birmingham", "State": "AL" }\n}',
        badExample:
          '"Owner": {\n  "FirstName": "Anna",\n  "Address": { "City": "Birmingham" },\n  "Address": { "State": "AL" },\n}\n// The first Address is lost, and there is a comma after the last item',
      },
      {
        title: "Do not hardcode SSN, email, phone or password",
        severity: "blocker",
        rationale:
          "Values that must be unique, belong to a person or are secret come from the script, through a placeholder.\n\nReport:\n- a fixed SSN for a new person: the system refuses it as a duplicate on a later run. Propose DataUtil.generateRandomSSN() when this repository has it;\n- a fixed email address or phone number that the test writes to or reads from: propose a GlobalVariable;\n- a password that is not encrypted. Do not repeat it in the comment.\n\nLook at the label as well as the key: the value of a field labelled SSN or Phone counts, also when it is written without dashes.\n\nThese are fine: a value that looks up a record that is already in the system, such as the SSN of an agent, and an email address that is only a user ID. When you cannot tell, ask.",
        fileScope: ["**/Scripts/**/*.groovy", "**/*.json"],
        goodExample:
          '// JSON\n{ "Type": "text", "Label": "Social Security No.", "Value": "${VAR_SSN}" },\n{ "Type": "text", "Label": "E-Mail Address", "Value": "${VAR_EMAIL}" }\n\n// Script\ndata = DataHelper.JSON.render(seedFile, [\n    VAR_SSN: DataUtil.generateRandomSSN(),\n    VAR_EMAIL: GlobalVariable.GMAIL_USERNAME\n])',
        badExample:
          '{ "Type": "text", "Label": "Social Security No.", "Value": "123-45-6789" },\n{ "Type": "text", "Label": "E-Mail Address", "Value": "anna.test@example.com" }',
      },
      {
        title: "Keep labels and values free of stray spaces",
        severity: "blocker",
        rationale:
          'The keywords find a field by its label and compare the exact value, so a space that nobody sees makes them miss the field or fail the check.\n\nReport a label or value (Label, LabelText, Value, Section, Message and similar) with a space at the start or the end, two or more spaces in a row, a tab or a non-breaking space. Write where it is, for example "a space after the question mark", because it cannot be seen in the comment.\n\nPut all of them in one file in one comment.',
        fileScope: ["**/*.json"],
        goodExample:
          '{ "Type": "radio", "Label": "Are there additional owners?", "Value": "No" }',
        badExample:
          '// A space after the question mark, and two spaces between the words\n{ "Type": "radio", "Label": "Are there  additional owners? ", "Value": "No" }',
      },
      {
        title: "Use the data and locator of the right screen",
        severity: "blocker",
        rationale:
          "Each step reads the part of the data that belongs to its own screen, and each field points at its own control.\n\nReport as blocker:\n- a step that passes the data of another screen or person;\n- a field whose label and LocatorPattern are about different controls;\n- data that contradicts what the script does, such as a product that has no electronic signature in a script that signs electronically.\n\nReport as minor one part of the data that several screens share with no comment that says why.\n\nThe test would fill in or check the wrong field, or pass without checking. When you are not sure that the two belong together, ask the author.",
        fileScope: ["**/Scripts/**/*.groovy", "**/*.json"],
        goodExample:
          '// Script\n"Step 6: Joint Owner - Go through this screen with valid input"\nPage.As(JointOwnerPage).completeRequiredFields(data.JointOwner)\n\n// JSON\n{ "LabelText": "Email Address", "LocatorPattern": "input[name=\'EmailAddress\']" }',
        badExample:
          '// Script: the data of the joint owner on the screen of the owner\n"Step 5: Owner - Go through this screen with valid input"\nPage.As(OwnerPage).completeRequiredFields(data.JointOwner)\n\n// JSON: the email field points at the phone control\n{ "LabelText": "Email Address", "LocatorPattern": "input[name=\'PhoneHome\']" }',
      },
      {
        title: "Keep expected values in the JSON",
        severity: "minor",
        rationale:
          "A value that a checkpoint compares with, such as a status, a message or an amount, is test data and belongs in the JSON. There it can be compared with the manual test and changed in one place.\n\nReport a status, message, amount or date that is written in the call of a check. Propose a key for it next to the data of that screen.\n\nThese are fine in the script: the name of a screen or section, an option of the keyword, and a value that the script works out itself.",
        fileScope: ["**/Scripts/**/*.groovy"],
        goodExample:
          '// JSON\n"Submit": { "StatusOfCase": "Submitted" }\n\n// Script\n"VP: Verify the status of the case is \'Submitted\'"\nPage.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, data.Submit.StatusOfCase)',
        badExample:
          '"VP: Verify the status of the case is \'Submitted\'"\nPage.As(ViewMyCasesPage).verifyMyCaseStatusInCaseSection(firstName, lastName, "Submitted")',
      },
      {
        title: "Remove data that is not used or repeated",
        severity: "minor",
        rationale:
          "Report, as minor, a key in the JSON that no script reads. Search all scripts for the file name first, because several tests can share one file, and look for the key in the parent script, its parts and the keywords.\n\nReport, as nit:\n- two blocks with the same content under different keys: propose one key;\n- an object that only wraps another one and adds nothing.\n\nA call that passes the whole data object, such as prepareOrder(data), can read any key. Open that keyword before you call a key unused. Put all unused keys of one file in one comment. Report only what this pull request adds or changes.",
        fileScope: ["**/*.json"],
        goodExample:
          '// JSON\n"Coverage": [{ "Type": "text", "Label": "Base Face Amount", "Value": "1000000" }]\n\n// Script\nPage.As(CoveragePage).completeRequiredFields(data.Coverage)',
        badExample:
          '// JSON: no script reads CoverageOld\n"Coverage": [{ "Type": "text", "Label": "Base Face Amount", "Value": "1000000" }],\n"CoverageOld": [{ "Type": "text", "Label": "Base Face Amount", "Value": "500000" }]\n\n// Script\nPage.As(CoveragePage).completeRequiredFields(data.Coverage)',
      },
    ],
  },
  {
    key: "keywords",
    name: "Katalon - Keywords and page objects",
    description:
      "Checks changes to the keywords (page objects) that many Katalon tests share: callers that would break, reruns, logic bugs, locators and conventions.",
    rules: [
      {
        title: "Check every caller before changing a method",
        severity: "blocker",
        rationale:
          "Many tests share one keyword. Report a change that can break a caller:\n- another default value, also one read with getOrDefault;\n- a method that is renamed or removed;\n- a parameter that is removed, moved or made required.\n\nSearch the whole project for the method, in Keywords and in Scripts, also in pages that extend this one. Write how many callers there are, name up to five of them, and say which ones this pull request does not update.\n\nA new optional parameter with a default, a new method, and an old method that is kept with @Deprecated and still works are safe. Propose one of these instead.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          '// New behaviour is optional, every caller works as before\nCommonPage selectOption(String label, String value, Map options = [:]) {\n    String selectBy = options.getOrDefault("SelectBy", "Label")\n    Perform.selectDropdownBy(dropdownOf(label), selectBy, value)\n    return this\n}',
        badExample:
          '// The default was "Label": every caller that does not pass SelectBy now selects in another way\nCommonPage selectOption(String label, String value, Map options = [:]) {\n    String selectBy = options.getOrDefault("SelectBy", "Value")\n    Perform.selectDropdownBy(dropdownOf(label), selectBy, value)\n    return this\n}',
      },
      {
        title: "Show a rerun for a changed shared keyword",
        severity: "blocker",
        rationale:
          "Read the description of the pull request and look for links to job runs.\n\nReport:\n- a changed method that several tests use, when there is no link to a run of at least one existing test for each client that uses it, as blocker;\n- a changed locator in an existing keyword, when no related test was run again, as minor.\n\nSearch for the callers and name one test for each client that would be a good rerun. Write one comment for the whole pull request, on the first changed method.\n\nA new method that nothing used before needs no rerun of other tests.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "// Description of the pull request\nChanged: CommonPage.selectOption, used by clients A and B\nJob runs:\n- ABC-101 (client A): passed, link to the run\n- XYZ-202 (client B): passed, link to the run",
        badExample:
          "// Description of the pull request\nChanged: CommonPage.selectOption\nJob runs:\n- none",
      },
      {
        title: "Fix logic bugs in a keyword",
        severity: "major",
        rationale:
          "Read each new or changed method as code and look for real bugs:\n- the wrong variable, or a parameter that is never used;\n- a wrong return value, or a missing return this that breaks the chain;\n- no handling of null or of an empty list;\n- an index that is off by one;\n- code that is never reached;\n- an exception that is caught and ignored, so the test goes on after a failure.\n\nReport only what you can show with a concrete case: this input, this wrong result. Use blocker when a test would pass although the application is wrong.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "OrderPage verifyOrderStatus(String orderId, String expectedStatus) {\n    def lblStatus = locator(\"tr:has-text('${orderId}') .status\")\n    Perform.verifyTextContains(lblStatus, expectedStatus)\n    return this\n}",
        badExample:
          'OrderPage verifyOrderStatus(String orderId, String expectedStatus) {\n    try {\n        // orderId is never used: this is the status of the first row\n        Perform.verifyTextContains(locator("tr .status"), expectedStatus)\n    } catch (Exception ignored) {\n        // The test goes on and passes\n    }\n}',
      },
      {
        title: "Keep actions and checks in separate methods",
        severity: "blocker",
        rationale:
          'A page object has its sections in this order: "Page Objects", "Page Actions", "Page Assertions", nested classes. An action changes something in the application, an assertion only checks.\n\nReport:\n- a method named verify... in the section Page Actions, as blocker;\n- a method that does an action and also checks a result, as minor: propose two methods;\n- sections that are missing or in another order, as nit.\n\nA wait or a check that an action needs to work, such as waiting until a button is enabled, is part of the action.',
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "//********* Page Actions\nFundingPage completeFunding(Map data) {\n    completeRequiredFields(data.Fields)\n    return this\n}\n\n//********* Page Assertions\nFundingPage verifyFundingStatus(String expectedStatus) {\n    Perform.verifyTextContains(lblStatus, expectedStatus)\n    return this\n}",
        badExample:
          "//********* Page Actions\nFundingPage completeAndVerifyFunding(Map data) {\n    completeRequiredFields(data.Fields)\n    Perform.verifyTextContains(lblStatus, data.Status)\n    return this\n}",
      },
      {
        title: "Use stable locators, written once",
        severity: "minor",
        rationale:
          "Report a locator that breaks with a small change of the page:\n- an absolute XPath that starts at html or goes down through every level;\n- a fixed position, such as the second button or the third row, when a text or attribute could find the element;\n- an ID that the application generates, with a number that changes.\n\nPropose a locator with a stable attribute or text, in the form this repository uses. A position that comes from a parameter is fine.\n\nAlso report the same long locator written in several methods: propose one page object, or one method with a parameter.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "def btnSubmit = locator(\"input[value='Submit']\")\ndef txtOrderId = locator(\"td:has(span:text('Order ID')) + td input\")\ndef txtAmount = locator(\"[id*='_amount']\")",
        badExample:
          'def btnSubmit = locator("(//button)[2]")\ndef txtOrderId = locator("//div[3]//table//tr[4]//td[2]//input")\ndef txtAmount = locator("#ctl00_12345_amount")',
      },
      {
        title: "Do not hardcode values, timeouts or passwords",
        severity: "minor",
        rationale:
          "A keyword works for every test that calls it, so what differs between tests is a parameter.\n\nReport:\n- a name, status or other test value that is written in a method, as minor: propose a parameter;\n- a timeout written as a number, as minor: propose the constant this repository uses, TimeOut.LONG_TIMEOUT or GlobalVariable.LONG_TIMEOUT. Look at the other keywords to see which one;\n- a password that is typed in as plain text, or not decoded with DataUtil.decodeSensitiveInfo, as blocker. Do not repeat it in the comment.\n\nThe fixed text of a control that is always the same, such as the Save button of the page, may stay in its locator.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "CommonPage clickButton(String value) {\n    def btn = locator(\"input[value='${value}']\")\n    Perform.waitElement(btn, ElementState.Visible, GlobalVariable.LONG_TIMEOUT)\n    Perform.click(btn)\n    return this\n}",
        badExample:
          "CommonPage clickApproveOrder() {\n    def btn = locator(\"input[value='Approve Order 1001']\")\n    Perform.waitElement(btn, ElementState.Visible, 30)\n    Perform.click(btn)\n    return this\n}",
      },
      {
        title: "Follow the Groovy conventions",
        severity: "nit",
        rationale:
          "Report, in lines this pull request adds or changes:\n- def where the type is known: use String, Map, List or the page type;\n- a semicolon at the end of a line;\n- a closure that uses it instead of a named parameter;\n- a method that returns a value with no return;\n- a tab, or an indent that is not 4 spaces;\n- a name in the wrong form: camelCase for methods and variables, PascalCase for classes, UPPER_CASE for constants.\n\ndef is fine for page objects made with locator. Leave the length of lines to the linter. Put all of them in one file in one comment.",
        fileScope: ["**/Keywords/**/*.groovy"],
        goodExample:
          "List<String> getOrderIds(List<Map> records) {\n    return records.collect { Map record -> record.OrderId as String }\n}",
        badExample:
          "def GetOrderIds(records) {\n  records.collect { it.OrderId };\n}",
      },
    ],
  },
];

export const starterByKey = (key: string): StarterSet | undefined =>
  STARTER_SETS.find((starter) => starter.key === key);
