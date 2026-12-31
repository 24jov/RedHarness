# RedHarness v2 guidance

RedHarness is a community fork of [OpenHack](https://github.com/openhackai/OpenHack) v2.1.1, focused on deeper, evidence-first pentesting. This file began as upstream's `AGENTS.md` and is kept in sync with it; where it says RedHarness, upstream says OpenHack. Changes that are specific to the fork live in `docs/RELEASING.md`, the README and the roadmap.

## Scope

This repository contains the local Bun/TypeScript CLI, its React/Vite dashboard, and two harnesses. The dashboard binds to loopback and stores scans, pentests, findings, settings, and credentials under the user's `.redharness` directory.

## Layout

- `src/harnesses/code-scanning/`: the source-scanning harness (TypeScript). Keep source scanning here. It reads code and never runs it: the proof of concept it writes for a confirmed finding is text for the user to run themselves; nothing may claim it was run.
- `src/harnesses/pentest/`: the pentest harness. `engine/` is the Python engine (its own `pyproject.toml`, tests, and Dockerfiles). The engine runs in its own container (`docker/runner.Dockerfile`), so users need Docker but no Python; the TypeScript files beside it find Docker, pull or build the images (`images.ts`), run the engine (`runner.ts`), and store engagements, runs, and triage (`pentests.ts`).
- `src/core/`: app services shared by both harnesses (workspace, chats, credentials, file storage).
- `src/providers/`, `src/server/`, `src/cli/`, `src/shared/`: model providers, the loopback API, the CLI, and contracts shared with `web/`.
- `tests/` mirrors `src/`; the Python engine's tests live in `src/harnesses/pentest/engine/tests/`.

Do not add account requirements, deployment secrets, other scanning engines, or automatic remediation. Pentests run only against targets the user confirms they are authorized to test; keep that confirmation required.

## RedHarness account and hosted services

RedHarness must stay fully usable with no account: scanning, pentesting, findings and the dashboard never need a sign-in. The one exception to "everything is local" is the optional RedHarness account (`src/core/account.ts`, Settings → RedHarness account), which unlocks services RedHarness hosts for the local app. Today that is one service, the mailbox. The account is off unless `REDHARNESS_ACCOUNT=1` (`accountEnabled()` in `src/core/workspace.ts`): with it off, the account routes answer 404 and the dashboard hides the sign-in and the mailbox note, until the app's mailbox routes are live.

- **Sign-in** is the RedHarness app's device-code flow (`POST /api/cli/auth`, then `/api/cli/auth/poll`). The person clicks Sign in with RedHarness, approves the code in their browser, and the token for the organization they chose is saved owner-only in `account.json` under the data folder. `REDHARNESS_APP_URL` points a development build at another app; it must be https, or http on localhost.
- **The account token goes to the RedHarness app and nowhere else.** Never return it from the dashboard API, and never put it in a report, a log, a model prompt, an engagement file or a container. A sign-in belongs to the app that issued it: under another `REDHARNESS_APP_URL` the install is signed out.
- **Mailbox.** When signed in, a pentest run asks the app for receive-only inbox addresses (`POST /api/mailbox/addresses`) and gets back the addresses and a read token that reads mail to those addresses only. Only that read token reaches the engine (`mailbox` in the engagement file). The engine's `mailbox.py` polls for mail and copies it into the sandbox at `/work/engagement/mailbox/inbox.json`; the sandbox has no route to the mailbox and never sees a token. A run that cannot get addresses says why and carries on without them.
- **What leaves the machine:** the sign-in exchange, the request for addresses (a count and a label made from the target's host), and the polling for mail. Mail to those addresses is received and kept by RedHarness. Source code, targets beyond that label, findings, reports and model keys are never sent to RedHarness.
- Mail is written by the target or by a stranger. The tester is told to treat it as data, and the dashboard's activity names the sender and recipient, not the content.
- Adding another hosted service needs the same shape: optional, behind this sign-in, a failure never blocks local work, and what it sends is documented here and in the README. Do not add telemetry beyond the install and update event below.
- **Updates** (`src/core/updates.ts`). RedHarness asks GitHub for the latest release, and on request downloads it, checks its published SHA-256 and its signature, confirms it runs, and renames it over the installed executable; the dashboard then restarts on it. Every release archive is signed (`bun run sign:release`, an Ed25519 key whose public half is `RELEASE_KEYS`): the updater refuses a release without a valid `.sig`, so sign before publishing. The private key never belongs in this repository; to rotate, ship the new public key one release before signing with it. Nothing new starts in the dashboard while an update installs. Only a release executable replaces itself. It is refused while a scan or pentest runs. The check can be turned off (`updateCheck`, `REDHARNESS_NO_UPDATE_CHECK=1`).
- **Install and update event** (`src/core/telemetry.ts`). The only telemetry: one event on install and one per update, carrying the version, the previous version, the operating system, the processor type and a random per-install ID. Never add another event or another property, and never send paths, targets, providers, models, findings or usage. It is **opt-in**: off unless `telemetry` is true, and still off with `REDHARNESS_TELEMETRY=0`, `DO_NOT_TRACK`, in CI or in a source checkout; a failure never blocks anything. It is documented in the README and in `redharness --help`. When on, it posts to `telemetry.redharness.com` (collector not live yet); no credential for a collector belongs in this repository.
- Tests use a fake app (`tests/account.test.ts`) and a fake mailbox (`engine/tests/test_mailbox.py`); automated tests must not call the RedHarness app, GitHub or the analytics host.

## Pentest safeguards

These exist so a pentest is only run with permission and so a target's owner can recognise and block it. Do not remove, weaken, bypass or make optional any of them, and do not add a setting, flag, environment variable or code path that turns one off. A change that touches one must keep it at least as strict. If a task seems to need one relaxed, stop and ask the maintainers.

- **Authorization confirmation.** An engagement cannot be saved or run without `authorization.confirmed: true` (`src/shared/pentest.ts`), and the engine refuses to start without it and a named authorizer (`engine/src/ph4/engagement.py`).
- **Consent screens.** The dashboard states the conditions in red where consent is given and asks again when the target or scope changes (`NewPentest.tsx`, `PentestForm.tsx`). Every way of starting or resuming a run from the dashboard goes through the second ask, `PentestConsentDialog` (`web/src/pages/pentests/PentestConsent.tsx`): its box starts unticked each time and the run starts only from it. A new way to start or resume a run must go through it too. The Assistant's pentest actions stay behind their approval cards (`confirmedTools` in `src/core/chat-tools.ts`).
- **Traffic marker.** Every request a pentest sends carries `X-RedHarness-Engagement: <engagement id>` (`engine/src/ph4/marker.py`). The egress proxy sets it on plain HTTP and replaces any value the tester set (`engine/docker/egress_proxy.py`); the sandbox's curl, Python, ffuf and browser send it inside HTTPS. Keep the header name, keep it on every client the sandbox has, and give any tool added to the sandbox image the same marking.
- **Scope and pacing.** The sandbox's only exit is the proxy, which refuses hosts outside the engagement's scope, refuses internal addresses a name later resolves to, and paces requests. Bare wildcard scopes are rejected.
- **Non-destructive default.** `rules.destructive` is false unless the owner sets it, and the shell guard (`guardrails.refuse_damage`) applies to every caller.
- **The record.** Who confirmed authorization, the scope and the engagement id are stored with every run.

Tests cover each of these (`engine/tests/test_marker.py`, `test_guardrails.py`, the engagement and proxy tests). Do not delete or loosen those tests to make a change pass.

## Cross-model validation

A pentest may name a second, independent validator model (`validation_model` in the engine engagement; `validationModel` in the app). When set:

- The **validator** runs the second-look review (`review_findings`), the per-arrival dedupe in multi-worker runs (`duplicates`), issue-on-record matching (`match_findings`) and independent replay (`validate_finding`).
- The **tester** still maps, tests and writes proof-of-concept scripts (`prove_finding`); the harness verifies each script mechanically.
- The app refuses a validator that names the same model as the tester (compared case-insensitively by model ID, whatever provider serves it). The engine allows it for direct engine users and then behaves like the single-model path.
- Tokens are tracked per role (`usage_by_role` in the report); `estimated_cost_usd` sums each role at its own prices. A role with no known price contributes $0 to the engine estimate and the app marks the run cost as unknown.
- Closures of both clients share one spend limit: the swarm guards and the final-stage `SpendGuard`s count the other role's spend before every request.
- Tests: `engine/tests/test_cross_model.py` (role routing, per-role usage/cost, shared budget, worker runs) and `tests/cross-model.test.ts` plus the validator launch cases in `tests/harnesses/pentest/pentests.test.ts`.

## Adversarial disprover pass

`src/harnesses/pentest/engine/src/ph4/disprove.py`. After replay confirms a finding (or whenever validation is off), a fresh agent with the bash tool and no memory of the run is told to assume the finding is a false positive and try to disprove it with fresh requests (public data, same account/tenant, seeded or static data, intended behaviour, echoed values, session artifacts). It returns `upheld`, `disproved` or `inconclusive` plus a reason and evidence; it never rewrites a finding.

- **Only `disproved` rejects.** `disposition()` sends a finding with `disprover.verdict == "disproved"` to `rejected` even when replay confirmed it (`validation` stays `validated`). No proof is written for a disproved finding. `upheld` and `inconclusive` keep it; a failed, unreadable or timed-out check is `inconclusive` (fail-open: the disprover never loses a finding).
- **Which model.** It runs on the validator model and client (`validator_config` / `validator_client`, or the tester's own when no validator is set), inside the validator `SpendGuard`, under the same time and spend budget. Its usage counts as the validator role.
- **Where it runs.** In workers runs (`process()`): validate → disprove → prove → settle. In the single-tester / final stage: validate pool → disprove pool (up to 3 at once) → prove pool. Disproved findings skip proof in both.
- **On by default in the app:** `engagement.disprove` defaults to `true` in the app schema and to `false` in the raw engine (`engagement.py`), so direct engine engagements opt in (`"disprove": true`); the app sends its saved value. Toggle: PentestForm → Rules → "Adversarial disprover pass".
- **Record:** each checked entry carries `disprover: {verdict, reason, evidence}`; the report carries `disprover: {checked, upheld, disproved, inconclusive}`; events emit `disprover` (`verdict`, `title`); transcript lines are `disprover_command`, `disprover_verdict`, `disprover_error` (the TS `buildTrace` maps them into the validation stage, with agent labels "disprover" in service mode). `report.md` lists disproved findings under "Disproved by the adversarial check" with evidence.
- **Tests:** `engine/tests/test_disprove.py` (parse/flag, cross-model routing & usage, fail-open unreadable check, workers path with proof skipping) and the schema/launch cases in `tests/cross-model.test.ts` and `tests/harnesses/pentest/pentests.test.ts`.

## Console shell (dashboard chrome)

`web/src/components/ConsoleChrome.tsx` holds the dual-rail navigation (56px icon rail + collapsible 232px context sidebar with live count badges and Ctrl+K quick find), the top breadcrumb/utility bar (scope lock, model endpoint health, notifications, activity toggle, settings) and the right-side activity/log drawer (fed by `buildActivityFeed(scans)` from real scan events). `web/src/App.tsx` wires them to routes, counts and scan events; routes, API calls and workspace storage are unchanged.

The Home view (`pages/HomePage.tsx`) renders the **Operator Overview** (`pages/HomeOverview.tsx` + `pages/overview.css`: target/scope card, semicircular progress & risk gauges, severity/category distribution, 60-minute activity chart from scan events, recent runs table + agent queue) above the docked command composer (quick action chips, project select, mode chip Recon/Audit/PoC Lint/Pentest, model picker, send). Assistant answers render inline execution cards (`ExecCard`) with copy/view-output actions. Keep the existing routes, providers, API calls and local storage keys intact when restyling. Theme tokens live in `web/src/styles.css`: `--bg #0b0c0e`, `--rail-bg #111214`, `--surface #141619`, `--surface-2 #1b1e23`, hairline `--line rgba(255,255,255,.07)` / hover `.14`, crimson `--accent-red*`, `--amber #f59e0b`, `--emerald #10b981`, and `--font-mono` (tabular numerals) for IDs, counts, timestamps and code.

## CLI and UI contract

- `redharness` opens the local dashboard, starting it in the background when needed.
- `redharness scan` scans the current directory. Explicit commands and provider shortcuts are supported; maintain command-specific help.
- Use the shared Base UI controls and existing app styles. Use the existing app/Nucleo icons; do not add another icon library.
- Preserve explicit user models and saved scan configuration when resuming.

## Validation

Use Bun. Run `bun install --frozen-lockfile`, `bun run check`, and `bun run test:package` before shipping. For the pentest engine, also run `PYTHONPATH=src python -m pytest` in `src/harnesses/pentest/engine` (Python 3.11+, `pip install -e ".[test]"`). Automated tests must not call paid model APIs or start containers. Keep credentials, local scan data, build outputs, and `node_modules` out of commits. Never log credential values or raw provider errors that may contain source or secrets.
