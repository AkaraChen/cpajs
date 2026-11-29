// The lite CLIProxyAPI build (scripts/build-binary.ts --variant lite): every
// removed feature must fail with an error that names the lite build, and token
// counts must match the full build for models upstream counts with o200k_base.
//
// Runs when a lite binary is found (CPA_LITE_BINARY or dist-bin/lite-<target>/);
// the count comparison also needs a full one (CPA_FULL_BINARY or dist-bin/<target>/).
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type CpaServer } from '../../src/server/index.ts';
import { findFullBinary, findLiteBinary } from './helpers.ts';

const lite = findLiteBinary();
const full = findFullBinary();
const LITE_ERROR = 'not available in the lite build of CLIProxyAPI';
const MODEL_KEY = 'lite-model-key';

interface Run {
  code: number | null;
  output: string;
}

/** Runs the binary to completion (one-shot commands and failed starts). */
function runBinary(binary: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}, timeoutMs = 30_000): Promise<Run> {
  return new Promise((resolve, reject) => {
    // A clean environment: no store variables leak in from the caller.
    const child = spawn(binary, args, { cwd, env: { PATH: process.env.PATH, HOME: cwd, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${args.join(' ')} did not exit within ${timeoutMs} ms:\n${output}`));
    }, timeoutMs);
    child.once('error', reject);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

describe.skipIf(!lite)('lite build: removed features report the lite build', () => {
  let dir: string;
  let config: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cpajs-lite-'));
    config = join(dir, 'config.yaml');
    // A management key so `-tui -standalone` gets as far as the TUI itself.
    await writeFile(config, `host: 127.0.0.1\nport: ${await freePort()}\nauth-dir: ./auths\nremote-management:\n  secret-key: lite-test\n`);
  });

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('-tui', async () => {
    const result = await runBinary(lite!, ['-config', config, '-tui'], dir);
    expect(result.code).toBe(1);
    expect(result.output).toContain(`TUI error: the terminal UI (-tui) is ${LITE_ERROR}`);
  });

  it('-tui -standalone (fails once the embedded server is up)', async () => {
    const result = await runBinary(lite!, ['-config', config, '-tui', '-standalone', '-password', 'lite-test'], dir);
    expect(result.code).toBe(1);
    expect(result.output).toContain(`TUI error: the terminal UI (-tui) is ${LITE_ERROR}`);
  });

  it.each([
    ['discover', (config: string) => ['discover', '-config', config, '-timeout', '1']],
    ['-discover', (config: string) => ['-config', config, '-discover', '-discover-timeout', '1']],
  ])('%s', async (_name, args) => {
    const result = await runBinary(lite!, args(config), dir);
    expect(result.code).toBe(1);
    expect(result.output).toContain(`Error scanning LAN: mDNS discovery is ${LITE_ERROR}`);
  });

  it('-discover-json', async () => {
    const result = await runBinary(lite!, ['-config', config, '-discover-json', '-discover-timeout', '1'], dir);
    expect(result.code).toBe(1);
    const json = JSON.parse(result.output) as { error: string; gateways: unknown[] };
    expect(json.error).toContain(`mDNS discovery is ${LITE_ERROR}`);
    expect(json.gateways).toEqual([]);
  });

  it.each([
    ['PGSTORE_DSN', { PGSTORE_DSN: 'postgres://cpa@127.0.0.1:1/cpa' }, 'failed to initialize postgres token store'],
    ['OBJECTSTORE_ENDPOINT', { OBJECTSTORE_ENDPOINT: 'http://127.0.0.1:1', OBJECTSTORE_BUCKET: 'cpa' }, 'failed to initialize object token store'],
    ['GITSTORE_GIT_URL', { GITSTORE_GIT_URL: 'https://127.0.0.1:1/cpa.git' }, 'failed to bootstrap git-backed config'],
  ])('%s', async (_name, env, prefix) => {
    const result = await runBinary(lite!, ['-config', config], dir, env);
    expect(result.code).toBe(1);
    expect(result.output).toContain(`${prefix}: remote token stores (PGSTORE_*, OBJECTSTORE_*, GITSTORE_*) are ${LITE_ERROR}`);
  });

  it('the Codex live media relay, when enabled', async () => {
    const logs: string[] = [];
    const server = await startServer({
      binaryPath: lite!,
      management: false,
      localModel: true,
      onLog: (line) => logs.push(line.line),
      config: {
        access: { 'api-keys': [MODEL_KEY] },
        oauth: { providers: { codex: { 'live-media-relay': { enabled: true } } } },
      },
    });
    try {
      const response = await fetch(`${server.baseUrl}/realtime/calls`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${MODEL_KEY}`, 'Content-Type': 'application/sdp' },
        body: 'v=0\r\n',
      });
      expect(response.status).toBe(503);
      const body = (await response.json()) as { error: { message: string } };
      expect(body.error.message).toContain(`the Codex live media relay (WebRTC) is ${LITE_ERROR}`);
      expect(logs.some((line) => line.includes('failed to configure Codex Live media relay') && line.includes(LITE_ERROR))).toBe(true);
    } finally {
      await server.stop();
    }
  });
});

/** Payloads for POST /v1/messages/count_tokens, covering scripts, emoji, code and repetition. */
const PAYLOADS = [
  'Hello, world!',
  'Grüße aus Zürich — naïve café, ½ price, “quotes” and ‘apostrophes’.',
  '你好，世界。これは日本語の文章です。한국어 문장도 있습니다. Привет, мир! مرحبا بالعالم',
  '🌍🚀✨ emoji 👩‍👩‍👧‍👦 family, flags 🇯🇵🇺🇸, skin tones 👍🏽',
  'function fib(n: number): number {\n  return n < 2 ? n : fib(n - 1) + fib(n - 2);\n}\nconsole.log([...Array(10).keys()].map(fib));\n',
  'The quick brown fox jumps over the lazy dog. '.repeat(200),
];

/** Models upstream counts with o200k_base (gpt-5*, gpt-4o, gpt-4.1, and unknown names for OpenAI-compatible providers). */
const O200K_MODELS = ['gpt-5.5', 'gpt-4o', 'gpt-4.1', 'fake-model'];

async function countTokens(server: CpaServer, model: string, text: string): Promise<number> {
  const response = await fetch(`${server.baseUrl}/messages/count_tokens`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${MODEL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 16, system: 'You are terse.', messages: [{ role: 'user', content: text }] }),
  });
  if (response.status !== 200) throw new Error(`count_tokens ${model}: ${response.status} ${await response.text()}`);
  return ((await response.json()) as { input_tokens: number }).input_tokens;
}

describe.skipIf(!lite || !full)('lite build: token counts match the full build', () => {
  const servers: Record<'lite' | 'full', CpaServer | undefined> = { lite: undefined, full: undefined };

  beforeAll(async () => {
    // Counting happens in CPA; the upstream is never contacted.
    const models = [...O200K_MODELS, 'gpt-4'].map((name) => ({ name, alias: name }));
    const config = {
      access: { 'api-keys': [MODEL_KEY] },
      'api-keys': { 'openai-compatibility': [{ name: 'counting', 'base-url': 'http://127.0.0.1:9/v1', keys: [{ 'api-key': 'unused' }], models }] },
    };
    [servers.lite, servers.full] = await Promise.all([
      startServer({ binaryPath: lite!, management: false, localModel: true, config }),
      startServer({ binaryPath: full!, management: false, localModel: true, config }),
    ]);
  });

  afterAll(async () => {
    await Promise.all([servers.lite?.stop(), servers.full?.stop()]);
  });

  it.each(O200K_MODELS)('%s counts the same in both builds', async (model) => {
    for (const text of PAYLOADS) {
      const [liteCount, fullCount] = await Promise.all([countTokens(servers.lite!, model, text), countTokens(servers.full!, model, text)]);
      expect(liteCount, `${model}: ${text.slice(0, 40)}`).toBe(fullCount);
      expect(liteCount).toBeGreaterThan(0);
    }
  });

  it('counts cl100k models (gpt-4) with o200k_base, the documented difference', async () => {
    let differs = false;
    for (const text of PAYLOADS) {
      const [lite4, liteO200k, full4] = await Promise.all([
        countTokens(servers.lite!, 'gpt-4', text),
        countTokens(servers.lite!, 'gpt-4o', text),
        countTokens(servers.full!, 'gpt-4', text),
      ]);
      expect(lite4).toBe(liteO200k);
      if (lite4 !== full4) differs = true;
    }
    // The full build counts gpt-4 with cl100k_base, which differs on these payloads.
    expect(differs).toBe(true);
  });
});
