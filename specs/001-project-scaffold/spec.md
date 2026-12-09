# Feature Specification: Project Scaffold and Quality Pipeline

**Feature Branch**: `001-project-scaffold`

**Created**: 2026-12-10

**Status**: Draft

**Roadmap**: Feature 001 from docs/product.md: Project scaffold (no dependencies).

**Input**: User description: "Project scaffold and quality pipeline. As the developer, I need a working project skeleton so that every later feature can be built and verified against the constitution from day one. The app is local-first: it runs on my machine and its server side will later talk to GitHub, git and Copilot CLI. Scope: an app that builds and runs locally with a single placeholder home page; a local PostgreSQL database ready for later features; a GitHub integration module skeleton that tests can run against recorded fixtures without calling the real API; strict type checking, linting and formatting; unit tests, integration tests, end-to-end tests, accessibility checks, visual regression screenshots at 375/768/1280px, a performance budget check (LCP < 2.5s, CLS < 0.1, INP < 200ms), and the Hallmark sloplint gate; all of these run automatically on every pull request and block merge on failure. Out of scope: design tokens, real pages, branding, Hairline figures (Design foundation feature); GitHub login, PR data and Copilot CLI calls (later features). Experience & Feel: not applicable beyond a neutral placeholder page; state this explicitly. Safety & Permissions: no writes to GitHub or git in this feature; state this explicitly."

## Clarifications

### Session 2026-12-10

- Q: Should the home page load and work when the local database is not running? → A: Yes. The home page works with the database stopped. Only the database connectivity check and integration tests need it, and they report a clear error if it is down.
- Q: Should the initial database setup create any table, or leave the database with no tables? → A: One minimal baseline table (for example, app metadata holding a schema marker). Setup creates it, and the integration test checks it and checks that a second run changes nothing.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Run the app locally from a fresh checkout (Priority: P1)

As the developer, I clone the repository on my machine, follow the documented setup, and get the app running locally with a single placeholder home page, so that every later feature has a working base to build on.

**Why this priority**: Nothing else can be built or verified until the app builds and runs. This is the minimum viable skeleton.

**Independent Test**: On a clean checkout, follow the setup steps, start the app, and open the home page in a browser. Delivers a running, reachable app.

**Acceptance Scenarios**:

1. **Given** a clean checkout and the documented prerequisites installed, **When** I run the setup and start commands, **Then** the app starts locally without errors and the home page loads in a browser.
2. **Given** the app is running, **When** I open the home page, **Then** I see one neutral placeholder page and no other pages exist.
2a. **Given** the local database is not running, **When** I start the app and open the home page, **Then** the page loads normally and shows no database error.
3. **Given** a clean checkout, **When** I run the production build, **Then** it completes without errors.
4. **Given** the setup steps, **When** I follow them, **Then** no secret, token or credential is required or committed to the repository.

---

### User Story 2 - Local database ready for later features (Priority: P1)

As the developer, I start a local database with one command, and the app can connect to it, so that later features can store app state without further infrastructure work.

**Why this priority**: Local data storage is required by later features; setting it up once, correctly, avoids rework. It depends only on the skeleton from Story 1.

**Independent Test**: Start the database, apply the initial schema (the baseline table), and run the connectivity check. Delivers a reproducible local database.

**Acceptance Scenarios**:

1. **Given** the prerequisites are installed, **When** I run the single documented database start command, **Then** a local database is running and reachable by the app.
2. **Given** the database is running, **When** I run the schema setup, **Then** it creates the baseline table and completes, and can be re-run safely with no change on the second run.
3. **Given** the database is not running, **When** the connectivity check or an integration test tries to reach it, **Then** it reports a clear, actionable error instead of crashing or hanging, and the app itself keeps running.
4. **Given** the repository, **When** I inspect it, **Then** only a placeholder connection value is committed; the real value comes from my local environment file, which is excluded from version control.

---

### User Story 3 - GitHub integration module skeleton tested against fixtures (Priority: P2)

As the developer, I have one place in the codebase through which all GitHub access will go, and its tests run against recorded fixtures, so that later features can add GitHub behavior without ever calling the real API in tests.

**Why this priority**: It fixes the contract-testing pattern before any real GitHub feature exists, but delivers no user-visible behavior itself.

**Independent Test**: Run the integration-module tests with the network disabled. They pass using only recorded fixtures.

**Acceptance Scenarios**:

1. **Given** the module skeleton, **When** its contract tests run, **Then** they use only recorded fixtures and make no call to the real GitHub API.
2. **Given** no network access, **When** the full test suite runs, **Then** every test still passes.
3. **Given** a test attempts a real outbound GitHub request, **When** the suite runs, **Then** that test fails with a clear message rather than silently reaching GitHub.
4. **Given** the skeleton, **When** I inspect it, **Then** it exposes no GitHub login, PR data retrieval or write operation.

---

### User Story 4 - Quality gates run on every pull request and block merge (Priority: P1)

As the developer, every pull request automatically runs type checking, linting, formatting, unit, integration and end-to-end tests, accessibility checks, visual regression screenshots, the performance budget check and the Hallmark sloplint gate, and a failure in any of them blocks the merge, so that every later feature is verified against the constitution from day one.

**Why this priority**: This is the core purpose of the feature. Without enforced gates, the constitution's rules are only intentions.

**Independent Test**: Open a pull request with the scaffold; confirm every check runs and reports. Then open a pull request with a deliberate violation for each check type and confirm merge is blocked.

**Acceptance Scenarios**:

1. **Given** a pull request, **When** it is opened or updated, **Then** all quality checks run automatically without any manual step.
2. **Given** a type error, lint error or formatting violation, **When** the checks run, **Then** the pull request is blocked from merging.
3. **Given** a failing unit, integration or end-to-end test, **When** the checks run, **Then** the pull request is blocked from merging.
4. **Given** the home page has an accessibility violation at WCAG 2.2 AA, **When** the accessibility check runs, **Then** the pull request is blocked from merging.
5. **Given** the home page renders differently from its approved screenshot at 375px, 768px or 1280px, **When** the visual check runs, **Then** the pull request is blocked until the change is reviewed and the screenshot is deliberately updated.
6. **Given** the home page exceeds the performance budget (LCP at or above 2.5 s, CLS at or above 0.1, or INP at or above 200 ms), **When** the budget check runs, **Then** the pull request is blocked from merging.
7. **Given** the Hallmark sloplint gate reports any FAIL on the home page, **When** the checks run, **Then** the pull request is blocked from merging; every REFLEX result must be fixed or waived with a written reason.
8. **Given** all checks pass, **When** I view the pull request, **Then** it shows every check as passed and is mergeable.
9. **Given** the developer runs the same checks on their own machine, **When** they run the documented command, **Then** results match what the pull request pipeline would report.

---

### Edge Cases

- The database is not running when the app starts: the app and home page work normally. If the database is not running when the connectivity check or integration tests run, the failure is reported with a clear message and the steps to fix it.
- The required runtime version is not installed or differs from the pinned version: setup fails early with a clear message naming the required version.
- A visual regression diff is caused by a legitimate change: the developer can review it and deliberately approve a new baseline; baselines are never updated automatically.
- A performance measurement is noisy on a slow machine: the budget check uses repeated runs so a single outlier does not flip the result, while a consistent breach still fails.
- A recorded fixture is missing or out of date: the contract test fails with a message naming the fixture, never falling back to the real API.
- A new check is added or an existing one is renamed: merge protection continues to require the full set, so a check cannot be dropped silently.
- A forked or external pull request has no access to secrets: all checks still run, because none of them require secrets.

## Experience & Feel *(mandatory)*

Not applicable beyond a neutral placeholder page. This feature defines no audience-facing design, tone, branding or reference sites. The placeholder page is intentionally plain and exists only to give the quality gates something real to check. Design tokens, branding, real pages and Hairline figures belong to the separate Design foundation feature.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

N/A. This feature performs no writes to GitHub or git, does not run Copilot CLI, and does not call the real GitHub API. The only version-control actions are the developer's own normal commits and pull requests, made outside the app. The GitHub integration module is a skeleton with no operations, and no GitHub or Copilot credentials are used, stored or required. GitHub login, PR data and Copilot CLI calls are later features that will carry their own Safety & Permissions sections.

## Requirements *(mandatory)*

### Functional Requirements

**App and local run**

- **FR-001**: The project MUST build and run locally on the developer's machine from a clean checkout using documented setup steps, with no hosted deployment.
- **FR-002**: The app MUST serve exactly one placeholder home page and no other pages.
- **FR-003**: The project MUST pin the required runtime version so that setup fails early with a clear message on a mismatched version.
- **FR-004**: No secret, token or credential MUST be required to build, run or test the project, and none MUST be committed.

**Local database**

- **FR-005**: The project MUST provide a single documented command that starts a local database for the app.
- **FR-006**: The database connection value MUST come from the local environment, the local environment file MUST be excluded from version control, and an example file with a placeholder value only MUST be committed.
- **FR-007**: The project MUST provide a versioned schema-change mechanism with one minimal baseline table (app metadata holding a schema marker) as the initial schema, and applying it MUST be repeatable without changing an already-up-to-date database. An integration test MUST verify that the baseline table exists after setup and that a second run changes nothing.
- **FR-008**: The project MUST provide a database connectivity check, and it MUST report a clear, actionable error when the database is unreachable.
- **FR-008a**: The app and the home page MUST work with the database stopped. Only the connectivity check and the integration tests require a running database, so the end-to-end, accessibility, visual, performance and sloplint checks MUST NOT depend on it.

**GitHub integration skeleton**

- **FR-009**: The project MUST provide a single module as the only place through which any GitHub access will pass, containing no operations in this feature.
- **FR-010**: The module MUST have contract tests that run only against recorded fixtures, and tests MUST NOT call the real GitHub API; any attempted real outbound GitHub call in tests MUST fail the test.
- **FR-011**: The project MUST document how a new fixture is recorded and where fixtures are stored.

**Code quality**

- **FR-012**: The project MUST enforce strict type checking, linting and formatting, each runnable by a single documented command.

**Tests and checks**

- **FR-013**: The project MUST include unit tests, integration tests and end-to-end tests, each runnable by a single documented command, with at least one passing test at each level covering the placeholder page and the module skeleton.
- **FR-014**: The project MUST run automated accessibility checks on the home page against WCAG 2.2 AA.
- **FR-015**: The project MUST run visual regression checks of the home page at 375px, 768px and 1280px widths against approved baseline screenshots, and baselines MUST only change through a deliberate, reviewed update.
- **FR-016**: The project MUST run a performance budget check on the home page that fails when LCP is 2.5 s or more, CLS is 0.1 or more, or INP is 200 ms or more.
- **FR-017**: The project MUST run the Hallmark sloplint gate on the home page, failing on any FAIL result and requiring every REFLEX result to be fixed or waived with a written reason.

**Automation and merge protection**

- **FR-018**: Every check in FR-012 to FR-017 MUST run automatically on every pull request without a manual step.
- **FR-019**: A failure in any check MUST block the pull request from merging, and the full set of required checks MUST be recorded so that none can be dropped silently.
- **FR-020**: The same checks MUST be runnable locally with documented commands that produce the same pass or fail result as the pull request pipeline.
- **FR-021**: Check results MUST identify the failing check and give enough detail (file, rule, metric value or screenshot diff) for the developer to act.

**Documentation**

- **FR-022**: The README MUST document prerequisites, setup, how to start the app and database, how to run each check, how to update visual baselines, and how to record a fixture.

### Key Entities

- **Placeholder home page**: the single page the app serves; neutral, with no real content or branding; the subject of the accessibility, visual, performance and sloplint checks.
- **Local database**: a developer-machine data store with versioned schema changes; its initial schema is the baseline table only, and it holds no user or PR data in this feature.
- **Baseline table**: a minimal app-metadata table holding a schema marker; it exists only to prove setup and repeatability, and later features add their own tables.
- **GitHub integration module**: the single, currently empty access point for GitHub; owns the recorded fixtures and contract tests.
- **Recorded fixture**: a stored sample of a GitHub response used by tests in place of the real API.
- **Quality check**: one automated gate (types, lint, format, unit, integration, end-to-end, accessibility, visual, performance, sloplint) that reports pass or fail on a pull request.
- **Visual baseline**: an approved screenshot of the home page at one of the three widths, against which later renders are compared.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer with the prerequisites installed can go from a clean checkout to the home page loading in a browser in under 15 minutes, following only the README.
- **SC-002**: The local database is started and reachable with one command, and the schema setup run twice in a row leaves the database unchanged the second time.
- **SC-003**: 100% of the checks listed in FR-012 to FR-017 run automatically on every pull request, with zero manual steps.
- **SC-004**: For each check type, a deliberate violation introduced in a test pull request blocks the merge, verified once for all ten checks before the feature is accepted.
- **SC-005**: The full test suite passes with the network disconnected, and zero requests to the real GitHub API are made during any test run.
- **SC-006**: The home page loads with LCP under 2.5 s, CLS under 0.1 and INP under 200 ms, and passes WCAG 2.2 AA automated checks with zero violations.
- **SC-007**: Approved visual baselines exist for the home page at 375px, 768px and 1280px, and an unchanged page produces zero screenshot differences across 10 consecutive runs.
- **SC-008**: The Hallmark sloplint gate reports zero FAIL on the home page.
- **SC-009**: The complete pull request pipeline finishes in under 15 minutes for the scaffold.
- **SC-010**: A repository scan finds zero committed secrets, and the repository contains only a placeholder connection value.

## Assumptions

- The developer works on a machine where the pinned runtime version, the package manager and a container runtime for the local database can be installed.
- The pull request pipeline runs on a hosted CI service tied to the repository, and branch protection that requires the checks can be enabled by the repository owner; enabling it is a manual repository setting that is documented rather than automated.
- The choices already fixed by the project constitution (framework, UI foundation, package manager, database engine, test tools and performance budget values) apply as given; this spec states the outcomes and leaves the detailed tool choices to the plan.
- Because design tokens do not exist yet, the placeholder page uses no custom styling beyond the framework defaults. Token-compliance checks begin in the Design foundation feature.
- The Hallmark sloplint gate can run against the placeholder page without design tokens; if it reports REFLEX results caused only by the missing tokens, they are waived with a written reason that points to the Design foundation feature.
- Visual baselines are generated in the same environment the pipeline uses, so local and pipeline screenshots agree; how the developer reproduces that environment locally is decided in the plan.
- Performance is measured on the production build of the home page, with repeated runs to absorb noise.
- The recorded fixtures in this feature are minimal sample responses sufficient to prove the pattern; real fixtures arrive with the features that need them.
- Out of scope: design tokens, real pages, branding and Hairline figures (Design foundation feature); GitHub login, PR data and Copilot CLI calls (later features).
