# Changelog

All notable changes to `@cpajs/cpa`. The bundled CLIProxyAPI version is listed per release; platform packages
(`@cpajs/<target>`) always share the main package version. Upgrading from an alpha? See
[docs/migration.md](docs/migration.md).

## Unreleased

Bundled CLIProxyAPI: v8.1.39 (was v8.1.23). Control panel: v1.29.9 (was v1.29.6). Go toolchain unchanged (1.26.10).
Both the full and the lite build ship v8.1.39.

### Added

- `plugins.invokeRoute(id, subpath, { generation, sha256?, method, ... })`: calls a plugin-scoped management route
  (`/plugin-routes/:id/*subpath`), sending `X-CPA-Plugin-Generation` / `X-CPA-Plugin-SHA256` so the call only
  reaches that plugin instance. `PluginRouteErrorCode` lists CPA's own error codes.
- `config.getYaml({ raw: true })`: `GET /config.yaml?raw=true`, the config file's bytes without the v8 projection.
- Types for upstream additions: config keys `routing.cooldown.status-code`, `client.codex.extra-user-agents`,
  `upstream.claude.upstream-request-compression`, `upstream.claude.header-defaults.min-native-version`,
  `multimedia.codex-video`, `account-id` on every `api-keys` group and key (including `openai-compatibility`), and
  `http-to-websockets` on Codex keys; `fused`, `artifact_sha256`, `runtime_generation` and `management_routes` on
  `PluginListEntry`; `http_to_websockets` on `AuthFileEntry` and `PatchCredentialFieldsRequest` (with `auth_kind`);
  `account_id`, `upstream_endpoint`, `upstream_origin`, `upstream_transport` and `fail.credential_scope` /
  `fail.state_only` / `fail.retry_after_ns` on `UsageQueueRecord`.
- Upstream model catalogs add `claude-opus-5-6` and `claude-sonnet-5-6` (Claude), `copilot/claude-opus-5.6`,
  `copilot/claude-sonnet-5.6` and `copilot/gemini-helium`, and seven Devin models. No model was removed.

### Fixed

- `startServer({ args })` now rejects the one-shot flags `-check-config` (new in CPA v8.1.39), `-copilot-login` and
  `-google-ultra-login` with `invalid-options`, instead of starting a process that exits at once.

### Upstream behaviour to know about

- `usage.apiKeys()` (`GET /observability/usage/api-keys`) only counts API keys from the config; credentials stored as
  auth files, including API-key ones, are no longer included.
- `credentials.list()` no longer returns `account` for `account_type: 'api_key'` entries, so the key is not exposed.
- `credentials.refresh()` on an API-key credential loaded from an auth file now fails with a 500 `CpaHttpError`
  (`errorCode === 'auth does not support token refresh'`) instead of returning the unchanged credential.
- `usage.popQueue()` can return records with `fail.state_only: true`. They only update credential health (for example
  after a cancelled upstream stream) and should not be counted as requests; they are queued even when usage
  statistics are off.
- v8 Antigravity logins use Unified OAuth (new client and scopes). Existing credentials keep refreshing with the
  client recorded in their metadata. v8 Claude, Devin and Antigravity logins now report `auth_id`, `saved`, `adopted`,
  ... in `oauth.status()`, like Codex logins.
- `oauth.providers.codex.header-defaults.user-agent` now also overrides the built-in User-Agent while Codex cloaking
  is on.
- Gemini API keys (`api-keys.gemini`) still publish only the `gemini` catalog section, which does not include
  `gemini-4-carbon`. To expose it, list it under that key group's `models`, or point `models.catalog` at a custom
  catalog.

## 0.1.1

Bundled CLIProxyAPI: v8.1.23 (was v8.1.8). Control panel: v1.29.6 (was v1.29.2). Go toolchain unchanged (1.26.10).
Both the full and the lite build ship v8.1.23.

### Added

- `routing.releaseSessionAffinity(query)`: `DELETE /routing/session-affinity`, releasing session-affinity bindings for
  one `session_id` or one credential (`auth_index` / `name`) without interrupting in-flight requests.
- Types for upstream additions: `google-ultra` OAuth provider and model-definitions channel; Claude OAuth plan
  metadata (`organization_type`, `rate_limit_tier`) and `RenewalState` `'disabled'` on `AuthFileEntry`; `modes` on
  `ThinkingSupport`; new config keys (`upstream.claude.cloak`, `upstream.meta`, `oauth.providers.google-ultra`,
  `oauth.providers.devin.model-level-cooling`, `oauth.providers.antigravity` & `server.kv-store` options,
  `routing.session-affinity-rebind-on-models`, per-provider `api-keys` overrides for `codex`, `gemini`/`interactions`,
  and `vertex`).
- Upstream Codex model catalog now includes `gpt-6.3-astra` (since CPA v8.1.22).

### Upstream behaviour to know about

- **Breaking upstream model change (CPA v8.1.9)**: `copilot/auto` is no longer published; use
  `copilot/fusion-standard`, `copilot/fusion-high`, or `copilot/fusion-max` instead.

## 0.1.0

First stable release. `@cpajs/cpa`, `@cpajs/codex-auth` and, for the first time, `@cpajs/cpa-lite` and the
`@cpajs/lite-<target>` packages publish to the `latest` dist-tag.

Bundled CLIProxyAPI: v8.1.8 (was v8.0.77). Control panel: v1.29.2 (was v1.28.1). Go toolchain unchanged (1.26.10).
Both the full and the lite build ship v8.1.8.

### Added

- `server.serverId()`: `GET /server/server-id`, the stable UUID of the deployment (`server.server-id` in the
  config, or a process-local UUID when the config cannot be written). `server.info()` also returns it as
  `serverId`, from the `X-CPA-SERVER-ID` header CPA now sends on authenticated responses.
- Types for the upstream additions: the `copilot` OAuth provider (a device flow, like xai and meta) and
  `copilot` model-definitions channel; `server.server-id`,
  `oauth.providers.claude.oauth-include-create-api-key` and `request-scoped-errors` on Vertex API keys in the
  config; `server-id` in config write results; `selection_id`, `auth_id` and `base_url` on usage queue
  records.

- **Lite build.** `@cpajs/cpa-lite` (same API as `@cpajs/cpa`) and the `@cpajs/lite-<target>` platform packages
  ship a CLIProxyAPI build about 43% smaller, without the terminal UI, mDNS discovery, the Codex live
  WebRTC media relay and the Postgres / object storage / git token stores, and with only the o200k_base tokenizer
  vocabulary. Lite packages exist for linux x64/arm64 (glibc and musl), macOS x64/arm64 and Windows x64/arm64.
  See "Lite build" in the README and in [docs/compatibility.md](docs/compatibility.md#lite-build).
- `startServer({ variant })` and `resolveBinary({ variant })` pick the `full` or `lite` platform package;
  `DEFAULT_VARIANT`, `LITE_TARGETS`, `variantId`, `variantPackageName` and the `BinaryVariant` type are exported
  from `/server`, and `LITE_PACKAGES` / `resolveLitePackage` from `/binary`. `ResolvedBinary` gains `variant`.

### Upstream behaviour to know about

- CPA writes a `server.server-id` UUID into `config.yaml` and includes it in every config read, so
  `config.getYaml()` is no longer byte-identical to a file that had none.
- Config writes without `If-Match` now fail with 409 `config_changed` when the file changed between CPA's read and
  its write, instead of overwriting it. Config files are read and replaced under file locks, so the earlier
  transient `500 invalid_config "empty config"` read during a rewrite is gone.
- Windows builds advertise plugin support without CGO (CPA's Windows plugin loader never needed it), so the
  portable `@cpajs/win32-ia32` now reports `supportPlugin: true` in `server.info()`, and its package metadata says
  so.
- `routing.modelDefinitions('copilot' | 'devin')` returns IDs prefixed with `copilot/` / `devin/`, and channel
  names are matched case-insensitively.
- Lite: with `GITSTORE_GIT_URL` set, the lite build now fails in `failed to bootstrap git-backed config: …`
  (upstream moved the first failing call); the message after the prefix is unchanged.

## 0.1.0-rc.9

Bundled CLIProxyAPI: v8.0.77 (was v8.0.43). Control panel: v1.28.1 (was v1.26.7). Go toolchain unchanged (1.26.10).

### Breaking

- **Client: `credentials.refresh(selector)` now resolves `{ ok: true, auth: AuthFileEntry }`.** Since
  CLIProxyAPI v8.0.50 the v8 route returns the redacted credential list entry instead of the raw auth record,
  so the response no longer contains tokens: code that reads `auth.metadata.access_token` (or `attributes`,
  `last_error`, `model_states`, `last_refreshed_at`) now gets `undefined`. Use `credentials.download(name)` when
  you need the stored token file. The `CoreAuth`, `CoreAuthQuotaState`, `CoreAuthError` and `CoreModelState`
  types are removed; `RefreshCredentialsResponse` now uses `AuthFileEntry`.
- **Types: `CooldownReason` gains `'transient_rate_limit'`.** An exhaustive `switch` over it stops compiling until
  the new case is handled.

### Added

- `credentials.verify(selector & { model? })`: `POST /credentials/verify`, a minimal test inference pinned to one
  credential. Failures reject with `CpaHttpError`; its `data` is a `VerifyCredentialErrorBody`.
- `routing.refreshModelDefinitions()`: `POST /routing/model-definitions/refresh` (also served as
  `POST /models/refresh`), refetches the `models.*` catalogs and reports per-catalog results.
- `usage.inFlight()`: `GET /observability/requests/in-flight`, in-flight request counts per provider.
- `plugins.store({ refresh: true })` asks the server to re-check plugin releases instead of using its cache.
- Types for the new upstream fields:
  - `AuthFileEntry` renewal/recovery view: `requires_sign_in`, `renewal_state`, `recovery_stage`,
    `quota_blocked`, `adopted`, `inference_verified`, `renewal_verified`, `refresh_error`, `renewal_event`,
    `tos_appeal_url` and more.
  - `oauth.start()` re-login parameters (`target_auth_id`, `auth_index`, `verify`, `verify_model`) and the
    completed-login outcome on `oauth.status()`.
  - Usage queue records: token modality details, cache, image, media, tool and cost details, `fail.code`, and
    `home_selection`.
  - Plugin listing (`priority`, `oauth_providers`, `oauth_provider_entries`) and store (`locales`).
  - Config: `server.shutdown-timeout` / `kv-store` / `response-compression`; `upstream.codex` compression;
    `upstream.claude.server-side-fallback`; `requests.payload.replace`; `sensitive-words-replace` /
    `sensitive-patterns-replace`; `connection-pool` on API keys and groups; `client.claude`.

### Upstream behaviour to know about

- Every startup failure now exits with status 1, including a port that is already in use (it exited 0
  before). cpajs still reports `port-in-use` by probing the port, so `CpaStartError.code` is unchanged; only
  `exitCode` differs.
- CPA keeps a local bbolt store at `<auth-dir>/kv.db` by default (`server.kv-store`). Two processes that share an
  auth directory cannot both open it: the second one waits about 5 s at startup, logs
  `local kv store open failed ... timeout`, and runs without the store. Restarting with the same state
  directory is not affected.
- API-key entries that set `connection-pool` get a new `auth_index` after the upgrade (the pool settings now
  feed its ID). Entries without it, and credential files, keep theirs.
- Claude OAuth logins use a 43-character base64url `state` (was 32 hex characters). The client treats `state`
  as opaque.
- Server-side model fallback for Claude is opt-in (`upstream.claude.server-side-fallback`).

## 0.1.0-rc.8

No API changes. The repository is now a pnpm monorepo; the published package contents are the same. Released
in lockstep with `@cpajs/codex-auth`: every `@cpajs/*` package now shares one version.

## 0.1.0-rc.7

### Breaking

Scope narrowed to running CPA and a faithful typed client for its v8 management API. Downstream policy and
high-level wrappers moved back to callers; see [docs/scope.md](docs/scope.md) and the migration notes.

- **Server: automatic restart is removed.** The whole `restart` option (`onUnexpectedExit`, `onStartFailure`,
  `backoffMs`, `stableAfterMs`, `maxAttempts`, `allowNewPort`), its backoff loop, first-start retries,
  `allowNewPort` switching and `originChanged` are gone. `restart()` is manual again and rejects once the handle has stopped,
  including after an unexpected exit. Use `server.exited` plus another `startServer()`, or call `restart()`
  yourself.
- **Server: only the `exit` event remains.** `restart`, `restarted` and `restart-failed` were removed, together
  with the `on` start option. `server.on('exit')` still reports `reason: 'stop' | 'restart' | 'unexpected'`;
  `willRestart` is true only while a manual restart replaces the process.
- **Server: `hooks.afterStart`, its cleanup function, `AfterStartContext`, `requireClient()` and the
  `startServer` overloads/generics that narrowed `client` are removed.** `CpaStartError` no longer has the
  `hook-failed` code.
- **Server: `singleton` and the `globalThis[Symbol.for('cpajs.servers')]` registry are removed.** Start one
  server per state directory yourself if needed.
- **Server: log filtering is removed.** `logs`, `LogOptions`, `logs.minLevel` and `logs.unleveled` are gone;
  `onLog` receives every redacted line and keeps `level` / `requestId` / `message` parsing. Filter on
  `log.level` in your callback.
- **Client: `config.update`, `config.reconcile`, `ConfigMutationOptions`, `ConfigUpdateResult`,
  `ConfigReconcileResult` and the per-client serialisation locks are removed.** Use `config.getPath` with
  `config.set` / `config.patchPath` and an `ifMatch` ETag, retrying on 412 yourself.
- **Client: automatic `invalid_config` retries and `retryInvalidConfig` are removed.** Read errors are reported
  as `CpaHttpError`; retry your own transient reads.
- **Client: `baseUrl` must be `string | URL`; the function form and `BaseUrl` type are removed.**
- **Client: `credentials.reconcile`, `x-cpajs` markers, `adopt` / `remove`, `CpaReconcileError` and the related
  reconcile types are removed.** Upload, compare and delete files with the primitive credential methods.
- **Client: `credentials.listAll`, `CredentialSummary` / `FileCredentialSummary` / `ConfigCredentialSummary` and
  the config-key view (`apiKey`, inferred `disabled`, group inheritance) are removed.** `credentials.list`
  returns upstream's file entries; read config keys through `client.config`.
- **Client: `credentials.modelsFor`, the model-definitions cache and `clearModelDefinitionsCache`, and the
  provider/channel tables are removed.** Use `credentials.models(name)` for a file and CPA's routing/model
  definitions directly.
- **Client: `credentials.setStatus` / `credentials.delete` no longer target config keys by `auth_index`, and
  `CpaCredentialNotFoundError` is removed.** Both pass through the upstream file routes; update config
  `api-keys` through `client.config`.
- **Client: `requests.apiCallJson`, `CpaUpstreamError` and `CpaCredentialTokenError` are removed.** `apiCall`
  still returns the upstream `status_code`, `header` and `body` unchanged.

## 0.1.0-rc.6

### Breaking

- **`CredentialSummary` is discriminated by `source`.** `FileCredentialSummary` carries the file `name` and
  `raw: AuthFileEntry`, while `ConfigCredentialSummary` carries the provider-specific key as `raw` and the
  enclosing group (without `keys`) as `group`. `raw` is no longer `unknown`, so callers can stop casting.
- **`credentials.reconcile` refuses to overwrite an existing same-name file that has no `x-cpajs` marker.**
  It throws `CpaReconcileError` with code `unmarked` (files owned by another caller now use the same class with
  code `owned-by-other`), so a legacy `chat-openai-*.json` that CPA has already refreshed is not replaced with a
  seed token. Pass the new `adopt(name, body)` callback to claim such files in place: return a revision to keep
  the stored content (tokens included) and write only the marker, or `undefined` to leave the file unmanaged.
  The adopted revision then follows the normal comparison — equal leaves the file alone, different uploads the
  desired content. `adopt` is also called for unmarked files in the prune range, so a recognized legacy file can
  be claimed and deleted. Migration from a helper that stamped legacy fields itself:
  ```ts
  const revisions = new Map(files.map((file) => [file.name, file.revision]));
  await client.credentials.reconcile({
    owner: 'chat',
    files,
    // Returning the desired revision keeps the token CPA already rotated;
    // returning a different revision uploads the desired content instead.
    adopt: (name, body) => (name.startsWith('chat-openai-') && body.chat_seed !== undefined ? revisions.get(name) : undefined),
  });
  ```
- **`requests.apiCallJson` throws `CpaResponseError` (with the upstream `status` and raw `body`) when a 2xx body
  is not JSON**, instead of returning the text as `data`. A JSON endpoint answering with text is a failure, and a
  string result was easy to mistake for an empty response. Use `apiCall` for text upstreams.
- **Known tuple config paths are type-checked.** `config.set`, `config.patchPath` and `config.update` type
  tuple paths by the value at that path, the same as their slash-separated form. `['routing', 'strategy']`
  takes a routing strategy and rejects other JSON values, where it used to accept any `JsonInput`. Type a path
  as `readonly string[]` to keep the untyped behaviour.

### Added

- `restart.onStartFailure` retries a first start that fails before becoming ready (`exited`, `timeout`,
  `port-in-use`), as well as a failing `afterStart` or config function, using `restart.backoffMs` and
  `restart.maxAttempts`. Retries are reported as `restart-failed` events registered through `on`; invalid
  options, an aborted signal and a missing binary still reject immediately.
- `restart.allowNewPort` moves a restart to a new free port when the original dynamic port was taken, updating
  `origin`, `baseUrl`, `port`, the managed config's `server.port` and already-created `server.client()`
  instances. `restarted` then reports `originChanged: true`; a fixed port is never changed.
- `credentials.setStatus({ auth_index, disabled })` and `credentials.delete({ auth_index })` also target config
  keys. Upstream's status route needs a runtime auth ID that config keys do not expose, and its delete route only
  handles files, so cpajs edits the key through `config.update` (ETag / 412 retry, `auth_index` stripped):
  disable adds `*` to the key's `excluded-models`, enable removes it, and delete removes the key from its group
  while keeping an empty native-provider group. The last key of an `openai-compatibility` group removes the
  group. OpenAI-compatible entries have no per-key switch, and disabling a keyless group clears its
  `auth_index`, so `setStatus` throws for them; `delete({ auth_index })` still works.
- `scripts/wait-for-packages.ts` polls the abbreviated npm packument that npm, pnpm and bun use, until every
  `@cpajs/<target>@<version>` appears in its `versions`, requiring two consecutive successful polls per
  package. Requests bypass the registry CDN cache, a timeout (10 minutes by default, `--timeout` in seconds)
  fails the run, and `--version` plus `--interval` allow local dry runs and shorter polls.
- `logs.unleveled: 'all' | 'stderr' | 'none'` chooses which lines without a parseable level still reach `onLog`
  when `minLevel` is set. Default `'all'` (unchanged); `'stderr'` keeps Go panics but drops CPA's stdout banner.
- README: the Nitro example derives the platform package from `resolveBinary().packageName` instead of a
  hard-coded target.
- `credentials.modelsFor` also accepts a `listAll()` entry, skipping the `GET /credentials` and `GET /config`
  lookups for config keys. Its `details: true` model definitions are cached for the lifetime of the
  `CredentialsResource`; concurrent calls share one request, `refreshDefinitions: true` fetches them again,
  and `clearModelDefinitionsCache()` drops the cache.
- `credentials.listAll` marks a config key `disabled` when its own or its group's effective `excluded-models`
  contains `*`, matching what upstream `PATCH /credentials/status` writes (key-level `excluded-models`; see
  `internal/api/handlers/management/config_apikey_disable.go`).
- `credentials.reconcile` returns `adopted: string[]` alongside `uploaded`, `deleted` and `unchanged`. `adopted`
  lists files claimed through `adopt`, which may also appear in one of the other lists.
- `files[].content` in `credentials.reconcile` accepts `CredentialContent` — a parsed object, JSON text, a
  `Blob`, or raw bytes — like `credentials.upload`.
- `config.set`, `config.patchPath` and `config.update` resolve known tuple paths (`['api-keys', 'gemini']`)
  and union paths (`` `api-keys/${'gemini' | 'claude'}` `` or `['api-keys', provider]`) to the value type;
  a union path takes the union of its branches' value types. Inline array literals infer as tuples, so
  `['api-keys', 'gemini']` needs no `as const`. Broad `string` and `string[]` paths still accept any
  JSON-serialisable value. Runtime behaviour is unchanged.
- `CpaApiKeyProvider`, the set of keys under `api-keys`, for building `['api-keys', provider]` paths from a
  variable.
- `exit` events now include `reason: 'stop' | 'restart' | 'unexpected'`: `stop` when `stop()` stopped the
  process, `restart` when a manual or automatic restart replaced it, and `unexpected` when the process exited
  by itself. `willRestart` is unchanged.
- `hooks.afterStart` may return a cleanup function (or a promise of one). cpajs calls it once when the process
  that the hook observed exits: before the replacement starts on a restart, or after the final stop. A cleanup
  that throws is reported as a `CpaWarning` and does not change the restart or stop outcome.
- `startServer({ on })` registers lifecycle listeners as soon as the handle is created, so they also see an
  immediate exit. With `singleton: true` only the first call's listeners are registered, like `hooks`.
- `AfterStartContext.requireClient()` returns the management client or throws a clear error explaining why it
  is unavailable. `startServer` types `ctx.client` as `CpaClient` only when the key is provably known: no
  `management: false` or `configPath`, and `config` omitted, a function, or an object whose type rules out
  `management['secret-key']`. A wide `CpaConfig` variable keeps `CpaClient | undefined`; `requireClient()` is
  the runtime fallback.

### Changed

- The release workflow publishes the platform packages, waits for all of them to resolve, and only then
  publishes `@cpajs/cpa`. A platform package can still return a cached 404 minutes after its publish;
  publishing the main package during that window lets package managers silently skip the optional
  dependency and write an incomplete lockfile.

### Fixed

- Config models no longer lose their static display name when `display-name` is unset. Only an explicit
  `display-name` overrides the channel's `model-definitions` value; a regression made `details: true` show the
  upstream model ID instead (for example `gpt-5` instead of `GPT-5`).
- `credentials.reconcile` no longer expands JSON string or byte content into `{"0":"{","1":"\n",…}`, which
  produced a file CPA could not read and made the account disappear from its model list. Non-object content is
  parsed and rejected with a `TypeError` before any request is sent.

## 0.1.0-rc.5

### Added

- `singleton: true` reuses one server per process for the same resolved `stateDir` (or absolute `configPath`),
  so module reloads and concurrent callers cannot start CPA twice. Concurrent starts share one promise, a handle
  that has not stopped is returned as-is (including during auto-restart backoff/restart), and a stopped or
  failed start is removed so the next call starts a new process. Requires an explicit `stateDir` or
  `configPath`; the first call's options win. The registry is stored on `globalThis` under
  `Symbol.for('cpajs.servers')`, so duplicate module instances share it.
- `credentials.listAll(options?)` returns credential files and config `api-keys` entries together, each with
  its `auth_index`, `provider`, `source: 'file' | 'config'`, file `name` or config group `label`, `disabled`
  and the raw entry. Config keys come from `GET /config` because `/credentials` only exposes a runtime view of
  them; config-key cooldown state is not included.
- `credentials.modelsFor(selector, { details? })` lists the models one file or config key can serve. Config
  keys follow upstream resolution: a key's `models` replaces the channel defaults, `alias` becomes the
  client-facing ID, a key's `excluded-models` overrides its group's and supports `*` wildcards, and
  `display-name` / `max-context-length` / `thinking` override the defaults. With `details: true` the channel's
  `GET /routing/model-definitions/:channel` is merged into each model, requesting each channel once per call.
- Auto-restart: `restart: { onUnexpectedExit, backoffMs, stableAfterMs, maxAttempts }` starts CPA again after
  an unexpected exit through the same path as `restart()`, so `origin`, `port`, the handle, the config file and
  existing `server.client()` instances stay valid. Backoff defaults to `[500, 1000, 5000, 30_000]` and the last
  value repeats. A restarted process must stay up for `stableAfterMs` (default 60 s) to be healthy; a process
  that becomes ready and then dies keeps the backoff growing instead of restarting every 500 ms. After
  `maxAttempts` consecutive restarts without a stable run the handle stops and `exited` settles (default
  `Infinity`). `stop()` cancels a pending wait, `restart()` during one tries immediately, and a manual
  `restart()` resets the count.
- Lifecycle events on the server handle: `on('exit' | 'restart' | 'restarted' | 'restart-failed', listener)`,
  each returning an unsubscribe function. `exit` reports `code`, `signal`, `recentLogs` and `willRestart`;
  restart events carry `reason` and `attempt`, and `restarted` also has `originChanged` (currently always
  `false`). Listener errors are reported through `process.emitWarning`.
- `config` accepts a function as well as an object. It is called before the first start and before every restart
  with `{ existing, reason: 'start' | 'restart' }`, where `existing` is the parsed current
  `<stateDir>/config.yaml` (or `undefined`), and its result replaces the file while cpajs still fills in the
  listener, management secret and panel fields. It cannot be combined with `overwriteConfig` and never emits the
  `configReused` warning; the object form keeps its previous behaviour. The management key is resolved before the
  function runs, so a `management['secret-key']` it returns does not choose the key behind `server.client()`.
- `hooks.afterStart({ server, client, reason })` runs after each process is ready, on the first start and on
  every restart (manual or automatic). `client` is `server.client()` when cpajs knows the plaintext management
  key, else `undefined`. A throw fails `startServer` with `CpaStartError` code `hook-failed` after stopping the
  process, or counts as a failed restart (`restart-failed`, then backoff or rejection).
- `@cpajs/cpa/binary`: a static entry that lets bundlers trace the platform packages. Every target gets a literal
  `require.resolve('@cpajs/<target>/package.json')` in a try/catch, generated from `TARGETS` by
  `scripts/generate-binary-table.ts` and checked for drift by a unit test. The table is CommonJS so nft follows
  it under its default settings. `resolveBinary` and `resolveLauncher` reuse the same table, without changing
  how a target is chosen at runtime.
- README: a "Bundling and deploying" section with Nitro (`traceDeps`), Vite SSR (`ssr.external`) and Next.js
  (`serverExternalPackages`) examples, plus how to drop the extra gnu/musl package that Bun installs.
- `config.update(path, fn, options?)` reads one node, removes the read-only `auth_index` fields that GET
  injects, passes the value to `fn`, and writes the result back with `If-Match`. A 412 re-reads and calls `fn`
  again (5 attempts by default, `maxAttempts` to change it); returning `undefined` skips the write. Calls for
  the same path on one client instance run one at a time. A missing node passes `undefined` and is created.
- `config.reconcile(partial, options?)` deep-compares each top-level section against the stored config,
  ignoring `auth_index`, and replaces only the sections that differ. Each changed section is written
  wholesale with PUT `/config/<key>` (so nested keys absent from the target are removed) and ETags are
  chained across writes; a 412 re-reads and recomputes. Sections not listed are untouched, and a target
  value of `undefined` is skipped.
- GET requests retry CPA's transient `500 invalid_config` (a read landing while `config.yaml` is rewritten
  non-atomically) up to three times after 100/200/400 ms. Writes never retry. Disable with
  `retryInvalidConfig: false` on `createClient`.
- `credentials.reconcile({ owner, files, prune? })` aligns a managed set of credential files by owner and
  revision. Uploads carry a reserved `x-cpajs: { owner, revision }` field; only the revision is compared, so a
  CPA token refresh that rewrites a file does not upload it again. By default files owned by `owner` but no
  longer listed are deleted, while files owned by anyone else are never touched.
- Structured log lines: `LogLine` now carries `level`, `requestId` and `message` when CPA's logrus format could
  be parsed, while `line` and `stream` stay unchanged. Pass `logs: { minLevel: 'warn' }` to drop lower-severity
  lines from `onLog` instead of re-parsing text; `recentLogs` still keeps every line, and lines without a parsed
  level always pass. No new runtime dependencies.
- `requests.apiCallJson(request, options)` wraps `apiCall` for JSON upstreams: a JSON string body is parsed,
  a non-2xx upstream status throws `CpaUpstreamError` (upstream `status`, `headers`, parsed `body`), and a CPA
  400 caused by an unresolvable `$TOKEN$` throws `CpaCredentialTokenError` with CPA's `errorCode`
  (`auth token not found`, `auth credential not found for auth_index`, or `auth token refresh failed`).
  `apiCall` is unchanged and still returns the raw result.

### Changed

- A generated management key is hashed at bcrypt cost 4 (upstream's `bcrypt.MinCost`) instead of 10. CPA
  checks the key against the hash on every management request at the stored cost, so cost 10 spent about
  65 ms of CPU per request, which adds up for hosts that poll the management API. The key is 256 random
  bits, so the cheaper hash does not make it easier to guess. An explicit `management.key` keeps cost 10.

## 0.1.0-rc.4

### Added

- The web control panel ships with the package: `management.html` from Cli-Proxy-API-Management-Center v1.26.7,
  checked against its sha256 at build time (`CPA_PANEL`). In a config cpajs manages, CPA serves this copy and
  never downloads a panel (`MANAGEMENT_STATIC_PATH` points at a copy in `<stateDir>/static/`, and
  `disable-auto-update-panel` defaults to `true`). This works offline and avoids upstream's unverified fallback
  mirror. Setting `disable-auto-update-panel: false`, `panel-github-repository` or `MANAGEMENT_STATIC_PATH`
  restores upstream's behaviour. The main package grows by about 1 MB (gzip).

### Changed

- With a generated management key, the managed config defaults `management.disable-control-panel` to `true`.
  Nobody knows the key, so the web panel could never log in, and CPA no longer downloads it from GitHub on
  start. Set `config.management['disable-control-panel']: false` to keep it. An explicit key is unaffected.
- `config.set(path, value)` and `config.patchPath(path, value)` type `value` by `path`: a known path such as
  `'api-keys'` takes `CpaConfigValue<'api-keys'>`, so `CpaConfig` sections pass (they used to fail because
  interfaces have no index signature). Array paths and unknown string paths take any JSON-serialisable value.
  New types: `CpaConfigPath`, `CpaConfigValue`, `ConfigPathValue`, `JsonInput`.

## 0.1.0-rc.3

### Breaking

- **Without `management`, the management API is now enabled with a generated key** (it used to stay disabled).
  The key is random per start; only its bcrypt hash is written, remote management stays off, and the plaintext
  never leaves memory. Pass `management: false` to keep the old behaviour.
- **cpajs warnings no longer go to `onLog`.** They are coded `CpaWarning`s emitted through
  `process.emitWarning` (stderr by default), or to `onWarning` when given. `onLog` carries only CPA's output.

### Added

- Warning governance: every cpajs warning has a code (`noManagementKey`, `managementViaEnvironment`,
  `remoteManagementExposed`, `configReused`, `managementKeyUpdated`), is emitted at most once
  per start, and can be silenced individually with `suppressWarnings: { <code>: true }`. A generated management
  key emits `noManagementKey` by default.
- `server.client(options?)`: a management client bound to the server's origin and key, without exposing the
  key. Available when cpajs knows the key (generated, or `management.key`). It removes the need to invent, store
  and deploy a key when only the host process talks to the management API.

## 0.1.0-rc.2

### Added

- `cpa-launcher`: CPA no longer outlives the host process, even when the host is killed with SIGKILL, crashes, or
  is restarted by `tsx watch` / `nodemon`. On Linux the launcher sets `PR_SET_PDEATHSIG` and execs CPA (no extra
  process). On macOS / BSD it supervises CPA and stops it when the host's pipe closes; `server.pid` is then the
  launcher's pid. Windows needs no launcher. It is shipped in every non-Windows platform package and can be
  turned off with `launcher: false`.

## 0.1.0-rc.1

Bundled CLIProxyAPI: v8.0.43.

### Breaking

- **`server.managementKey` is removed.** Keep the key in your own code and pass it to `createClient`.
- **The deprecated `managementKey` option no longer uses `MANAGEMENT_PASSWORD`.** It maps to the default
  `management: { key }` mode (bcrypt hash in the managed config, remote management off). Combined with
  `configPath` it now throws `invalid-options`; use `management: { key, viaEnvironment: true }` or put
  `secret-key` in the file.
- **`MANAGEMENT_PASSWORD` reaches CPA only through `management: { key, viaEnvironment: true }`.** An inherited
  variable is always removed, and setting it in `env` is rejected.
- **The managed `config.yaml` is written once.** With `config`, cpajs writes `<stateDir>/config.yaml` only when it
  does not exist and reuses it afterwards, so management API changes survive restarts. `config`, `host` and `port`
  are not applied to a reused file; pass `overwriteConfig: true` to replace it.
- **The managed config is YAML** instead of JSON.
- **`configPath` requires a fixed port.** A missing, zero, negative or non-numeric port is rejected. CPA itself does
  not default to 8317 (it binds a random port), and cpajs used to assume 8317 by mistake.
- **`viaEnvironment` rejects keys with surrounding whitespace** instead of trimming them.

### Added

- `management: { key, allowRemote?, viaEnvironment? }`. The default writes a bcrypt hash into
  `management.secret-key` and keeps remote management off. A reused config is updated only when the key or
  `allow-remote` changes.
- `server.restart()`: same handle, origin and port; also clears CPA's in-memory management API ban.
- `stopAllServers()` for host signal handlers. cpajs does not install signal handlers itself.
- `overwriteConfig` option.
- Warnings through `onLog`: `viaEnvironment` (always) and `allowRemote` on a non-loopback host.

### Fixed

- A stray `MANAGEMENT_PASSWORD` in the parent environment could enable the management API when no key was
  given.
- `configPath` listener resolution now follows upstream: v8 `server.*` keys win over legacy ones whenever they
  are present, and YAML merge keys are resolved.
- Port conflicts are detected by re-probing the port after an early exit, not by matching CPA's log text.
- `oauth.waitForCompletion` no longer leaks one abort listener per poll, and always rejects with `CpaAbortError`
  when cancelled.
- Raw `Response` requests release the caller's abort listener on HTTP and network errors.
- A rejected `args` / `env` option no longer leaves a temporary state directory behind.
- CPA log lines are capped at 64 KiB with a truncation marker.

### Infrastructure

- Windows lifecycle tests and a Windows e2e job in CI.
- The release workflow requires the full CI suite on the tagged commit before publishing.
- Biome lint, coverage reporting (now including the client transport), and more real-CPA e2e tests.

## 0.0.1-alpha-3

Bundled CLIProxyAPI: v8.0.43.

- Typed options for CPA's server-mode CLI flags: `localModel`, `home: { jwt, disableClusterDiscovery }`. `args`
  is limited to plugin-registered flags; one-shot commands are rejected.
- First release published with npm provenance.

## 0.0.1-alpha-2

- First release published through npm trusted publishing (OIDC). No functional changes.

## 0.0.1-alpha-1

- First release: `@cpajs/cpa/server` (start/stop the bundled CLIProxyAPI), `@cpajs/cpa/client` (typed v8 management
  API client), and 23 platform packages.
