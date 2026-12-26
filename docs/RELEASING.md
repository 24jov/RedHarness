# Releasing RedHarness

How a RedHarness release is cut, verified and published. **Windows-first for now:** CI builds and
publishes the two Windows targets (`windows-x64`, `windows-arm64`); macOS and Linux targets still
cross-compile locally with `bun run build:all` but are left out of CI until the fork needs them.

The updater trusts only archives signed by the key in `RELEASE_KEYS` (`src/core/updates.ts`),
served from `24jov/RedHarness` GitHub releases. In-app updating is wired for macOS/Linux archives
(`tar.gz`); on Windows the signed `.zip` is a manual download until the updater learns Windows.

## One-time setup

1. **Release signing key.** An Ed25519 key pair was generated for this fork:

   ```
   C:\Users\Loaner\.redharness\release-key.pem   # private key (PKCS#8 PEM), never commit it
   ```

   The public half is the single entry in `RELEASE_KEYS`. Back the private key up somewhere safe
   (password manager / offline copy). It is also stored as the GitHub Actions repository secret
   `REDHARNESS_RELEASE_KEY` (the PEM contents, including the BEGIN/END lines).

2. **Repository secrets / permissions.** The release workflow uses the default `GITHUB_TOKEN`
   with `contents: write` to create the GitHub release. No other secrets are required.

## Cutting a release

1. Bump the version in `package.json` (and the default `version=` in `install.sh`).
2. Update `README.md` and the roadmap if needed, run the checks and commit.
3. Tag and push:

   ```sh
   git tag v0.6.0
   git push origin main --tags
   ```

   Pushing a `v*` tag runs `.github/workflows/release.yml` on GitHub-hosted Windows runners: it
   builds both Windows executables, runs each binary's smoke test, packages
   `redharness-<version>-windows-<arch>.zip` with a `.sha256` file, signs every archive with
   `REDHARNESS_RELEASE_KEY` (writing `.sig` files), and publishes a GitHub release with all files.

4. Without CI, build, package and sign locally on Windows:

   ```powershell
   bun install --frozen-lockfile
   bun run build:standalone --target=bun-windows-x64
   bun run package:standalone bun-windows-x64
   $env:REDHARNESS_RELEASE_KEY_FILE = "$env:USERPROFILE\.redharness\release-key.pem"
   bun run sign:release
   ```

   Then upload `dist/releases/*` to a GitHub release. `sign:release` signs both `.zip` and
   `.tar.gz` archives; the updater refuses a release without a valid `.sig`.

## Rotating the key

Generate a new Ed25519 key, add its public half to `RELEASE_KEYS`, ship one release signed with
the old key, then switch to the new key for the next release.

## Updating the install script default

`install.sh` (macOS/Linux) pins the version it installs by default (`version=` near the top). Bump
it in the release commit whenever a Unix release is cut. No Unix release has been published for
RedHarness yet.

## Compatibility note

Releases are only picked up by RedHarness builds: archives are named `redharness-<version>-...`
and the updater reads `24jov/RedHarness` releases. Upstream OpenHack installs are unaffected.
Enabling the macOS/Linux release matrix again is a matter of restoring those entries in
`.github/workflows/standalone.yml` and `.github/workflows/release.yml`.
