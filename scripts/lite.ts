/**
 * The lite variant of the CLIProxyAPI build: what it removes, and the Go
 * `-overlay` that removes it without forking upstream.
 *
 *   node scripts/lite.ts [--source <dir>]          # check the pins and write the overlay
 *   node scripts/lite.ts --check-binary <path>     # fail if a removed module is linked in
 *
 * build-binary.ts --variant lite calls prepareLiteOverlay() and checkLiteBinary().
 *
 * The overlay deletes whole upstream files and adds the small stubs in lite/:
 *
 *   - CPA: lite/cpa/<package>/lite_stub.go replaces the removed files of four
 *     packages (TUI, mDNS discovery, the Codex live WebRTC relay, the remote
 *     token stores). Each stub returns an error naming the lite build.
 *   - github.com/tiktoken-go/tokenizer: only the o200k_base vocabulary is kept,
 *     embedded as a gzip blob that lite/vocabgen generates from the pinned
 *     module's o200k_base_vocab.go; the other encodings return the o200k codec.
 *     Go does not overlay files inside GOMODCACHE, so a patched copy of the
 *     module is written to .cache/lite/ and the overlay swaps CPA's go.mod for
 *     one with a `replace` directive pointing at it.
 *
 * Every file the overlay deletes or replaces is pinned by SHA-256, and the set
 * of non-test Go files in each touched directory is pinned too. A CPA or
 * tokenizer upgrade that changes any of them fails here, before Go runs, so
 * the stubs are reviewed against the new upstream instead of silently
 * dropping or keeping code. A change to a kept file's API fails to compile
 * against the stubs.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, posix, relative } from 'node:path';
import { CPA_RELEASE } from '../packages/cpa/src/server/cpa-version.ts';
import { fetchSource } from './fetch-source.ts';
import { CACHE_DIR, ROOT, args, fail, log, run } from './lib.ts';

export const LITE_DIR = join(ROOT, 'lite');

/** Removed from the lite binary. Shown in BUILD-INFO.json and the platform package README. */
export const LITE_REMOVED = [
  'terminal UI (-tui) and clipboard',
  'mDNS discovery (-discover, discovery.enabled advertising)',
  'Codex live WebRTC media relay (codex live-media-relay)',
  'Postgres, object storage (S3) and git token stores (PGSTORE_*, OBJECTSTORE_*, GITSTORE_*)',
  'tiktoken cl100k_base, p50k and r50k vocabularies (o200k_base counts for every model)',
] as const;

/**
 * Module path prefixes that must not appear in `go version -m` of a lite
 * binary. If one does, a removed feature came back through another import.
 */
export const LITE_FORBIDDEN_MODULES = [
  'github.com/pion/',
  'github.com/go-git/',
  'github.com/minio/',
  'github.com/jackc/pgx',
  'github.com/libp2p/zeroconf',
  'github.com/miekg/dns',
  'github.com/charmbracelet/',
  'github.com/atotto/clipboard',
] as const;

export interface OverlayDir {
  /** Directory relative to the module root. */
  dir: string;
  /** Non-test Go files that stay as they are upstream. */
  keep: readonly string[];
  /** Upstream files the overlay deletes or replaces, with their pinned SHA-256 (LF line endings). */
  pinned: Readonly<Record<string, string>>;
  /** Upstream file → replacement in lite/. Files in `pinned` but not here are deleted. */
  replace?: Readonly<Record<string, string>>;
  /** Files the overlay adds: name in the package → source in lite/. */
  add: Readonly<Record<string, string>>;
}

export const LITE_CPA_DIRS: readonly OverlayDir[] = [
  {
    dir: 'internal/tui',
    keep: ['client.go', 'loghook.go'],
    pinned: {
      'app.go': 'f7cca8a790d2c2ae46e49af155bc67eee23c87d77695ed3e9612db7d99fd74a0',
      'auth_tab.go': '87fa90a15638ee915f514f1c891be63fd01c647e1ef1f44f0668c46feeb0b41c',
      'browser.go': '32788c378f48e48c48ae9fba3714bb57b1340d0a45224df8d7f90b3dfb76046d',
      'config_tab.go': 'c79047623ccc4a36c7e9b5ae25f5d1a772fec0330bafc04b83f2d46f61a96d10',
      'dashboard.go': '89e70abe3f48cd5be172d0eb185cbda0385adbb8b8f363d7f09fcc43c16a859f',
      'i18n.go': 'cbbb4303e47f1b6fd46875a7f15fcaa2fe4d727b27620493ea7612fbc88641da',
      'keys_tab.go': 'bd86ef9d09abbda5408253ff1545170b623c44bb7dc7ec60bdb0f3513eb3096a',
      'logs_tab.go': 'd6594874a948d9990e2b441cd08c8b042aaf8fd8fbaa9f0081564c641c0a65dd',
      'oauth_tab.go': '1db5d2498c41080abdde64f0c5aa1901e690402558217b67d3891caa251f506c',
      'styles.go': '67438c0864cc0d05e92785256fca183fffe1605d7a2253a06cc5c5e4fff65b72',
    },
    add: { 'lite_stub.go': 'cpa/internal/tui/lite_stub.go' },
  },
  {
    dir: 'internal/discovery',
    keep: ['id.go', 'interfaces.go', 'service.go', 'spec.go', 'types.go'],
    pinned: {
      'browse_queries.go': '7a4ac6bf7f3f0c2ae1f28cd8f7f09a2c1fc6a06dd270468628d15e9fa6d67510',
      'browse_resolver.go': 'ac34d8314f5dcbb288c2e1521b7211638661157d72023bf289c91abd90cda9da',
      'zeroconf.go': 'f39fe007c74dbfed61f51429a4d18f68905424f4a90fa7f4cdf1952a91d96c4f',
    },
    add: { 'lite_stub.go': 'cpa/internal/discovery/lite_stub.go' },
  },
  {
    dir: 'internal/client/codex/live',
    keep: ['capabilities.go', 'client_secret.go', 'live.go', 'sideband.go', 'websocket.go'],
    pinned: {
      'media.go': 'b9b32f70aa6cb09e5297353cebb8399fc7d01aaeff565488c36e54e2fe2c3966',
      'media_unsupported.go': '22491021b7e97d84ba6be784a5a506f07b568f71b418b46352fdc890b5050a56',
      'tcp_proxy.go': 'abe680df47f55ee59b712f246f2ed1b2fac4993255214cacd53583f124239a5e',
    },
    add: { 'lite_stub.go': 'cpa/internal/client/codex/live/lite_stub.go' },
  },
  {
    dir: 'internal/store',
    keep: [],
    pinned: {
      'config_mirror.go': '9fd1f2d5692c29a4ed7059b5532345c008ba6f8f4204815b805e33549aa1d98f',
      'git_checkout.go': '6260d1542d6043bbd5e1a7dbacbf2222f8362ce2235e8eafcb127dc8692653bf',
      'git_config.go': '9846ab3240a613b3ad2157509cc5c617e51a412061767cceb169a3157dc6b37b',
      'git_refresh_journal.go': '831e8b4ab38c175d6fe1b4feeb3174e46f50ead94a33904fd84b274b44d72382',
      'git_worktree.go': '484b124f65cffb6c9ee0c9230dd4063215bdcb1a8340f8bbb25efa090d885d2f',
      'gitstore.go': 'b7318d36d80f1ffbc007267132f37b17c957f87007b0633845358bfca1e02c2f',
      'object_refresh_journal.go': '628f0c75f66835e3ed18c48f40117b11e6b275ef86739f4661053a413cc3aa87',
      'objectstore.go': 'e87e1bfbd95deb49e1aa2830b2fb548dd449c5d04830a72e0b00dde4215ee501',
      'postgres_cooldown_store.go': '9822755903339e888729b36d78bb2a34b19648495f4d84ee68be1cf956eb4187',
      'postgres_refresh_journal.go': 'c32760a60929267281f0953fece218f4fd0e9d7ba177ddc51c5844b8e24f6445',
      'postgresstore.go': 'be5d571315feaa1275810e3f8a35ae8503b3cf2507994dabb1328842958cefff',
    },
    add: { 'lite_stub.go': 'cpa/internal/store/lite_stub.go' },
  },
];

/** The tokenizer module CPA's go.mod pins, and how the lite build trims it. */
export const LITE_TOKENIZER = {
  module: 'github.com/tiktoken-go/tokenizer',
  version: 'v0.8.1',
  dir: {
    dir: 'codec',
    keep: ['codec.go', 'o200k_base.go', 'regexp.gen.go', 'regexp.go', 'vocab.go'],
    pinned: {
      'cl100k_base.go': '646862e43885712054bbb078a0173bad73950b3068ebe50bfcffd134e7ae4329',
      'cl100k_base_vocab.go': '8c816b370c882acf1acdb2053b799d5728ca2603b8fe1c6d64bf1c239a0dc35e',
      'o200k_base_vocab.go': '0231de1d1df2f838c2ab450d12ffa6b635aa0aa69d24b4585af55a09bf4fb8c7',
      'p50k_base.go': '8c7e112248cfd38e787b8fd0ad2a66d5b7844b19ed73179dda8c8e45461173ee',
      'p50k_base_vocab.go': 'ecb4c3b970e0350f7a6ae54b7f5f4381613e205d7a9ef523eba3573bfecc6ebf',
      'p50k_edit.go': '1debc38eaea74ef8ba163200061a1c204589f3d4b8cc6c9a1a54a2c6399e4c06',
      'r50k_base.go': '23eb13ac21a77cb5c78835af1ea81128da2b81434571cf57354209c451dd1ad7',
      'r50k_base_vocab.go': '2e55b78a000e68ec8dfc9232b16683a61d3ce9ca5dc9520e077d0dbc1d265922',
    },
    replace: { 'o200k_base_vocab.go': 'tokenizer/codec/o200k_base_vocab.go' },
    add: { 'lite_aliases.go': 'tokenizer/codec/lite_aliases.go' },
  } satisfies OverlayDir,
} as const;

/** Name of the generated vocabulary blob inside the tokenizer's codec package. */
const VOCAB_BLOB = 'o200k_base.vocab.gz';

function sha256(text: Buffer): string {
  // A Windows checkout may have CRLF line endings; the pins are for LF.
  return createHash('sha256').update(text.toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');
}

/** Checks one directory against its pins; returns the problems found. */
async function checkDir(root: string, spec: OverlayDir, label: string): Promise<string[]> {
  const dir = join(root, spec.dir);
  if (!existsSync(dir)) return [`${label}/${spec.dir}: directory is missing`];
  const problems: string[] = [];
  const actual = (await readdir(dir)).filter((f) => f.endsWith('.go') && !f.endsWith('_test.go')).sort();
  const expected = [...spec.keep, ...Object.keys(spec.pinned)].sort();
  for (const f of actual) if (!expected.includes(f)) problems.push(`${label}/${spec.dir}/${f}: new upstream file, not covered by the lite overlay`);
  for (const f of expected) if (!actual.includes(f)) problems.push(`${label}/${spec.dir}/${f}: no longer exists upstream`);
  for (const [file, pin] of Object.entries(spec.pinned)) {
    if (!actual.includes(file)) continue;
    const hash = sha256(await readFile(join(dir, file)));
    if (hash !== pin) problems.push(`${label}/${spec.dir}/${file}: changed upstream (sha256 ${hash}, pinned ${pin})`);
  }
  for (const source of [...Object.values(spec.add), ...Object.values(spec.replace ?? {})]) {
    if (!existsSync(join(LITE_DIR, source))) problems.push(`lite/${source} is missing`);
  }
  return problems;
}

/** Locates the tokenizer module in the module cache, downloading it if needed. */
async function tokenizerDir(source: string): Promise<string> {
  const out = await run('go', ['mod', 'download', '-json', LITE_TOKENIZER.module], {
    cwd: source,
    capture: true,
    env: { ...process.env, GOTOOLCHAIN: process.env.GOTOOLCHAIN ?? `go${CPA_RELEASE.goVersion}` },
  });
  const info = JSON.parse(out) as { Version?: string; Dir?: string; Error?: string };
  if (info.Error || !info.Dir) fail(`go mod download ${LITE_TOKENIZER.module}: ${info.Error ?? 'no directory'}`);
  if (info.Version !== LITE_TOKENIZER.version) {
    fail(`CPA ${CPA_RELEASE.tag} requires ${LITE_TOKENIZER.module} ${info.Version}, the lite overlay is pinned to ${LITE_TOKENIZER.version}; review lite/tokenizer and scripts/lite.ts`);
  }
  return info.Dir;
}

export interface LiteOverlay {
  /** Overlay JSON for `go build -overlay`. */
  overlay: string;
  /** Generated directory: the overlay, the patched tokenizer module and its go.mod. */
  generated: string;
}

/**
 * Paths as the Go command will see them. The defaults are this host's; the
 * manylinux container build mounts the source, lite/ and the generated
 * directory elsewhere.
 */
export interface LitePaths {
  source: string;
  lite: string;
  generated: string;
}

/** Files of the tokenizer module the patched copy needs; the rest (cmd/, internal/, tests) is not imported. */
const TOKENIZER_ROOT_FILES = ['go.mod', 'go.sum', 'LICENSE', 'tokenizer.go'];

/**
 * Verifies the pins against `source` and the pinned tokenizer module, writes a
 * patched copy of the tokenizer module (Go refuses overlays inside
 * GOMODCACHE, so it is reached through a `replace` directive in an overlaid
 * go.mod) with the generated vocabulary blob, and writes the overlay JSON.
 * Fails with every mismatch listed.
 */
/**
 * Compares a CLIProxyAPI checkout and the tokenizer module directory with the
 * pins; returns one line per mismatch (empty when everything matches).
 */
export async function checkLitePins(source: string, tokenizer: string): Promise<string[]> {
  const problems = [
    ...(await Promise.all(LITE_CPA_DIRS.map((spec) => checkDir(source, spec, 'CLIProxyAPI')))).flat(),
    ...(await checkDir(tokenizer, LITE_TOKENIZER.dir, `${LITE_TOKENIZER.module}@${LITE_TOKENIZER.version}`)),
  ];
  const goMod = await readFile(join(source, 'go.mod'), 'utf8').catch(() => '');
  if (!goMod) problems.push('CLIProxyAPI go.mod is missing');
  if (new RegExp(`^\\s*replace\\s.*${LITE_TOKENIZER.module.replaceAll('.', '\\.')}`, 'm').test(goMod)) {
    problems.push(`CLIProxyAPI go.mod already replaces ${LITE_TOKENIZER.module}`);
  }
  return problems;
}

export async function prepareLiteOverlay(source: string, container?: LitePaths): Promise<LiteOverlay> {
  const tokenizer = await tokenizerDir(source);
  const tok = LITE_TOKENIZER.dir;
  const problems = await checkLitePins(source, tokenizer);
  if (problems.length) {
    fail(
      `the lite overlay no longer matches CLIProxyAPI ${CPA_RELEASE.tag}:\n  - ${problems.join('\n  - ')}\n` +
        'Review the upstream change against lite/ and update the pins in scripts/lite.ts.',
    );
  }

  const goMod = await readFile(join(source, 'go.mod'), 'utf8');
  const generated = join(CACHE_DIR, 'lite', `${CPA_RELEASE.tag}-${CPA_RELEASE.commit.slice(0, 7)}`);
  const patched = join(generated, 'tokenizer');
  await rm(patched, { recursive: true, force: true });
  await mkdir(join(patched, tok.dir), { recursive: true });
  for (const file of TOKENIZER_ROOT_FILES) await copy(join(tokenizer, file), join(patched, file));
  for (const file of tok.keep) await copy(join(tokenizer, tok.dir, file), join(patched, tok.dir, file));
  for (const [file, from] of Object.entries({ ...tok.replace, ...tok.add })) await copy(join(LITE_DIR, from), join(patched, tok.dir, file));
  await run('go', ['run', '.', join(tokenizer, tok.dir, 'o200k_base_vocab.go'), join(patched, tok.dir, VOCAB_BLOB)], {
    cwd: join(LITE_DIR, 'vocabgen'),
    env: { ...process.env, GOTOOLCHAIN: process.env.GOTOOLCHAIN ?? `go${CPA_RELEASE.goVersion}`, GOOS: '', GOARCH: '', CGO_ENABLED: '0', GOFLAGS: '' },
  });

  const p = container ?? { source, lite: LITE_DIR, generated };
  // Container paths are POSIX; host paths use the host separator.
  const join_ = container ? (...parts: string[]) => parts.join('/') : join;
  const suffix = container ? '.container' : '';
  const replace: Record<string, string> = {};
  for (const spec of LITE_CPA_DIRS) {
    for (const file of Object.keys(spec.pinned)) replace[join_(p.source, spec.dir, file)] = '';
    for (const [file, from] of Object.entries(spec.add)) replace[join_(p.source, spec.dir, file)] = join_(p.lite, from);
  }
  const modPath = join(generated, `go${suffix}.mod`);
  // Relative to the source so the binary's build info does not record this machine's checkout path.
  const rel = (container ? posix.relative(p.source, posix.join(p.generated, 'tokenizer')) : relative(source, patched)).replaceAll('\\', '/');
  const target = isAbsolute(rel) || /^[A-Za-z]:/.test(rel) ? rel : rel.startsWith('../') ? rel : `./${rel}`;
  await writeFile(modPath, `${goMod.replace(/\r\n/g, '\n').trimEnd()}\n\n// cpajs lite build (scripts/lite.ts)\nreplace ${LITE_TOKENIZER.module} => ${target}\n`);
  replace[join_(p.source, 'go.mod')] = join_(p.generated, `go${suffix}.mod`);

  const overlay = join(generated, `overlay${suffix}.json`);
  await writeFile(overlay, `${JSON.stringify({ Replace: replace }, null, 2)}\n`);
  log(`lite overlay: ${Object.keys(replace).length} entries in ${relative(ROOT, overlay)}`);
  return { overlay, generated };
}

async function copy(from: string, to: string): Promise<void> {
  await copyFile(from, to);
  // Module cache files are read-only; keep the copy removable.
  await chmod(to, 0o644);
}

/** Fails if `go version -m` lists a module the lite build must not link. */
export async function checkLiteBinary(binary: string): Promise<void> {
  const out = await run('go', ['version', '-m', binary], { capture: true });
  const modules = out
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols[0] === 'dep' || cols[0] === '=>')
    .map((cols) => cols[1] ?? '');
  if (modules.length === 0) fail(`go version -m ${binary} listed no modules`);
  const found = modules.filter((m) => LITE_FORBIDDEN_MODULES.some((prefix) => m.startsWith(prefix)));
  if (found.length) fail(`${binary} is a lite build but links removed modules: ${[...new Set(found)].join(', ')}`);
  log(`${relative(ROOT, binary)}: ${modules.length} modules, none of the removed ones`);
}

if (import.meta.main) {
  const values = args({ source: { type: 'string' }, 'check-binary': { type: 'string' } });
  if (values['check-binary']) {
    await checkLiteBinary(values['check-binary']);
  } else {
    const source = await fetchSource(values.source);
    const { overlay } = await prepareLiteOverlay(source);
    log(`overlay ready: ${overlay}`);
  }
}
