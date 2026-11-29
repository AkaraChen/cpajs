# Releasing

Every published workspace package (`WORKSPACE_PACKAGES` in [`scripts/lib.ts`](../scripts/lib.ts): `@cpajs/cpa` and
`@cpajs/codex-auth`) and every `@cpajs/<target>` platform package is released together, at one version.

## A release

1. Bump every package in a release PR: `node scripts/versions.ts --set 0.1.0-rc.8`, then date each package's
   CHANGELOG section. CI runs `node scripts/versions.ts` and fails if the packages drift apart.
2. Merge the PR, then tag the merge commit `v<version>` and push the tag.
3. `release.yml` checks that every package is at the tag's version, builds the binaries, packs everything with
   `scripts/pack.ts`, runs the install tests, and publishes through npm trusted publishing (OIDC, with
   provenance) in this order: platform packages, a wait until all of them resolve on the registry
   (`scripts/wait-for-packages.ts`), `@cpajs/cpa`, then the other workspace packages. A prerelease version
   publishes to the dist-tag named by its prerelease id (`0.1.0-rc.8` → `rc`); a plain version to `latest`.

## Adding a package to the release

npm trusted publishing can only be configured for a package that already exists, so a new package is published
once by hand before the workflow can publish it.

1. Create `packages/<name>/` at the shared version and add it to `WORKSPACE_PACKAGES` only after step 4.
2. Publish a bootstrap version **below** the current one, so the next release publishes the shared version
   normally. From the package directory: `npm pkg set version=<lower version>`, `npm pack`, revert the
   version, then `npm publish <tarball> --access public --tag rc` with your own account (2FA).
3. npm puts the first publish of a new package into **staged publishing**: the registry shows a
   `0.0.0-stage` placeholder until you approve it. Run `npm stage list <name>`, check it with
   `npm stage view <stage-id>`, then `npm stage approve <stage-id>`.
4. Add the package to `WORKSPACE_PACKAGES` and run `node scripts/trust-publishers.ts` (browser login with 2FA). It
   configures trust for every package that lacks it and skips the rest.

`@cpajs/codex-auth` was bootstrapped this way at `0.1.0-rc.6`; its first release through the workflow is the
next shared version.

## The lite packages

`@cpajs/cpa-lite` and the eight `@cpajs/lite-<target>` platform packages are published by `release.yml` in a
separate, last step: lite platform packages, a wait until they resolve (`wait-for-packages.ts --lite`), then
`@cpajs/cpa-lite`. A failure there leaves the full release published. They have to be bootstrapped like any new
package before the first release that includes them:

1. Build and pack them (`release.yml` on a pull request uploads the `tarballs` artifact), then publish a bootstrap
   version below the current one by hand: unpack each tarball, `npm pkg set version=<lower version>`,
   `npm pack --ignore-scripts` (the `@cpajs/cpa-lite` tarball carries a `prepack` script that needs the workspace),
   `npm publish <tarball> --access public --tag <tag> --ignore-scripts`. For `@cpajs/cpa-lite`, also set its
   `optionalDependencies` to the bootstrap version, or drop them.
2. Approve the staged publishes (`npm stage list` / `npm stage approve`) if npm stages them.
3. Run `node scripts/trust-publishers.ts --only <names>`; it knows the lite package names.

They were bootstrapped this way for 0.1.0: `0.0.0-bootstrap.0` on the `bootstrap` dist-tag, built from the
v8.1.8 lite tarballs of #95, with no `optionalDependencies` on `@cpajs/cpa-lite`. npm did not stage them, and it
points `latest` at a package's first version whatever `--tag` says, so `latest` showed the bootstrap version until
0.1.0 was published.
