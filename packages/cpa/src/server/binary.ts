import { accessSync, chmodSync, constants, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveLitePackage, resolvePlatformPackage } from '../binary.ts';
import { CpaBinaryError } from './errors.ts';
import { LAUNCHER_NAME, LITE_TARGETS, TARGETS, UNSUPPORTED_PLATFORMS, binaryName, variantPackageName, type BinaryVariant, type Target } from './targets.ts';
import { DEFAULT_VARIANT } from './variant.ts';

export type Libc = 'glibc' | 'musl';

export interface HostPlatform {
  os: NodeJS.Platform;
  cpu: NodeJS.Architecture;
  /** Only meaningful on Linux. */
  libc?: Libc;
}

export interface ResolvedBinary {
  path: string;
  /** The platform package the binary came from, or undefined for `binaryPath` overrides. */
  packageName?: string;
  target?: Target;
  /** The variant of that platform package; undefined for `binaryPath` overrides. */
  variant?: BinaryVariant;
}

function resolvePackage(target: Target, variant: BinaryVariant): string | undefined {
  return variant === 'lite' ? resolveLitePackage(target.id) : resolvePlatformPackage(target.id);
}

/** Detects the C library of the running Linux system. */
export function detectLibc(): Libc | undefined {
  if (process.platform !== 'linux') return undefined;
  try {
    const report = process.report?.getReport() as { header?: { glibcVersionRuntime?: string } } | undefined;
    if (report?.header) return report.header.glibcVersionRuntime ? 'glibc' : 'musl';
  } catch {
    // Fall through to the filesystem probe; some runtimes do not implement process.report.
  }
  try {
    if (readdirSync('/lib').some((name) => name.startsWith('ld-musl-'))) return 'musl';
  } catch {
    // Ignore unreadable /lib.
  }
  return 'glibc';
}

export function currentPlatform(): HostPlatform {
  const libc = detectLibc();
  return libc ? { os: process.platform, cpu: process.arch, libc } : { os: process.platform, cpu: process.arch };
}

/**
 * Returns the targets that can run on a host, best match first.
 *
 * On Linux the libc-specific build is preferred, followed by the static
 * portable build of the other libc, which runs anywhere on the same CPU.
 */
export function candidateTargets(host: HostPlatform): Target[] {
  const matches = TARGETS.filter((t) => t.os === host.os && t.cpu === host.cpu);
  const score = (t: Target): number => {
    if (t.libc === undefined || t.libc === host.libc) return 0;
    return t.build === 'portable' ? 1 : Number.POSITIVE_INFINITY;
  };
  return matches.filter((t) => Number.isFinite(score(t))).sort((a, b) => score(a) - score(b));
}

function ensureExecutable(path: string, source: string): void {
  if (!existsSync(path)) {
    throw new CpaBinaryError('missing', `CLIProxyAPI binary not found at ${path} (${source}).`);
  }
  if (!statSync(path).isFile()) {
    throw new CpaBinaryError('missing', `CLIProxyAPI binary path ${path} is not a file (${source}).`);
  }
  if (process.platform === 'win32') return;
  try {
    accessSync(path, constants.X_OK);
  } catch {
    // Some package managers drop the executable bit on extraction; restore it once.
    try {
      chmodSync(path, 0o755);
      accessSync(path, constants.X_OK);
    } catch {
      throw new CpaBinaryError('not-executable', `CLIProxyAPI binary at ${path} is not executable (${source}).`);
    }
  }
}

/**
 * Locates the CLIProxyAPI executable.
 *
 * `binaryPath` overrides the lookup. Otherwise the platform package installed
 * through the main package's optionalDependencies is used: `@cpajs/<target>`
 * for the `full` variant (the default in @cpajs/cpa), `@cpajs/lite-<target>`
 * for `lite` (the default in @cpajs/cpa-lite).
 */
export function resolveBinary(options: { binaryPath?: string; platform?: HostPlatform; variant?: BinaryVariant } = {}): ResolvedBinary {
  if (options.binaryPath) {
    ensureExecutable(options.binaryPath, 'binaryPath option');
    return { path: options.binaryPath };
  }

  const variant = options.variant ?? DEFAULT_VARIANT;
  if (variant !== 'full' && variant !== 'lite') {
    throw new CpaBinaryError('unsupported-platform', `Unknown binary variant ${String(variant)}; expected 'full' or 'lite'.`);
  }
  const host = options.platform ?? currentPlatform();
  const hostLabel = `${host.os}-${host.cpu}${host.libc ? ` (${host.libc})` : ''}`;
  const all = candidateTargets(host);
  const candidates = variant === 'lite' ? all.filter((t) => t.lite === true) : all;
  if (variant === 'lite' && candidates.length === 0 && all.length > 0) {
    throw new CpaBinaryError(
      'unsupported-platform',
      `No lite CLIProxyAPI build for ${hostLabel}. Lite packages exist for: ${LITE_TARGETS.map((t) => t.id).join(', ')}. ` +
        `Use variant 'full' (@cpajs/cpa) or pass binaryPath.`,
    );
  }
  if (candidates.length === 0) {
    const supported = TARGETS.map((t) => t.id).join(', ');
    const reason = UNSUPPORTED_PLATFORMS[`${host.os}-${host.cpu}`] ?? UNSUPPORTED_PLATFORMS[`${host.os}-*`];
    throw new CpaBinaryError(
      'unsupported-platform',
      `No prebuilt CLIProxyAPI binary for ${hostLabel}${reason ? ` (${reason})` : ''}. ` +
        `Supported targets: ${supported}. Pass binaryPath to use your own build.`,
    );
  }

  for (const target of candidates) {
    const manifest = resolvePackage(target, variant);
    if (manifest === undefined) continue;
    const name = variantPackageName(target, variant);
    const path = join(dirname(manifest), 'bin', binaryName(target));
    ensureExecutable(path, name);
    return { path, packageName: name, target, variant };
  }

  const expected = candidates.map((t) => variantPackageName(t, variant)).join(' or ');
  if (variant === 'lite') {
    throw new CpaBinaryError(
      'package-not-installed',
      `The lite CLIProxyAPI binary package for ${hostLabel} is not installed (expected ${expected}). ` +
        'Install @cpajs/cpa-lite, which depends on it, or add it to your dependencies; or pass binaryPath.',
    );
  }
  const otherVariant = candidates.find((t) => t.lite === true && resolveLitePackage(t.id) !== undefined);
  if (otherVariant !== undefined) {
    throw new CpaBinaryError(
      'package-not-installed',
      `The CLIProxyAPI binary package for ${hostLabel} is not installed (expected ${expected}), ` +
        `but the lite build ${variantPackageName(otherVariant, 'lite')} is. Pass variant: 'lite' to use it.`,
    );
  }
  throw new CpaBinaryError(
    'package-not-installed',
    `The CLIProxyAPI binary package for ${hostLabel} is not installed (expected ${expected}). ` +
      'It is an optional dependency of @cpajs/cpa; reinstall without --no-optional / --omit=optional, ' +
      'make sure your lockfile was not created on another platform without it, or pass binaryPath.',
  );
}

/** How the launcher keeps CPA from outliving this process. */
export type LauncherMode = 'exec' | 'supervise';

export interface ResolvedLauncher {
  path: string;
  /**
   * `exec` (Linux): the launcher sets PR_SET_PDEATHSIG and becomes CPA.
   * `supervise` (macOS, BSD): the launcher stays as CPA's parent and stops it
   * when its stdin pipe from this process closes.
   */
  mode: LauncherMode;
}

function isExecutable(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Finds `cpa-launcher` for a CPA binary: next to the binary first (platform
 * packages and local builds keep both in one directory), then in an installed
 * platform package. Returns undefined on Windows, where Node already places
 * child processes in a job object that is closed (and its processes killed)
 * when this process exits.
 */
export function resolveLauncher(
  cpaPath: string,
  platform: HostPlatform = currentPlatform(),
  variant: BinaryVariant = DEFAULT_VARIANT,
): ResolvedLauncher | undefined {
  if (platform.os === 'win32') return undefined;
  const mode: LauncherMode = platform.os === 'linux' ? 'exec' : 'supervise';
  const candidates = [join(dirname(cpaPath), LAUNCHER_NAME)];
  for (const target of candidateTargets(platform)) {
    const manifest = resolvePackage(target, variant);
    if (manifest !== undefined) candidates.push(join(dirname(manifest), 'bin', LAUNCHER_NAME));
  }
  const path = candidates.find(isExecutable);
  return path === undefined ? undefined : { path, mode };
}
