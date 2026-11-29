/**
 * Installs the packed packages into a fresh project through a local registry
 * and checks that the package manager picked the right platform package and
 * that CPA starts without any configuration.
 *
 *   node scripts/install-test.ts --tarballs dist-npm/tarballs --pm npm|pnpm|bun [--runtime node|bun] [--expect <target>] [--typecheck]
 *   node scripts/install-test.ts --package @cpajs/cpa-lite ...   # the lite entry: only lite platform packages may be installed
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { candidateTargets, currentPlatform } from '../packages/cpa/src/server/binary.ts';
import { LITE_TARGETS, TARGETS, supportsPlugins, variantPackageName, type BinaryVariant } from '../packages/cpa/src/server/targets.ts';
import { DEFAULT_NPM_DIR, LITE_ENTRY_PACKAGE, args, fail, log, run } from './lib.ts';
import { startLocalRegistry } from './local-registry.ts';

const checkScript = (pkg: string) => `
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { CPA_PANEL, TARGETS, LITE_TARGETS, packageName, variantPackageName, resolveBinary, startServer } from '${pkg}/server';
import { createClient } from '${pkg}/client';

const require = createRequire(import.meta.resolve('${pkg}/server'));
const names = [...TARGETS.map((t) => packageName(t)), ...LITE_TARGETS.map((t) => variantPackageName(t, 'lite'))];
const installed = names.filter((name) => {
  try { require.resolve(name + '/package.json'); return true; } catch { return false; }
});
const binary = resolveBinary();
const server = await startServer({
  management: { key: 'install-test-key' },
  localModel: true,
  startupTimeoutMs: 60000,
});
try {
  const client = createClient({ baseUrl: server.origin, managementKey: 'install-test-key' });
  const info = await client.server.info();
  // The main package ships the pinned control panel, and CPA serves it without fetching one.
  const panel = await fetch(new URL('/management.html', server.origin));
  if (panel.status !== 200) throw new Error('control panel: GET /management.html returned ' + panel.status);
  const digest = createHash('sha256').update(new Uint8Array(await panel.arrayBuffer())).digest('hex');
  if (digest !== CPA_PANEL.sha256) throw new Error('control panel: served ' + digest + ', expected ' + CPA_PANEL.sha256);
  // Outside Windows the platform package must ship cpa-launcher next to CPA.
  if (process.platform !== 'win32' && !existsSync(join(dirname(binary.path), 'cpa-launcher'))) throw new Error('cpa-launcher missing next to ' + binary.path);
  console.log(JSON.stringify({ installed, resolved: binary.packageName, version: info.version, supportPlugin: info.supportPlugin }));
} finally {
  await server.stop();
}
`;

const TYPECHECK_SOURCE = `
import { createClient, CpaHttpError, type CpaConfig, type AuthFileEntry } from '@cpajs/cpa/client';
import { startServer, type CpaServer } from '@cpajs/cpa/server';
import * as root from '@cpajs/cpa';

const config: CpaConfig = { routing: { strategy: 'fill-first' }, access: { 'api-keys': ['k'] } };
export async function main(): Promise<AuthFileEntry[]> {
  const server: CpaServer = await startServer({ config, management: { key: 'k' } });
  const client = createClient({ baseUrl: server.origin, managementKey: 'k' });
  try {
    return (await client.credentials.list()).files;
  } catch (error) {
    if (error instanceof CpaHttpError) console.log(error.status);
    throw error;
  } finally {
    await server.stop();
  }
}
export const same = root.createClient === createClient;
`;

if (import.meta.main) {
  const values = args({
    tarballs: { type: 'string' },
    pm: { type: 'string' },
    runtime: { type: 'string' },
    expect: { type: 'string' },
    typecheck: { type: 'boolean' },
    keep: { type: 'boolean' },
    package: { type: 'string' },
  });
  const pkg = values.package ?? '@cpajs/cpa';
  if (pkg !== '@cpajs/cpa' && pkg !== LITE_ENTRY_PACKAGE) fail(`--package must be @cpajs/cpa or ${LITE_ENTRY_PACKAGE}, got ${pkg}`);
  const variant: BinaryVariant = pkg === LITE_ENTRY_PACKAGE ? 'lite' : 'full';
  const pm = values.pm ?? 'npm';
  const runtime = values.runtime ?? 'node';
  const expected = values.expect ?? candidateTargets(currentPlatform()).find((t) => variant === 'full' || t.lite)?.id;
  if (!expected) fail('No target for this platform; pass --expect.');

  const registry = await startLocalRegistry(values.tarballs ?? join(DEFAULT_NPM_DIR, 'tarballs'));
  if (!registry.packages.includes(pkg)) fail(`No ${pkg} tarball found.`);
  log(`local registry ${registry.url} serving ${registry.packages.length} packages`);

  const dir = await mkdtemp(join(tmpdir(), 'cpajs-install-'));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    npm_config_registry: registry.url,
    npm_config_cache: join(dir, '.npm-cache'),
    BUN_CONFIG_REGISTRY: registry.url,
    BUN_INSTALL_CACHE_DIR: join(dir, '.bun-cache'),
    // Never let the test pick up a binary from the environment.
    CPA_BINARY: undefined,
  };
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'cpajs-install-test', private: true, type: 'module' }, null, 2));
    await writeFile(join(dir, '.npmrc'), `registry=${registry.url}\n`);
    const extra = values.typecheck ? ['typescript@^7', '@types/node@^24'] : [];
    const shell = process.platform === 'win32';
    const install: Record<string, [string, string[]]> = {
      npm: ['npm', ['install', '--no-audit', '--no-fund', pkg, ...extra]],
      pnpm: ['pnpm', ['add', '--store-dir', join(dir, '.pnpm-store'), pkg, ...extra]],
      bun: ['bun', ['add', pkg, ...extra]],
      yarn: ['yarn', ['add', pkg, ...extra]],
    };
    const command = install[pm];
    if (!command) fail(`Unknown package manager ${pm}`);
    log(`installing with ${pm}`);
    await run(command[0], command[1], { cwd: dir, env, shell });

    await writeFile(join(dir, 'check.mjs'), checkScript(pkg));
    const output = await run(runtime, ['check.mjs'], { cwd: dir, env, capture: true });
    const result = JSON.parse(output.trim().split('\n').at(-1)!) as {
      installed: string[];
      resolved: string;
      version: string;
      supportPlugin: boolean;
    };
    log(`installed platform packages: ${result.installed.join(', ') || 'none'}`);
    log(`resolved ${result.resolved}, CPA ${result.version}, plugins ${String(result.supportPlugin)}`);

    const expectedTarget = TARGETS.find((t) => t.id === expected)!;
    if (variant === 'lite' && !expectedTarget.lite) fail(`${expected} has no lite package`);
    const expectedName = variantPackageName(expectedTarget, variant);
    const problems: string[] = [];
    if (result.resolved !== expectedName) problems.push(`resolved ${result.resolved}, expected ${expectedName}`);
    const variantTargets = variant === 'lite' ? LITE_TARGETS : TARGETS;
    for (const name of result.installed) {
      const t = variantTargets.find((x) => variantPackageName(x, variant) === name);
      // @cpajs/cpa must not pull in lite packages, nor @cpajs/cpa-lite full ones.
      if (t === undefined) problems.push(`installed ${name}, which ${pkg} does not depend on`);
      else if (t.os !== expectedTarget.os || t.cpu !== expectedTarget.cpu) problems.push(`installed foreign package ${name}`);
      else if (t !== expectedTarget) log(`warning: ${pm} also installed ${name} (ignores the libc field); it is unused`);
    }
    if (result.supportPlugin !== supportsPlugins(expectedTarget)) problems.push(`supportPlugin ${String(result.supportPlugin)} does not match ${expectedTarget.id} (${expectedTarget.build})`);

    if (values.typecheck) {
      await writeFile(join(dir, 'check.ts'), TYPECHECK_SOURCE.replaceAll("'@cpajs/cpa", `'${pkg}`));
      await writeFile(
        join(dir, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { module: 'nodenext', target: 'es2023', strict: true, noEmit: true, types: ['node'], skipLibCheck: false }, files: ['check.ts'] }),
      );
      await run(join(dir, 'node_modules', '.bin', 'tsc'), ['-p', '.'], { cwd: dir, env, shell });
      log('consumer typecheck passed');
    }

    if (problems.length) fail(problems.join('\n'));
    log(`install test passed (${pm} + ${runtime})`);
  } finally {
    await registry.close();
    if (!values.keep) await rm(dir, { recursive: true, force: true });
    else log(`kept ${dir}`);
  }
}
