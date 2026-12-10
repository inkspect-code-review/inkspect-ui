# Changelog

Record every code, fix, documentation, configuration, test and maintenance change
under `Unreleased` with its actual date. Use Added/Changed/Fixed/Removed sections
as appropriate. The package's `0.1.0` version is not a claim of a tagged release.

## Unreleased

- 2026-12-10 — Show verified source ranges on finding cards and link them to their evidence records.

- 2026-12-07 — Show closed and merged pull requests in unsuccessful reviews and give notification actions their own row.

- 2026-12-06 — Group desktop sidebar help actions in the same Help menu used on mobile.

- 2026-12-06 — Add the per-PR automatic review limit to workspace settings.

- 2026-12-05 — Collapse findings and comments resolved on GitHub in the dashboard. Exercise reopened findings, mixed-status report actions, open inline comments and report warnings in the render tests.

- 2026-12-05 — Show GitHub thread resolutions in Findings and Reviews.

- 2026-12-04 — Show when the indexed default branch has no files and how to generate a description after adding files.

- 2026-12-02 — Choose whether a Knowledge Center document applies to matching changes or every PR review.

- 2026-12-02 — Soften the hover highlight in the dashboard repository list and inset the visibility label from the row edge.

- 2026-12-02 — Show inline review comments in the pull request conversation with links to the commented lines.

- 2026-12-02 — Show the Inkspect logo on its bot's comments in pull request conversations.

- 2026-11-28 — Choose English or the pull request author’s language in workspace review settings.

- 2026-11-28 — Widen the review history repository menu to fit long repository names and restore its standard list height.

- 2026-11-28 — Highlight the current review in the history list with a theme-colored border and tinted background.

- 2026-11-28 — Expand pull request conversation cards to the available review pane width and keep short table labels and scores legible.

- 2026-11-28 — Smoothly animate repository indexing progress between reported counts.

- 2026-11-28 — Show individual pull request conversation cards, reflect merged and closed states in report overviews, and expand the changed-file browser. Increase the review repository picker height and keep behavior maps legible across dashboard themes.

- 2026-11-27 — Keep paginated review history current and preserve repository and selection when opening linked reviews.

- 2026-11-27 — Allow dashboard editions to place actions after the account security settings.
- 2026-11-27 — Include additional authorized repositories in the workspace chat picker.
- 2026-11-27 — Show additional findings and saved reviews in the standard timeline, report tabs, and SARIF export.
- 2026-11-27 — Render published review diagrams in the behavior map.

- 2026-11-28 — Show GitHub pull request states, conversations and reviewed file diffs with inline findings.

- 2026-11-28 — Allow additional read-only repositories to appear in the repository browser with their own details.

- 2026-11-28 — Use the active dashboard palette for published behavior maps and highlighted issues.

- 2026-11-28 — Load older review cards as the review history sidebar scrolls.

- 2026-11-27 — Include additional authorized repositories in the workspace chat picker.

- 2026-11-27 — Render alternate finding sources in the standard timeline with their repository choices and read-only statuses.

- 2026-11-27 — Render saved reports with optional coverage and source locations in the standard report tabs and SARIF export.

- 2026-11-27 — Display additional saved reviews in the same chronological history and selection pane.

- 2026-11-27 — Allow dashboard editions to place actions after the account security settings.

- 2026-11-27 — Choose top-to-bottom or left-to-right PR diagrams in workspace review settings.

- 2026-11-27 — Support repository labels, additional completed reports and confirmation for individual review runs.

### 2026-11-27

#### Fixed

- Give main navigation labels a consistent line height and allow long names to remain readable at larger text sizes.

- Show the pull request’s published flowchart in the review report’s Behavior map tab.

- Keep the PR diagram direction radios compact and their labels together on smaller screens.

- Hide “Mark resolved” for findings that the latest review did not detect.

- Keep Ask AI visible when the browser resizes and restore a floating window’s chosen position when space returns.

- Use the workspace theme behind the docked Ask AI panel so its outer margins match the sidebar.

#### Added

- Use Graphite, with near-black surfaces and cobalt accents, by default in browsers without a saved theme. The former default is available as Charcoal.

- Open Ask AI in a right-hand panel on wide workspaces. Pop it out into a movable window or dock it again during a conversation.

#### Changed

- Pace streamed Ask AI text for reading and keep the scroll position when reading earlier lines.

- Increase dashboard text sizes across themes and respect the browser’s preferred text size for labels, descriptions and controls.

- Refine workspace navigation spacing and active page styling, and use a borderless workspace switcher. Applications can place a widget above the account menu when the sidebar is expanded.

### 2026-11-26

#### Added

- Support repository actions in the repository detail header and configurable category filters in Usage.

- Support repository actions in Reviews, a dashboard widget below Review activity, and links to repository-filtered findings.
- Allow an overview widget to occupy two metric columns.
- Display the X sign-in option and icon when enabled.

#### Changed

- Document the Reviews request path, its rendering test and local dashboard setup in the README.

- Select custom review dates in a range calendar on the Findings page.

- Show findings in a daily activity feed with connected severity markers, group counts, relative times, inline resolution controls and file details on demand.

- Display notifications with the shadcn Base UI toast stack and open the new review composer in a modal.

#### Fixed

- Align finding status, resolution details, actions and timestamps on wide timeline rows.

- Keep overview widgets and review settings mounted when the workspace receives an updated snapshot.

### 2026-11-25

#### Changed

- Use the dashboard switches for automatic reviews and auto fix in workspace settings.
- Show the current review settings on the dashboard overview and support additional overview widgets.

#### Fixed

- Show how to review the current PR revision when a report is stale, and let users open an existing review at any stage.

- Align On and Off labels with their switches and keep the switches in place when toggled.

### 2026-11-24

#### Added

- Show workspace review settings in the dashboard sidebar with switches for automatic reviews and fixes and a full-width button to open workspace settings.

- Allow applications to supply a dashboard card that appears first in the four-card metrics row and before the getting-started panel in a new workspace.

### 2026-11-23

#### Removed

- Remove macOS Finder metadata from the repository and ignore future copies.
- Remove the Inkspect Microsoft publisher-domain association from self-hosted deployments.

#### Changed

- Show when the selected repository index is behind its default branch.

- Confirm and retry a failed or cancelled review directly from its pull request details.

- Label the initial action “Auto Fix” and the retry action “Retry Auto Fix” on a pull request review.

- Show the repository’s effective indexing size limit when indexing requires assistance.

#### Fixed

- Offer Retry review for a failed pull request review that used the server-selected model.

- Load cited code snippets only when a reader opens a source in Ask AI.

### 2026-11-22

#### Added

- Allow dashboard integrations to supply a usage summary for a finished review.

- Link dashboard metric cards to reviews, open findings and repositories.

- Add account email preferences, device management, profile editing and invitation actions. Move Usage to the account menu.

#### Fixed

- Show application-provided navigation icons in the dashboard command menu.

### 2026-11-21

#### Added

- Filter repositories by Indexed alongside Starred. Show all saved indexes as Indexed and count stars within the matching connected repositories.

- Show recorded review steps and model calls in the activity timeline, including historical steps without individual timestamps.

- Open a prefilled GitHub issue from an individual cited chat finding.
- Add a copy action to each completed assistant response in workspace chat.

#### Changed

- Display findings in a compact list with quick review-date filters for the last 7, 15 or 30 days and a custom range.

#### Fixed

- Keep the sidebar account menu visible above the expanded Ask AI window.

### 2026-11-20

#### Added

- Download recorded review findings as SARIF 2.1.0 from the dashboard.

#### Fixed

- Fetch the realtime channel when the initial dashboard overview omits it so later review events refresh the page.

### 2026-11-18

#### Fixed

- Display findings as responsive cards with readable repository and PR context, footer status actions, and separate date/severity sorting controls.

- Clarify that account linking first requires signing in with an already connected method, and omit the new provider’s icon from that confirmation button.

- Open repository details directly from dashboard repository rows and preserve the selected repository in navigation URLs.

#### Added

- Allow applications to add profile fields inside the account settings card.

- Allow applications to register additional settings tabs and customize personal settings without changing default sections.

- Allow applications to extend workspace settings and provide a settings panel.

### 2026-11-17

#### Fixed

- Show why a current-commit review cannot start and remove the waiting spinner when no review is scheduled.

- Wait for a review of the current PR head, then open that review instead of asking users to start another review.

- Accept an initial review overview to render dashboard content without a loading-layout swap; reserve recent review title space while older titles load and keep rendered timestamps consistent across time zones.

- Offer a review of the latest PR version instead of auto-fix on stale reviews; retain readiness across progress refreshes.

- Keep fix-action errors visible when background status polling succeeds, and allow repeated attempts to show the same error again.

- Avoid replaying historical auto-fix errors as new notifications when opening a review; continue reporting failures from current attempts.

#### Changed

- Upgrade Next.js and eslint-config-next to 16.4.6.
- Mark review history entries with open finding counts and severity-colored indicators, and keep a compact AI fix banner above the report tabs.
- Show score improvement advice immediately with a one-click copy action, without nested disclosures or a separate prompt preview.
- Separate review-provider selection from activation, show saved connections with explicit edit and remove actions, and add searchable provider/model pickers.

#### Added

- Allow applications to provide an About dialog as the first account-menu action, separated from account settings, in place of the sidebar version label.

- Show per-fix file approval in the existing confirmation dialog and allow explicit retries of eligible failed fixes.
- Ask for confirmation before signing out from the account menu or account onboarding.

### 2026-11-16

#### Fixed

- Keep notifications anchored to the screen when a confirmation or other Radix dialog opens, with clickable toast actions and dismiss buttons.

### 2026-11-15

#### Added

- Show a Last used badge on the most recently used sign-in method without changing button layout.

### 2026-11-06

#### Changed

- Display chat code sources as compact file tabs with one fixed-height snippet preview, keyboard navigation, and preserved citation, repository, revision and line references.

### 2026-11-05

#### Added

- Show the pull request title below the repository and PR number in Recent reviews.

- Support dashboard header announcements and a highlighted toast for celebrations.
- Show the pull request title in review details and identify a paused review holding up the queue.

- Let workspace owners and admins select which finding severities fail the GitHub review check.

- Manage ignored PR authors in workspace settings, including a shortcut to add Dependabot.

- Allow applications to supply sidebar section icons through dashboard widgets, retaining the default icons when no override is provided.

#### Fixed

- Use modal alert dialogs for destructive confirmations without expanding page content, including document/chat deletion and account-security changes.
- Use one application-wide toast outlet for authentication, reviews, repositories, chat, knowledge, members and other action results, preserving retry actions and quiet polling failures.
- Identify the active review provider and prevent saving an unchanged provider selection.
- Show workspace, logo, automatic review, provider-loading and account security results through one shared settings toast, including retryable errors and repeated notifications.
- Show sign-in failures and rate-limit warnings as dismissible toasts, with retry countdowns on sign-in buttons.
- Apply CommonJS-compatible import linting to standalone Node test fixtures while retaining the TypeScript import rule for application code.

### 2026-11-04

#### Added

- Documented the instance provider selection and refreshed shared AI transport dependencies (2026-11-04).

- Initial self-hosted dashboard and reusable UI components source snapshot with independent setup and automated checks.
- MIT license, contribution and community guidelines, security/support policies,
  issue forms, a pull-request checklist and dependency-update configuration.
- Pull-request title validation matching the review engine's commit notation.

#### Changed

- Standardized the initial commit subject and future commit/PR titles as
  `type(scope): short imperative description` (maximum 72 characters).
- Included the approved MIT license and contribution documentation in packaged
  source artifacts; removed the provisional license marker.

#### Fixed

- Show an informational empty-repository state and first-commit guidance instead of an indexing failure.
