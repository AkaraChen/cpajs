# Platform packages

The `@cpajs/<target>` packages are generated, not checked in. Their manifests come from
[`packages/cpa/src/server/targets.ts`](../packages/cpa/src/server/targets.ts), which is the single list of targets
used by the runtime lookup, the build scripts and the CI matrix.

```sh
node scripts/build-binary.ts --target <id>     # → dist-bin/<id>/
node scripts/assemble-packages.ts              # → dist-npm/<id>/{package.json,bin/,BUILD-INFO.json,LICENSE,README.md}
                                               #   bin/ holds cli-proxy-api and, except on Windows, cpa-launcher
node scripts/pack.ts                           # → dist-npm/tarballs/*.tgz (main package gets optionalDependencies)
```

Each manifest sets `os`, `cpu` and, for the glibc/musl pairs, `libc`, plus `preferUnplugged: true`.
Its version always equals the main package version. `BUILD-INFO.json` records the CPA version, source
commit, Go toolchain and environment, build flags, plugin support, verification level, and the SHA-256 of
`cli-proxy-api` and `cpa-launcher`.

## Lite packages

Targets marked `lite: true` in `targets.ts` also get a lite build ([lite/README.md](../lite/README.md)), packaged
as `@cpajs/lite-<target>`:

```sh
node scripts/build-binary.ts --variant lite --target <id>   # → dist-bin/lite-<id>/
node scripts/verify-binary.ts --variant lite --target <id>  # also checks go version -m for removed modules
node scripts/assemble-packages.ts                           # → dist-npm/lite-<id>/ for every lite build present
node scripts/pack.ts                                        # + @cpajs/cpa-lite, derived from the @cpajs/cpa tarball
```

`@cpajs/cpa-lite` is not a workspace package. `pack.ts` unpacks the `@cpajs/cpa` tarball, renames it, sets
`DEFAULT_VARIANT` to `'lite'` in `src/server/variant.ts` and `dist/server/variant.js`, and lists the lite
platform packages as its `optionalDependencies`. The lite manifests add `"variant": "lite"` under `cpa`, and
their `BUILD-INFO.json` has `"variant": "lite"` plus a `lite` section; full packages are unchanged.
