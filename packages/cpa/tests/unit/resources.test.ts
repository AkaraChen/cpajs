import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CpaHttpError,
  type CpaApiKeyProvider,
  type CpaConfig,
} from '../../src/client/index.ts';
import { attachmentFilename } from '../../src/client/resources/download.ts';
import { mockClient } from './helpers.ts';

const ok = { status: 'ok', 'config-version': 8 };

describe('attachmentFilename', () => {
  it('prefers the RFC 5987 filename* parameter and decodes it', () => {
    expect(
      attachmentFilename(
        new Headers({ 'Content-Disposition': `attachment; filename="fallback.log"; filename*=UTF-8''%E6%97%A5%E5%BF%97.log` }),
      ),
    ).toBe('日志.log');
    // The encoded value may itself be quoted.
    expect(
      attachmentFilename(new Headers({ 'Content-Disposition': `attachment; filename*=UTF-8''"na%C3%AFve.log"` })),
    ).toBe('naïve.log');
  });

  it('falls back to filename when filename* is malformed, and returns undefined without a header', () => {
    expect(
      attachmentFilename(new Headers({ 'Content-Disposition': 'attachment; filename="fallback.log"; filename*=UTF-8\'\'%E6' })),
    ).toBe('fallback.log');
    expect(attachmentFilename(new Headers({ 'Content-Disposition': 'attachment' }))).toBeUndefined();
    expect(attachmentFilename(new Headers())).toBeUndefined();
  });
});

describe('config', () => {
  it('returns data with the ETag and sends If-Match on writes', async () => {
    const { client, calls } = mockClient((req) =>
      req.method === 'GET'
        ? Response.json({ 'config-version': 8 }, { headers: { ETag: '"abc"' } })
        : Response.json(ok, { headers: { ETag: '"def"' } }),
    );
    const read = await client.config.get();
    expect(read).toEqual({ data: { 'config-version': 8 }, etag: '"abc"' });
    const written = await client.config.patch({ routing: { strategy: 'fill-first' } }, { ifMatch: read.etag! });
    expect(written).toEqual({ data: ok, etag: '"def"' });
    expect(calls[1]!.method).toBe('PATCH');
    expect(calls[1]!.url.pathname).toBe('/v8/management/config');
    expect(calls[1]!.headers.get('if-match')).toBe('"abc"');
    expect(JSON.parse(calls[1]!.body)).toEqual({ routing: { strategy: 'fill-first' } });
  });

  it('types set and patchPath values by path', async () => {
    const { client, calls } = mockClient(() => Response.json(ok));
    // Values typed as CpaConfig sections must be accepted, although interfaces have no index signature.
    const apiKeys: CpaConfig['api-keys'] = { claude: [{ keys: [{ 'api-key': 'k' }] }] };
    const routing: NonNullable<CpaConfig['routing']> = { strategy: 'fill-first' };
    await client.config.set('api-keys', apiKeys!);
    await client.config.patchPath('routing', routing);
    await client.config.set('oauth/model-alias/claude', [{ name: 'a', alias: 'b' }]);
    await client.config.set('plugins/configs/my-plugin/option', 'anything');
    const dynamic: string = 'routing/strategy';
    await client.config.set(dynamic, 1);
    // @ts-expect-error a known path takes its own value type
    await client.config.set('routing/retry/request-retry', 'two');
    // @ts-expect-error unknown keys inside a known section are rejected
    await client.config.patchPath('routing', { retyr: {} });
    expect(calls.map((c) => c.url.pathname.replace('/v8/management/config/', ''))).toEqual([
      'api-keys',
      'routing',
      'oauth/model-alias/claude',
      'plugins/configs/my-plugin/option',
      'routing/strategy',
      'routing/retry/request-retry',
      'routing',
    ]);
  });

  it('types tuple and union paths by the value at that path', async () => {
    const { client } = mockClient(() => Response.json(ok));
    // A tuple path gets the same value type as its slash-separated form.
    await client.config.set(['api-keys', 'gemini'], [{ keys: [{ 'api-key': 'k' }] }]);
    await client.config.patchPath(['routing', 'retry'], { 'request-retry': 2 });
    const tuplePath = ['api-keys', 'claude'] as const;
    await client.config.set(tuplePath, [{ keys: [{ 'api-key': 'k' }] }]);

    // Template-literal unions take the union of the branches' value types.
    const channel = 'gemini' as 'gemini' | 'claude';
    await client.config.set(`api-keys/${channel}`, [{ keys: [{ 'api-key': 'k' }] }]);

    // Tuple unions resolve per branch too.
    const provider = 'gemini' as CpaApiKeyProvider;
    await client.config.set(['api-keys', provider], [{ keys: [{ 'api-key': 'k' }] }]);

    // Broad strings and arrays still accept any JSON-serialisable value.
    const dynamic: string = 'routing/strategy';
    const dynamicProvider: string = 'gemini';
    const broad: readonly string[] = ['api-keys', 'gemini'];
    await client.config.set(dynamic, 1);
    await client.config.set(`api-keys/${dynamicProvider}`, { anything: true });
    await client.config.set(broad, [1, 2, 3]);

    // @ts-expect-error a known tuple path takes its own value type
    await client.config.set(['routing', 'retry', 'request-retry'], 'two');
    // @ts-expect-error a union of known paths takes the union of their value types
    await client.config.set(['api-keys', channel], 'not-a-group');
  });

  it('maps every route', async () => {
    const { client, calls } = mockClient((req) => (req.url.pathname.endsWith('.yaml') && req.method === 'GET' ? new Response('a: 1\n') : Response.json(ok)));
    await client.config.replace({ 'config-version': 8 });
    expect((await client.config.getYaml()).data).toBe('a: 1\n');
    expect((await client.config.getYaml({ raw: true })).data).toBe('a: 1\n');
    await client.config.replaceYaml('config-version: 8\n');
    await client.config.getPath('server/port');
    await client.config.set(['plugins', 'configs', 'my plugin'], { enabled: true });
    await client.config.patchPath('routing', { retry: { 'request-retry': 1 } });
    await client.config.delete('routing/strategy');
    expect(calls.map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([
      'PUT /v8/management/config',
      'GET /v8/management/config.yaml',
      'GET /v8/management/config.yaml?raw=true',
      'PUT /v8/management/config.yaml',
      'GET /v8/management/config/server/port',
      'PUT /v8/management/config/plugins/configs/my%20plugin',
      'PATCH /v8/management/config/routing',
      'DELETE /v8/management/config/routing/strategy',
    ]);
    expect(calls[3]!.contentType).toBe('application/yaml');
    expect(calls[3]!.body).toBe('config-version: 8\n');
    expect(calls[7]!.body).toBe('');
  });

  it('refuses an empty path for node operations', async () => {
    const { client } = mockClient();
    expect(() => client.config.delete('')).toThrow(/must not be empty/);
  });
});

describe('credentials', () => {
  it('uploads one file as a raw JSON body with ?name', async () => {
    const { client, calls } = mockClient();
    await client.credentials.upload({ name: 'codex-a.json', content: { type: 'codex', email: 'a@example.com' } });
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url.search).toBe('?name=codex-a.json');
    expect(calls[0]!.contentType).toBe('application/json');
    expect(JSON.parse(calls[0]!.body)).toEqual({ type: 'codex', email: 'a@example.com' });
  });

  it('uploads several files as multipart', async () => {
    const { client, calls } = mockClient(() => Response.json({ status: 'ok', uploaded: 2, files: ['a.json', 'b.json'] }));
    await client.credentials.uploadMany([
      { name: 'a.json', content: '{"type":"claude"}' },
      { name: 'b.json', content: new TextEncoder().encode('{"type":"codex"}') },
    ]);
    const files = calls[0]!.formData!.getAll('file') as File[];
    expect(files.map((f) => f.name)).toEqual(['a.json', 'b.json']);
    expect(await files[1]!.text()).toBe('{"type":"codex"}');
  });

  it('maps the remaining routes', async () => {
    const { client, calls } = mockClient((req) =>
      req.url.pathname.endsWith('/download') ? new Response('{"type":"codex"}', { headers: { 'Content-Type': 'application/json' } }) : Response.json({ status: 'ok' }),
    );
    await client.credentials.list({ page: 2, page_size: 10 });
    await client.credentials.deleteAll();
    await client.credentials.models('a.json');
    const blob = await client.credentials.download('a.json');
    await client.credentials.setStatus({ name: 'a.json', disabled: true });
    await client.credentials.patchFields({ name: 'a.json', priority: 3, 'metadata.x': 1 });
    await client.credentials.refresh({ auth_index: 'abc' });
    await client.credentials.refreshAll();
    await client.credentials.siwcStatus({ name: 'a.json' });
    await client.credentials.verify({ auth_index: 'abc', model: 'gpt-5' });
    expect(await blob.text()).toBe('{"type":"codex"}');
    expect(calls.map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([
      'GET /v8/management/credentials?page=2&page_size=10',
      'DELETE /v8/management/credentials?all=true',
      'GET /v8/management/credentials/models?name=a.json',
      'GET /v8/management/credentials/download?name=a.json',
      'PATCH /v8/management/credentials/status',
      'PATCH /v8/management/credentials/fields',
      'POST /v8/management/credentials/refresh',
      'POST /v8/management/credentials/refresh',
      'GET /v8/management/credentials/siwc/status?name=a.json',
      'POST /v8/management/credentials/verify',
    ]);
    expect(JSON.parse(calls[6]!.body)).toEqual({ auth_index: 'abc' });
    expect(JSON.parse(calls[7]!.body)).toEqual({ all: true });
    expect(JSON.parse(calls[9]!.body)).toEqual({ auth_index: 'abc', model: 'gpt-5' });
  });

  it('refresh returns the redacted list entry', async () => {
    const entry = { id: 'a.json', name: 'a.json', provider: 'codex', requires_sign_in: false, renewal_state: 'renewal_verified' };
    const { client } = mockClient(() => Response.json({ ok: true, auth: entry }));
    const result = await client.credentials.refresh({ name: 'a.json' });
    expect(result.auth).toEqual(entry);
    // @ts-expect-error metadata (raw tokens) is not part of the v8 refresh response
    expect(result.auth.metadata).toBeUndefined();
  });

  it('verify resolves on success and exposes the error body on failure', async () => {
    const ok = mockClient(() => Response.json({ status: 'ok', verified: true, recovery_stage: 'inference_verified', inference_verified: true }));
    await expect(ok.client.credentials.verify({ name: 'a.json' })).resolves.toMatchObject({ verified: true });
    const body = { status: 'error', verified: false, error: 'sign_in_required', recovery_stage: 'sign_in_required' };
    const failed = mockClient(() => Response.json(body, { status: 409 }));
    const error = await failed.client.credentials.verify({ name: 'a.json' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CpaHttpError);
    expect((error as CpaHttpError).status).toBe(409);
    expect((error as CpaHttpError).data).toEqual(body);
  });

});

describe('oauth', () => {
  it('starts with POST, polls status and cancels', async () => {
    let polls = 0;
    const { client, calls } = mockClient((req) => {
      if (req.url.pathname.endsWith('/auth-url')) return Response.json({ status: 'ok', url: 'https://login', state: 's1' });
      if (req.url.pathname.endsWith('/status')) return Response.json(++polls < 3 ? { status: 'wait' } : { status: 'ok' });
      return Response.json({ status: 'ok', cancelled: true });
    });
    const started = await client.oauth.start({ provider: 'claude', proxy_url: 'http://proxy:8080' });
    expect(started.state).toBe('s1');
    expect(JSON.parse(calls[0]!.body)).toEqual({ provider: 'claude', proxy_url: 'http://proxy:8080' });
    await expect(client.oauth.waitForCompletion('s1', { intervalMs: 1 })).resolves.toEqual({ status: 'ok' });
    expect(polls).toBe(3);
    await client.oauth.cancel('s1');
    expect(calls.at(-1)!.method).toBe('DELETE');
    expect(calls.at(-1)!.url.search).toBe('?state=s1');
  });

  it('sends the callback without the management key', async () => {
    const { client, calls } = mockClient();
    await client.oauth.callback({ redirect_url: 'http://localhost:54545/callback?code=c&state=s' });
    expect(calls[0]!.headers.get('authorization')).toBeNull();
    expect(calls[0]!.url.pathname).toBe('/v8/management/oauth/callback');
  });

  it('imports a vertex service account as multipart field "file"', async () => {
    const { client, calls } = mockClient();
    await client.oauth.importVertex({ serviceAccount: { project_id: 'p' }, location: 'europe-west4' });
    expect(calls[0]!.url.search).toBe('?provider=vertex');
    const form = calls[0]!.formData!;
    expect(await (form.get('file') as File).text()).toBe('{"project_id":"p"}');
    expect(form.get('location')).toBe('europe-west4');
  });

  it('maps siwc routes', async () => {
    const { client, calls } = mockClient();
    await client.oauth.siwcBind('codex-a.json');
    await client.oauth.siwcStatus({ auth_index: 'abc' });
    expect(calls.map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([
      'POST /v8/management/oauth/siwc/bind',
      'GET /v8/management/oauth/siwc/status?auth_index=abc',
    ]);
  });
});

describe('ops resources', () => {
  it('maps logs, usage, routing, requests and plugins', async () => {
    const { client, calls } = mockClient((req) =>
      req.url.pathname.includes('/logs/errors/') || req.url.pathname.includes('/logs/requests/')
        ? new Response('log text', { headers: { 'Content-Disposition': 'attachment; filename="error-1.log"' } })
        : Response.json({}),
    );
    await client.logs.get({ cursor: 'c', limit: 10 });
    await client.logs.clear();
    await client.logs.listErrorLogs();
    const file = await client.logs.downloadErrorLog('error-1.log');
    await client.logs.downloadRequestLog('req-12345678');
    await client.usage.apiKeys();
    await client.usage.popQueue(5);
    await client.routing.resetCooldown('abc');
    await client.routing.releaseSessionAffinity({ session_id: 'sess-1' });
    await client.routing.releaseSessionAffinity({ auth_index: 'abc' });
    await client.routing.modelDefinitions('claude');
    await client.routing.refreshModelDefinitions();
    await client.usage.inFlight();
    await client.requests.apiCall({ method: 'GET', url: 'https://example.com', header: { Authorization: 'Bearer $TOKEN$' } });
    await client.plugins.list();
    await client.plugins.delete('my-plugin');
    await client.plugins.store();
    await client.plugins.store({ refresh: true });
    await client.plugins.install('deepseek-search', { source: 'official' });
    await client.plugins.quota('p', 'abc');
    await client.plugins.resetQuota('p', 'abc');
    await client.plugins.invokeRoute('my plugin', 'jobs/run', { method: 'POST', generation: 3, sha256: 'a'.repeat(64), json: { x: 1 } });
    await client.plugins.invokeRoute('p', ['a b', 'c'], { method: 'GET', generation: 1n, query: { q: '1' } });
    expect(file.filename).toBe('error-1.log');
    expect(await file.blob.text()).toBe('log text');
    expect(calls.map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([
      'GET /v8/management/observability/logs?cursor=c&limit=10',
      'DELETE /v8/management/observability/logs',
      'GET /v8/management/observability/logs/errors',
      'GET /v8/management/observability/logs/errors/error-1.log',
      'GET /v8/management/observability/logs/requests/req-12345678',
      'GET /v8/management/observability/usage/api-keys',
      'GET /v8/management/observability/usage/queue?count=5',
      'POST /v8/management/routing/cooldown/reset',
      'DELETE /v8/management/routing/session-affinity?session_id=sess-1',
      'DELETE /v8/management/routing/session-affinity?auth_index=abc',
      'GET /v8/management/routing/model-definitions/claude',
      'POST /v8/management/routing/model-definitions/refresh',
      'GET /v8/management/observability/requests/in-flight',
      'POST /v8/management/requests/api-call',
      'GET /v8/management/plugins',
      'DELETE /v8/management/plugins/my-plugin',
      'GET /v8/management/plugins/store',
      'GET /v8/management/plugins/store?refresh=true',
      'POST /v8/management/plugins/store/deepseek-search/install?source=official',
      'GET /v8/management/plugins/p/quota?auth_index=abc',
      'DELETE /v8/management/plugins/p/quota?auth_index=abc',
      'POST /v8/management/plugin-routes/my%20plugin/jobs/run',
      'GET /v8/management/plugin-routes/p/a%20b/c?q=1',
    ]);
    expect(JSON.parse(calls[7]!.body)).toEqual({ auth_index: 'abc' });
    const [route, routeGet] = calls.slice(-2);
    expect(route!.headers.get('x-cpa-plugin-generation')).toBe('3');
    expect(route!.headers.get('x-cpa-plugin-sha256')).toBe('a'.repeat(64));
    expect(JSON.parse(route!.body)).toEqual({ x: 1 });
    expect(routeGet!.headers.get('x-cpa-plugin-generation')).toBe('1');
    expect(routeGet!.headers.has('x-cpa-plugin-sha256')).toBe(false);
  });

  it('refreshModelDefinitions returns the per-catalog result and rejects with the failure body on 502', async () => {
    const result = {
      ok: true,
      status: 'ok',
      catalog: 'https://example.com/models.json',
      codex_catalog: 'embed',
      devin_catalog: 'embed',
      sources: { catalog: 'https://example.com/models.json' },
      catalogs: {
        catalog: { source: 'https://example.com/models.json', refreshed: true, changed_providers: ['claude'] },
        'codex-catalog': { source: 'embed', refreshed: false, skipped: true },
      },
      changed_providers: ['claude'],
    };
    const ok = mockClient(() => Response.json(result));
    await expect(ok.client.routing.refreshModelDefinitions()).resolves.toEqual(result);
    expect(ok.calls[0]!.body).toBe('');
    const failure = { ...result, ok: false, error: 'fetch failed', status: undefined };
    const bad = mockClient(() => Response.json(failure, { status: 502 }));
    const error = await bad.client.routing.refreshModelDefinitions().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CpaHttpError);
    expect((error as CpaHttpError).status).toBe(502);
    expect((error as CpaHttpError).errorCode).toBe('fetch failed');
  });

  it('usage.inFlight returns the counts', async () => {
    const body = { in_flight: 2, oldest_started_at: '2026-11-18T01:02:03.456Z', by_provider: { codex: 2 } };
    const { client } = mockClient(() => Response.json(body));
    const result = await client.usage.inFlight();
    expect(result).toEqual(body);
    expectTypeOf(result.by_provider).toEqualTypeOf<Record<string, number>>();
  });

  it('reads server info from headers, including on 404', async () => {
    const headers = { 'X-CPA-VERSION': '8.1.39', 'X-CPA-COMMIT': '3fd0027', 'X-CPA-BUILD-DATE': 'unknown', 'X-CPA-SUPPORT-PLUGIN': '1' };
    const found = mockClient(() => Response.json(8, { headers }));
    await expect(found.client.server.info()).resolves.toEqual({ version: '8.1.39', commit: '3fd0027', buildDate: 'unknown', supportPlugin: true });
    const missing = mockClient(() => Response.json({ error: 'not_found' }, { status: 404, headers }));
    await expect(missing.client.server.info()).resolves.toMatchObject({ version: '8.1.39' });
    const disabled = mockClient(() => new Response('', { status: 404 }));
    await expect(disabled.client.server.info()).rejects.toThrow(/X-CPA-VERSION/);
    const unauthorized = mockClient(() => Response.json({ error: 'invalid management key' }, { status: 401, headers }));
    await expect(unauthorized.client.server.info()).rejects.toBeInstanceOf(CpaHttpError);
  });

  it('reads the server id from X-CPA-SERVER-ID and from /server/server-id', async () => {
    const id = '0b7c3c7e-2f6e-4f21-9d55-5f0c2d0c8a11';
    const headers = { 'X-CPA-VERSION': '8.1.39', 'X-CPA-COMMIT': '3fd0027', 'X-CPA-BUILD-DATE': 'unknown', 'X-CPA-SERVER-ID': id };
    const withId = mockClient(() => Response.json(8, { headers }));
    await expect(withId.client.server.info()).resolves.toMatchObject({ version: '8.1.39', serverId: id });
    // Older servers (< v8.1.0) send no X-CPA-SERVER-ID: the field is absent, not empty.
    const older = mockClient(() => Response.json(8, { headers: { 'X-CPA-VERSION': '8.0.77' } }));
    expect(await older.client.server.info()).not.toHaveProperty('serverId');
    const { client, calls } = mockClient(() => Response.json({ 'server-id': id }));
    await expect(client.server.serverId()).resolves.toBe(id);
    expect(`${calls[0]!.method} ${calls[0]!.url.pathname}`).toBe('GET /v8/management/server/server-id');
  });

  it('health hits the root without a key; latestVersion unwraps the tag', async () => {
    const { client, calls } = mockClient((req) =>
      req.url.pathname.endsWith('/healthz') ? Response.json({ status: 'ok' }) : Response.json({ 'latest-version': 'v8.1.39' }),
    { baseUrl: 'http://cpa.test/prefix' });
    await expect(client.server.health()).resolves.toEqual({ status: 'ok' });
    await expect(client.server.latestVersion()).resolves.toBe('v8.1.39');
    expect(calls[0]!.url.pathname).toBe('/prefix/healthz');
    expect(calls[0]!.headers.get('authorization')).toBeNull();
    expect(calls[1]!.url.pathname).toBe('/prefix/v8/management/server/latest-version');
  });
});
