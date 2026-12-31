# RedHarness

**An open-source AI pentest harness — deeper tests, proven findings.** RedHarness reviews source code for security bugs and pentests running web apps you are authorized to test, from a local dashboard or your terminal.

RedHarness is a fork of [OpenHack](https://github.com/openhackai/OpenHack) (AGPL-3.0-only), focused on deeper, evidence-first pentesting. Scans, findings, notes and configuration stay on your machine in `~/.redharness`; the AI provider you choose processes the source excerpts or requests each review needs.

> **Status:** v0.8.0 redesigns the dashboard into the RedHarness **operator console**: dual-rail navigation with a contextual sidebar, a top utility bar (scope, model health, notifications, activity), the Operator Overview home (target/scope, progress & risk gauges, findings distribution, live activity chart, recent runs + agent queue), a docked command composer with quick actions and mode chip, an activity/log drawer, and inline execution cards. It keeps the adversarial disprover (v0.5.0), cross-model validation (v0.4.0) and the Red Harness dark theme (v0.7.0). Windows builds are published on Releases; the rest of the [Roadmap](#roadmap) is what comes next.

## Why a fork?

OpenHack has a strong base: a source-scanning harness, and a pentest engine that isolates the tester in a Docker sandbox and **proves** each finding by replaying it and running a self-written proof of concept (plain run must succeed, a control run must fail). RedHarness keeps that engine and makes it its own:

- **Own identity and workspace** — the `redharness` CLI, `~/.redharness`, `REDHARNESS_*` variables, a new mark, and no upsell to the hosted product.
- **Own release pipeline** — updates come from `24jov/RedHarness` releases and are verified against RedHarness's own Ed25519 release key.
- **Opt-in telemetry** — nothing is sent unless you turn it on (see [Telemetry](#telemetry-and-network-access)).
- **Deeper pentesting as the road ahead** — a second-model validator, local email/TOTP handling for signup-gated flows, cross-model review, one-click retests and shareable reports.

## Quickstart (from source)

Requires [Bun](https://bun.sh) 1.3+ (the version used here is pinned in `.bun-version`). Pentests also need Docker running; everything else is optional.

```sh
git clone https://github.com/24jov/RedHarness.git
cd RedHarness
bun install --frozen-lockfile
bun run build
bun start                 # opens the dashboard at http://127.0.0.1:6969
```

For a hot-reloading development UI at http://localhost:5173 (API stays on port 6969):

```sh
bun run dev
```

To get a global `redharness` command from this checkout:

```sh
bun link
redharness
```

Standalone executables build with `bun run build:standalone` (`dist/redharness` or `dist/redharness.exe`). Releases currently publish **Windows** zip archives (`windows-x64`, `windows-arm64`) with SHA-256 checksums and signatures; download one from [Releases](https://github.com/24jov/RedHarness/releases), unzip it and run `redharness.exe`. CI is Windows-only for now.

The first launch walks you through connecting a provider, choosing a model, choosing a project and starting a scan.

## Providers

Use an API key directly, a Codex or Claude Code CLI login, or any OpenAI-compatible endpoint (hosted or local, e.g. vLLM, Ollama, LM Studio):

| Provider | Authentication | Pentests |
|---|---|---|
| OpenAI API | `OPENAI_API_KEY` or saved key | yes |
| Anthropic API | `ANTHROPIC_API_KEY` or saved key | no (source scans only, for now) |
| Morph, Silk Compute | provider API key | yes |
| Hosted OpenAI-compatible (OpenRouter, Together, Groq, DeepSeek, Mistral, xAI, Cerebras, …) | API key | yes (custom endpoint) |
| Custom OpenAI-compatible endpoint | bearer key, other header, or none | yes |
| Codex CLI login (`codex login`) | ChatGPT plan limits or API billing | no |
| Claude Code CLI login (`claude auth login`) | Claude plan usage limits | no |

Scans need a model that supports tool calling. Source scans work with every provider above; pentests need an API key for OpenAI, Morph, Silk Compute or an OpenAI-compatible endpoint. A custom endpoint is configured in **Settings → Provider** (name, base URL, API flavour and how the key is sent). Provider shortcuts apply to a single scan and do not change saved settings.

## CLI

`redharness` (or `bun bin/redharness` from a built checkout, or `bun start`) opens the local dashboard. Common commands:

```sh
redharness scan                         # scan the current directory
redharness scan /path/to/project
redharness scan . --workers 4 --steps 20
redharness scan . --context 'Multi-tenant API; verify tenant isolation.'
redharness scan . --json --fail-on high --openai

redharness scans                        # this project's history
redharness scans --all                  # every project
redharness show SCAN_ID
redharness resume SCAN_ID --steps 30

redharness findings --severity high --state open
redharness status SCAN_ID:FINDING_ID resolved
redharness note SCAN_ID:FINDING_ID 'Reviewed the authorization boundary.'

redharness providers                    # which providers are ready
redharness config                       # show settings
redharness config set model gpt-6-sol
redharness config set telemetry on      # opt in to the install/update event
redharness docker status                # whether Docker is ready for pentests
redharness update check                 # is there a newer RedHarness release?
redharness dashboard status | stop
redharness version
```

Pentests are started and followed in the dashboard. Progress goes to stderr; `--json` writes the final report to stdout. Scan exit codes: `0` complete, `1` failed/partial or invalid input, `2` an open validated finding meets `--fail-on`, `130` cancelled.

## Dashboard

- **RedHarness Assistant** — ask about projects and findings, or have it start/resume scans, triage findings and set up pentests (pentest changes go through Run/Cancel approval cards).
- **Dashboard, Scans, Findings, Projects** — overview, live scan activity, one inbox for source and pentest findings (evidence, validation, proof of concept, remediation, notes, triage), and scan history per folder.
- **Pentests** — engagements against running web apps: runs with live progress, the route/finding graph, and what each run proved.
- **Settings** — providers, model, reasoning, workers, spend ceiling, tool rounds, instructions, pentest defaults and updates.

A scan with useful results and unfinished work is marked **Partial**; resume retries the unfinished tasks. A partial scan does not mean the codebase is clean.

## Pentests

A pentest tests a running web app from the outside, as an attacker would, inside a Docker sandbox whose only exit is an egress proxy that allows the hosts in scope and paces requests. Every request carries `X-RedHarness-Engagement: <engagement id>`, so a target owner can recognize and block test traffic.

The engine maps the app, tests it, has each finding independently replayed, and for each surviving finding writes and runs a proof-of-concept script twice: plain (must prove the attack) and `control` (must fail). Findings whose script passes both runs are reported as proven, with the script and both outputs.

**Cross-model validation (optional).** In the New pentest wizard's **Model** step — or a pentest's **Settings** — choose an **Independent validator**: a different model, ideally from another provider or model family. The validator then runs the second-look review (merging duplicates and dropping unsupported claims), matches findings against issues on record, and performs the independent replay that confirms or rejects each finding and assigns its severity and CWE. The tester still maps, tests and writes the proof-of-concept scripts, which the harness verifies mechanically. A validator that names the tester's own model is refused. Reports show both models, and token usage and estimated cost are kept per role at each model's prices; if either model has no known price, the run's cost is shown as unknown.

**Adversarial disprover pass (on by default).** A finding being confirmed by replay is not the end of the line: a fresh **disprover** agent is told to assume the finding is a false positive and its only job is to prove that with fresh requests. It tests the benign explanations — data that is public anyway, a response that really belongs to the tester's own account or tenant, seeded or static data, intended behaviour, echoed values, session artifacts — and returns `upheld`, `disproved` or `inconclusive`. Only `disproved` removes a finding: it moves to the rejected list with the disprover's reason and decisive request/response evidence, and no proof-of-concept script is wasted on it. `upheld` keeps the finding (the report records that the check was tried), and `inconclusive` or any disprover failure keeps it too (fail-open). When an independent validator is chosen, the disprover runs on the validator model, so the tester never judges its own findings. The pass shares the run's spend limit and time budget, and the report counts checked / upheld / disproved / inconclusive. Turn it off per pentest in Settings → Rules (or with `disprove: false` in the engagement).

What a pentest needs:
- **Docker**, running (Docker Desktop, OrbStack, Colima or a Docker CLI). The engine, sandbox and proxy images are built locally on first use when no published digest is available.
- **A model from OpenAI, Anthropic (via its OpenAI-compatible endpoint), Morph, Silk Compute or an OpenAI-compatible endpoint.**
- **Authorization** — an engagement cannot be saved or run without a confirmed authorization and a named authorizer. Only test systems you are authorized to test.

Each engagement sets its own time and spend limits and request pacing. Test-account passwords stay in the engagement file, are never returned by the dashboard API, and reach only the engine container. Non-destructive mode is the default.

### Email verification (optional)

OpenHack's hosted account and inbox remain available on an opt-in basis: start with `REDHARNESS_ACCOUNT=1` to show **Settings → RedHarness account**. It is off by default, points at `https://app.redharness.com` and requires a compatible hosted service (set `REDHARNESS_APP_URL` to point elsewhere). Self-contained local signup testing (local mailbox + TOTP) is on the roadmap.

## Data and privacy

Everything local lives under `~/.redharness` (override with `REDHARNESS_HOME` or `--home DIRECTORY`):

```
settings.json
credentials.json          # saved API keys (plaintext, owner-only permissions where supported)
account.json              # optional sign-in, when used
telemetry.json            # random install ID, written only when telemetry is on
updates.json
chats/                    # Assistant conversations
dashboard-<port>.json | .log
projects/<project-hash>/  # project.json, scans/<scan-id>.json, triage.json
pentests/<engagement-id>/ # engagement.json, triage.json, runs/<run-id>/ (report, events, transcript, proxy log)
```

An environment API key takes precedence over a saved one. Source collection honors `.gitignore` and `.redharnessignore`, skips symlinks and common credential/dependency/build paths, and records exclusions and incomplete coverage. Project code is read, not executed. Required source excerpts and paths are sent to your chosen AI provider; scanning is not offline inference.

### Telemetry and network access

RedHarness has **no telemetry on by default**. If you turn on **Send an anonymous install and update event** (or `redharness config set telemetry on`), it sends one event on install and one per update to `telemetry.redharness.com`: version, previous version, OS, CPU architecture and a random install ID. Nothing about your code, targets, findings, providers or usage is included. That collector is not live yet, so enabling it today simply fails silently. Turn it off with `telemetry` set to false, `REDHARNESS_TELEMETRY=0`, `DO_NOT_TRACK=1`, in CI, or in a source checkout.

The update check asks GitHub for the newest RedHarness release a few times a day unless disabled (`redharness config set updateCheck off`, `REDHARNESS_NO_UPDATE_CHECK=1`). Nothing else is sent by RedHarness itself.

## Updating and releases

Releases are **Windows-only** while RedHarness is Windows-first. Each GitHub release carries
`redharness-<version>-windows-x64.zip` and `redharness-<version>-windows-arm64.zip`, their
`.sha256` checksums and Ed25519 `.sig` signatures. Download, unzip and run `redharness.exe`.

The in-app updater (`redharness update`, `redharness update check`) is wired for macOS/Linux
archives and will report no download for Windows until it learns to replace a running Windows
executable; update Windows copies by unzipping the new release. Every release archive is signed
with RedHarness's release key; the public half is `RELEASE_KEYS` in `src/core/updates.ts` and
the private key is not in the repository. For maintainers:

```powershell
bun run build:standalone --target=bun-windows-x64
bun run package:standalone bun-windows-x64
$env:REDHARNESS_RELEASE_KEY_FILE = "$env:USERPROFILE\.redharness\release-key.pem"
bun run sign:release
```

The local private key for this fork is at `~/.redharness/release-key.pem` (see
`docs/RELEASING.md`). Rotate by adding the new public key one release before signing with it.
A copy running from source is updated with `git`. The `install.sh` script is kept for future
macOS/Linux releases and has no RedHarness release to download yet.

## Development

```sh
bun install --frozen-lockfile
bun run dev                # dashboard at http://localhost:5173, API on 6969
bun run check              # typecheck, tests, production build
bun run test:package       # extracted package + dashboard lifecycle
bun audit
```

Development uses the same workspace unless `REDHARNESS_HOME` is set. Some upstream tests rely on POSIX features (symlinks, `/bin/sh`, permission bits) and do not pass on Windows; the app itself builds and runs there.

The pentest engine is a Python package with its own tests (fake model and sandbox; no paid calls, no containers):

```sh
cd src/harnesses/pentest/engine
python3 -m venv .venv && .venv/bin/pip install -e ".[test]"
PYTHONPATH=src .venv/bin/python -m pytest
```

## Roadmap

**Shipped**
- [x] **v0.3.0** — Rebrand, own workspace/CLI/identity, own release key, telemetry opt-in, Pro upsell removed; Windows-only CI with signed zip releases
- [x] **v0.4.0** — Cross-model validation: review and independent replay on a second model, with token usage and estimated cost kept per role
- [x] **v0.5.0** — Adversarial disprover pass: a fresh agent tries to invalidate every confirmed finding before it is reported; disproved findings leave the findings list with their evidence
- [x] **v0.6.0** — Brief "alabaster" light look
- [x] **v0.7.0** — Red Harness dark theme (default): matte charcoal `#0a0a0c` with a soft top sheen, elevated slate surfaces, crimson primary actions and focus accents, thin red accent borders on frames, active items and trace blocks; optional light variant
- [x] **v0.8.0** — Operator console redesign: layered matte palette (`#0b0c0e` canvas, `#111214` rail, `#141619` panels, `#1b1e23` inputs), dual-rail navigation + context sidebar, breadcrumb/utility topbar, Operator Overview home (target/scope, gauges, findings distribution, live activity chart, recent runs & agent queue), docked composer with quick actions and mode chip, right-side activity/log drawer, inline execution cards, monospaced tabular data

**Next — deeper pentests**
- [ ] Validator agreement view: flag findings where tester and validator disagree, and a second validator for proof write-ups if wanted
- [ ] Self-contained email/TOTP signup flows: local mailbox in the pentest network, code/link extraction, TOTP seeds
- [ ] "Verify with pentest": turn validated source findings into pentest leads and route hints (gray box)
- [ ] Headless pentest CLI for CI and scheduled runs
- [ ] Carry upstream hardening fixes: strict scope enforcement, retest loop, wildcard+port scopes, rootless Docker, credential redaction, wizard scroll/scope bugs
- [ ] Pentests on Codex/Claude Code logins, AWS Bedrock and custom API headers

**Later — proof that stays proven**
- [ ] One-click retest: replay previous PoCs after a deploy; per-finding lifecycle (open → fixed → verified, regressed)
- [ ] Engagement report export (HTML/PDF/Markdown): authorization record, scope, methodology, PoC outputs, retest status
- [ ] Public benchmark suite run on each release

Issues and ideas are welcome at https://github.com/24jov/RedHarness/issues.

## Upstream

RedHarness tracks [openhackai/OpenHack](https://github.com/openhackai/OpenHack). `upstream` is the remote for it:

```sh
git remote add upstream https://github.com/openhackai/OpenHack.git   # if missing
git fetch upstream && git merge upstream/main
```

## License

Copyright (c) 2026 OpenHack and RedHarness contributors. Licensed under the **GNU Affero General Public License, version 3 only (AGPL-3.0-only)**. See [LICENSE](LICENSE). This license applies from OpenHack's license-change commit onward; earlier OpenHack revisions (v2.0.0 and before) remain MIT. Modified versions, including ones offered over a network, must share their source under the same license. Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
