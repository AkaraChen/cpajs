/**
 * Packs the assembled platform packages, the main package and the other
 * published workspace packages (WORKSPACE_PACKAGES) into tarballs.
 *
 *   node scripts/pack.ts [--npm-dir dist-npm] [--require-all]
 *
 * The main package gets `optionalDependencies` on every assembled platform
 * package at its own version, injected only for the duration of `npm pack`.
 * The committed package.json carries none, so development installs never try
 * to fetch platform packages that are not published yet.
 *
 * When lite platform packages are assembled (<npm-dir>/lite-<target>/), they
 * are packed too, and so is @cpajs/cpa-lite: the main package's tarball
 * unpacked, renamed, with DEFAULT_VARIANT set to 'lite' and
 * `optionalDependencies` on the lite platform packages instead. It is the same
 * code, so `npm i @cpajs/cpa-lite` installs only the lite binary.
 * Output: <npm-dir>/tarballs/*.tgz, publishable with `npm publish <tgz>`.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LITE_TARGETS, TARGETS, packageName, variantId, variantPackageName } from '../packages/cpa/src/server/targets.ts';
import { fetchPanel } from './fetch-panel.ts';
import { CPA_DIR, DEFAULT_NPM_DIR, LITE_ENTRY_PACKAGE, WORKSPACE_PACKAGES, args, fail, log, run } from './lib.ts';

/** The line in src/server/variant.ts (and its compiled dist/server/variant.js) that @cpajs/cpa-lite flips. */
const VARIANT_LINE = /(export const DEFAULT_VARIANT(?:: BinaryVariant)? = )'full';/;

if (import.meta.main) {
  const values = args({ 'npm-dir': { type: 'string' }, 'require-all': { type: 'boolean' } });
  const npmDir = values['npm-dir'] ?? DEFAULT_NPM_DIR;
  const out = join(npmDir, 'tarballs');
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const shell = process.platform === 'win32';

  const present = TARGETS.filter((t) => existsSync(join(npmDir, t.id, 'package.json')));
  const missing = TARGETS.filter((t) => !present.includes(t));
  const litePresent = LITE_TARGETS.filter((t) => existsSync(join(npmDir, variantId(t, 'lite'), 'package.json')));
  const liteMissing = LITE_TARGETS.filter((t) => !litePresent.includes(t));
  if (values['require-all'] && missing.length + liteMissing.length) {
    fail(`not assembled: ${[...missing.map((t) => t.id), ...liteMissing.map((t) => variantId(t, 'lite'))].join(', ')}`);
  }
  if (present.length === 0) fail(`no assembled packages in ${npmDir}`);

  const manifestPath = join(CPA_DIR, 'package.json');
  const original = await readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(original) as { version: string; optionalDependencies?: Record<string, string> };

  const platformDirs = [
    ...present.map((t) => ({ dir: join(npmDir, t.id), name: packageName(t) })),
    ...litePresent.map((t) => ({ dir: join(npmDir, variantId(t, 'lite')), name: variantPackageName(t, 'lite') })),
  ];
  for (const { dir, name } of platformDirs) {
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { version: string };
    if (pkg.version !== manifest.version) fail(`${name} is ${pkg.version}, main package is ${manifest.version}; re-run assemble.`);
    await run('npm', ['pack', '--pack-destination', out], { cwd: dir, shell });
  }

  // The main package ships the pinned control panel; fetchPanel fails on a digest mismatch.
  await fetchPanel();
  // Build before touching package.json: with the injected optionalDependencies, pnpm's
  // pre-run dependency check would refuse to run the prepack script.
  await run('npm', ['run', 'build'], { cwd: CPA_DIR, shell });
  manifest.optionalDependencies = Object.fromEntries(present.map((t) => [packageName(t), manifest.version]));
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  try {
    await run('npm', ['pack', '--ignore-scripts', '--pack-destination', out], { cwd: CPA_DIR, shell });
  } finally {
    await writeFile(manifestPath, original);
  }
  if (litePresent.length) await packLiteEntry(out, manifest.version, litePresent.map((t) => variantPackageName(t, 'lite')));

  // The other workspace packages ship as they are, at the same version as the main package.
  const others = WORKSPACE_PACKAGES.filter((pkg) => pkg.dir !== CPA_DIR);
  for (const pkg of others) {
    const { version } = JSON.parse(await readFile(join(pkg.dir, 'package.json'), 'utf8')) as { version: string };
    if (version !== manifest.version) fail(`${pkg.name} is ${version}, main package is ${manifest.version}; run node scripts/versions.ts --set.`);
    await run('npm', ['run', 'build'], { cwd: pkg.dir, shell });
    await run('npm', ['pack', '--ignore-scripts', '--pack-destination', out], { cwd: pkg.dir, shell });
  }
  const count = platformDirs.length + 1 + (litePresent.length ? 1 : 0) + others.length;
  log(`packed ${count} tarballs into ${out}`);
  if (missing.length) log(`main package omits optional dependencies for: ${missing.map((t) => t.id).join(', ')}`);
  if (litePresent.length && liteMissing.length) log(`@cpajs/cpa-lite omits optional dependencies for: ${liteMissing.map((t) => t.id).join(', ')}`);
}

/**
 * Packs @cpajs/cpa-lite from the @cpajs/cpa tarball just written to `out`:
 * same files, another name and description, DEFAULT_VARIANT = 'lite', and the
 * lite platform packages as its optional dependencies.
 */
async function packLiteEntry(out: string, version: string, litePackages: string[]): Promise<void> {
  const tarball = join(out, `cpajs-cpa-${version}.tgz`);
  if (!existsSync(tarball)) fail(`expected ${tarball}`);
  const stage = join(out, '..', 'cpa-lite');
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await run('tar', ['-xzf', tarball, '-C', stage]);
  const dir = join(stage, 'package');

  for (const file of [join(dir, 'src', 'server', 'variant.ts'), join(dir, 'dist', 'server', 'variant.js')]) {
    const text = await readFile(file, 'utf8');
    if (!VARIANT_LINE.test(text)) fail(`${file}: no DEFAULT_VARIANT = 'full' line to rewrite`);
    await writeFile(file, text.replace(VARIANT_LINE, "$1'lite';"));
  }
  const pkgPath = join(dir, 'package.json');
  const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as Record<string, unknown> & { version: string };
  if (pkg.version !== version) fail(`@cpajs/cpa tarball is ${pkg.version}, expected ${version}`);
  pkg.name = LITE_ENTRY_PACKAGE;
  pkg.description = `${String(pkg.description)} (lite build: no TUI, mDNS discovery, WebRTC media relay or remote token stores)`;
  pkg.optionalDependencies = Object.fromEntries(litePackages.map((name) => [name, version]));
  await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  const readme = join(dir, 'README.md');
  const notice = `> **@cpajs/cpa-lite** is \`@cpajs/cpa\` with the lite CLIProxyAPI build: the same API, imported from
> \`@cpajs/cpa-lite\` (\`/client\`, \`/server\`, \`/binary\`) instead. The lite binary is about 44% smaller and does not
> include the terminal UI, mDNS discovery, the Codex live WebRTC media relay or the Postgres / object storage / git
> token stores, and counts tokens with o200k_base only. Lite packages exist for linux x64/arm64 (glibc and musl),
> macOS x64/arm64 and Windows x64/arm64. See "Lite build" below.

`;
  await writeFile(readme, notice + (await readFile(readme, 'utf8')));
  await run('npm', ['pack', '--ignore-scripts', '--pack-destination', out], { cwd: dir, shell: process.platform === 'win32' });
  const packed = (await readdir(out)).find((f) => f === `cpajs-cpa-lite-${version}.tgz`);
  if (!packed) fail('npm pack did not write the @cpajs/cpa-lite tarball');
  log(`packed @cpajs/cpa-lite@${version} with ${litePackages.length} lite optional dependencies`);
}
