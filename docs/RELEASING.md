# Releasing RedHarness

How a RedHarness release is cut, verified and published. The updater trusts only archives signed by
the key in `RELEASE_KEYS` (`src/core/updates.ts`), served from `24jov/RedHarness` GitHub releases.

## One-time setup

1. **Release signing key.** An Ed25519 key pair was generated for this fork:

   ```
   C:\Users\Loaner\.redharness\release-key.pem   # private key (PKCS#8 PEM), never commit it
   ```

   The public half is the single entry in `RELEASE_KEYS`. Back the private key up somewhere safe
   (password manager / offline copy). Add it to GitHub Actions as the repository secret
   `REDHARNESS_RELEASE_KEY` (the PEM contents, including the BEGIN/END lines) so the release
   workflow can sign archives.

2. **Repository secrets / permissions.** The release workflow uses the default `GITHUB_TOKEN`
   with `contents: write` to create the GitHub release. No other secrets are required for the
   unsigned standalone builds.

## Cutting a release

1. Bump the version in `package.json` (and the default `version=` in `install.sh`).
2. Update `CHANGELOG.md` / the README if needed, run the checks and commit.
3. Tag and push:

   ```sh
   git tag v0.1.0
   git push origin main --tags
   ```

   Pushing a `v*` tag runs `.github/workflows/release.yml`: it builds standalone binaries for
   macOS, Linux and Windows (x64 + arm64), runs each binary's smoke test, packages archives
   with checksums, signs every archive with `REDHARNESS_RELEASE_KEY`, and publishes a GitHub
   release with all archives, `.sha256` files and `.sig` files.

4. Without CI, build and sign locally:

   ```sh
   bun install --frozen-lockfile
   bun run build:all
   bun run package:standalone --all
   REDHARNESS_RELEASE_KEY_FILE=~/.redharness/release-key.pem bun run sign:release
   ```

   Then upload `dist/releases/*` to the GitHub release. The updater refuses a release without a
   valid `.sig`, so sign before publishing.

## Rotating the key

Generate a new Ed25519 key, add its public half to `RELEASE_KEYS`, ship one release signed with
the old key, then switch to the new key for the next release.

## Updating the install script default

`install.sh` pins the version it installs by default (`version=` near the top). Bump it in the
release commit so the one-line install points at the new release.

## Compatibility note

Releases are only picked up by RedHarness builds: archives are named `redharness-<version>-<platform>.tar.gz`
and the updater reads `24jov/RedHarness` releases. Upstream OpenHack installs are unaffected.
There is no published Windows release yet; Windows builds are produced by the workflow but are
not handled by the in-app updater until a Windows install path is defined.
