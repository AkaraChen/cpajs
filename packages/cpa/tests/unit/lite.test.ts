// scripts/lite.ts: the pins that make an upstream change fail the lite build.
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LITE_CPA_DIRS, LITE_FORBIDDEN_MODULES, LITE_TOKENIZER, checkLitePins, type OverlayDir } from '../../../../scripts/lite.ts';

let root: string;
let source: string;
let tokenizer: string;

async function writeTree(base: string, spec: OverlayDir): Promise<void> {
  await mkdir(join(base, spec.dir), { recursive: true });
  for (const file of [...spec.keep, ...Object.keys(spec.pinned)]) await writeFile(join(base, spec.dir, file), 'package x\n');
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cpajs-lite-pins-'));
  source = join(root, 'cpa');
  tokenizer = join(root, 'tokenizer');
  for (const spec of LITE_CPA_DIRS) await writeTree(source, spec);
  await writeTree(tokenizer, LITE_TOKENIZER.dir);
  await writeFile(join(source, 'go.mod'), 'module github.com/router-for-me/CLIProxyAPI/v8\n');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('lite overlay pins', () => {
  it('reports every pinned file whose content differs, and nothing else', async () => {
    const problems = await checkLitePins(source, tokenizer);
    const pinned = [...LITE_CPA_DIRS, LITE_TOKENIZER.dir].flatMap((spec) => Object.keys(spec.pinned).map((f) => `${spec.dir}/${f}`));
    expect(problems).toHaveLength(pinned.length);
    for (const file of pinned) expect(problems.some((p) => p.includes(`${file}: changed upstream (sha256 `))).toBe(true);
  });

  it('reports new and removed upstream files in a stubbed package', async () => {
    await writeFile(join(source, 'internal/store/redis_store.go'), 'package store\n');
    await unlink(join(source, 'internal/tui/client.go'));
    await writeFile(join(source, 'internal/store/redis_store_test.go'), 'package store\n');
    const problems = await checkLitePins(source, tokenizer);
    expect(problems).toContain('CLIProxyAPI/internal/store/redis_store.go: new upstream file, not covered by the lite overlay');
    expect(problems).toContain('CLIProxyAPI/internal/tui/client.go: no longer exists upstream');
    // Test files are not built, so they are not pinned.
    expect(problems.some((p) => p.includes('redis_store_test.go'))).toBe(false);
  });

  it('refuses a go.mod that already replaces the tokenizer', async () => {
    await writeFile(join(source, 'go.mod'), `module x\n\nreplace ${LITE_TOKENIZER.module} => ../fork\n`);
    expect(await checkLitePins(source, tokenizer)).toContain(`CLIProxyAPI go.mod already replaces ${LITE_TOKENIZER.module}`);
  });

  it('forbids the modules of every removed feature', () => {
    for (const module of ['github.com/pion/webrtc/v4', 'github.com/go-git/go-git/v6', 'github.com/minio/minio-go/v7', 'github.com/jackc/pgx/v5', 'github.com/libp2p/zeroconf/v2', 'github.com/charmbracelet/bubbletea']) {
      expect(LITE_FORBIDDEN_MODULES.some((prefix) => module.startsWith(prefix)), module).toBe(true);
    }
    // Redis / Home mode stays.
    expect(LITE_FORBIDDEN_MODULES.some((prefix) => 'github.com/redis/go-redis/v9'.startsWith(prefix))).toBe(false);
  });
});
