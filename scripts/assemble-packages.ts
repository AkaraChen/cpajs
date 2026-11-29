/**
 * Assembles the per-platform npm packages from built binaries.
 *
 *   node scripts/assemble-packages.ts [--bin-dir dist-bin] [--out dist-npm] [--require-all]
 *
 * For every target found in --bin-dir (all targets with --require-all) this
 * writes <out>/<target>/ with package.json, bin/, BUILD-INFO.json, LICENSE and
 * README.md. Lite builds (<bin-dir>/lite-<target>/, see build-binary.ts
 * --variant lite) become <out>/lite-<target>/, the @cpajs/lite-<target>
 * packages; --require-all also requires every target marked `lite`.
 * scripts/pack.ts turns them into tarballs.
 */
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CPA_RELEASE } from '../packages/cpa/src/server/cpa-version.ts';
import {
  LAUNCHER_NAME,
  LITE_TARGETS,
  TARGETS,
  binaryName,
  hasLauncher,
  packageName,
  supportsPlugins,
  variantId,
  variantPackageName,
  type BinaryVariant,
  type Target,
} from '../packages/cpa/src/server/targets.ts';
import { fetchSource } from './fetch-source.ts';
import { DEFAULT_BIN_DIR, DEFAULT_NPM_DIR, CPA_DIR, args, fail, log, sha256File, type BuildInfo } from './lib.ts';
import { LITE_REMOVED } from './lite.ts';

interface RootManifest {
  version: string;
  repository: unknown;
}

function platformManifest(target: Target, version: string, repository: unknown) {
  return {
    name: packageName(target),
    version,
    description: `CLIProxyAPI ${CPA_RELEASE.version} binary for ${target.id} (${target.build === 'plugin' ? 'with plugin support' : supportsPlugins(target) ? 'portable, with plugin support' : 'portable, no plugins'}), used by @cpajs/cpa`,
    license: 'MIT',
    repository,
    os: [target.os],
    cpu: [target.cpu],
    ...(target.libc ? { libc: [target.libc] } : {}),
    files: ['bin', 'BUILD-INFO.json'],
    preferUnplugged: true,
    cpa: { version: CPA_RELEASE.version, commit: CPA_RELEASE.commit, build: target.build, verification: target.verification },
  };
}

function liteManifest(target: Target, version: string, repository: unknown) {
  const full = platformManifest(target, version, repository);
  return {
    ...full,
    name: variantPackageName(target, 'lite'),
    description: `CLIProxyAPI ${CPA_RELEASE.version} lite binary for ${target.id} (${target.build === 'plugin' ? 'with plugin support' : supportsPlugins(target) ? 'portable, with plugin support' : 'portable, no plugins'}; no TUI, mDNS, WebRTC relay or remote token stores), used by @cpajs/cpa-lite`,
    cpa: { ...full.cpa, variant: 'lite' },
  };
}

function liteReadme(target: Target, info: BuildInfo): string {
  return `# ${variantPackageName(target, 'lite')}

Prebuilt **lite** [CLIProxyAPI](${CPA_RELEASE.repository}) ${CPA_RELEASE.tag} for \`${target.id}\`.
Install [\`@cpajs/cpa-lite\`](https://www.npmjs.com/package/@cpajs/cpa-lite) instead; it depends on this package
through \`optionalDependencies\` and picks the right one for your platform. \`@cpajs/cpa\` can use it too, with
\`variant: 'lite'\`, if you add this package to your dependencies.

The lite build is the same CLIProxyAPI release, built from the same pinned source with a few upstream files replaced
by stubs (see [lite/](https://github.com/AkaraChen/cpajs/tree/main/lite)). It does not include:

${LITE_REMOVED.map((item) => `- ${item}`).join('\n')}

Each removed feature fails with an error that says it is not available in the lite build.

| | |
| --- | --- |
| Source | ${CPA_RELEASE.repository}/tree/${CPA_RELEASE.commit} |
| Go | ${info.go.version} (\`GOOS=${info.go.goos} GOARCH=${info.go.goarch}\`) |
| Build | ${target.build === 'plugin' ? 'CGO enabled, dynamic library plugins supported' : supportsPlugins(target) ? 'CGO disabled, static, dynamic library plugins supported (Windows loads them without CGO)' : 'CGO disabled, static, no dynamic library plugins'} |
| Size | ${info.size} bytes |
| Verification | ${target.verification} |
| SHA-256 | \`${info.sha256}\` |
${target.notes ? `\n${target.notes}\n` : ''}
CLIProxyAPI is MIT licensed; see LICENSE.
`;
}

function readme(target: Target, info: BuildInfo): string {
  return `# ${packageName(target)}

Prebuilt [CLIProxyAPI](${CPA_RELEASE.repository}) ${CPA_RELEASE.tag} for \`${target.id}\`.
Install [\`@cpajs/cpa\`](https://www.npmjs.com/package/@cpajs/cpa) instead; it depends on this package
through \`optionalDependencies\` and picks the right one for your platform.

| | |
| --- | --- |
| Source | ${CPA_RELEASE.repository}/tree/${CPA_RELEASE.commit} |
| Go | ${info.go.version} (\`GOOS=${info.go.goos} GOARCH=${info.go.goarch}\`) |
| Build | ${target.build === 'plugin' ? 'CGO enabled, dynamic library plugins supported' : supportsPlugins(target) ? 'CGO disabled, static, dynamic library plugins supported (Windows loads them without CGO)' : 'CGO disabled, static, no dynamic library plugins'} |
| Verification | ${target.verification} |
| SHA-256 | \`${info.sha256}\` |
${target.notes ? `\n${target.notes}\n` : ''}
CLIProxyAPI is MIT licensed; see LICENSE.
`;
}

if (import.meta.main) {
  const values = args({
    'bin-dir': { type: 'string' },
    out: { type: 'string' },
    'require-all': { type: 'boolean' },
    source: { type: 'string' },
  });
  const binDir = values['bin-dir'] ?? DEFAULT_BIN_DIR;
  const outDir = values.out ?? DEFAULT_NPM_DIR;
  const root = JSON.parse(await readFile(join(CPA_DIR, 'package.json'), 'utf8')) as RootManifest;
  const license = join(await fetchSource(values.source), 'LICENSE');

  const builds = [
    ...TARGETS.map((target) => ({ target, variant: 'full' as BinaryVariant })),
    ...LITE_TARGETS.map((target) => ({ target, variant: 'lite' as BinaryVariant })),
  ];
  const label = (b: { target: Target; variant: BinaryVariant }) => variantId(b.target, b.variant);
  const present = builds.filter((b) => existsSync(join(binDir, label(b), binaryName(b.target))));
  const missing = builds.filter((b) => !present.includes(b));
  if (values['require-all'] && missing.length) fail(`missing binaries for: ${missing.map(label).join(', ')}`);
  if (present.length === 0) fail(`no binaries found in ${binDir}`);

  for (const { target, variant } of present) {
    const id = variantId(target, variant);
    const src = join(binDir, id);
    const info = JSON.parse(await readFile(join(src, 'BUILD-INFO.json'), 'utf8')) as BuildInfo;
    const binary = join(src, binaryName(target));
    if ((await sha256File(binary)) !== info.sha256) fail(`${id}: checksum does not match BUILD-INFO.json`);
    if (info.cpa.commit !== CPA_RELEASE.commit) fail(`${id}: built from ${info.cpa.commit}, expected ${CPA_RELEASE.commit}`);
    if ((info.variant ?? 'full') !== variant) fail(`${id}: BUILD-INFO.json says ${info.variant ?? 'full'}, expected ${variant}`);

    const dir = join(outDir, id);
    await rm(dir, { recursive: true, force: true });
    await mkdir(join(dir, 'bin'), { recursive: true });
    const dest = join(dir, 'bin', binaryName(target));
    await copyFile(binary, dest);
    await chmod(dest, 0o755);
    if (hasLauncher(target)) {
      const launcher = join(src, LAUNCHER_NAME);
      if (!info.launcher || !existsSync(launcher)) fail(`${id}: ${LAUNCHER_NAME} is missing; rebuild the target`);
      if ((await sha256File(launcher)) !== info.launcher.sha256) fail(`${id}: ${LAUNCHER_NAME} checksum does not match BUILD-INFO.json`);
      const launcherDest = join(dir, 'bin', LAUNCHER_NAME);
      await copyFile(launcher, launcherDest);
      await chmod(launcherDest, 0o755);
    }
    await copyFile(join(src, 'BUILD-INFO.json'), join(dir, 'BUILD-INFO.json'));
    await copyFile(license, join(dir, 'LICENSE'));
    const lite = variant === 'lite';
    await writeFile(join(dir, 'README.md'), lite ? liteReadme(target, info) : readme(target, info));
    const manifest = lite ? liteManifest(target, root.version, root.repository) : platformManifest(target, root.version, root.repository);
    await writeFile(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    log(`assembled ${manifest.name}@${root.version} in ${dir}`);
  }
  if (missing.length) log(`skipped (not built): ${missing.map(label).join(', ')}`);

}
