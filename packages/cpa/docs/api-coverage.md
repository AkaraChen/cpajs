# v8 management API coverage

Supported CLIProxyAPI version: **v8.1.39** (commit `3fd0027`). Every route registered in
[`internal/api/server_management_v8.go`](https://github.com/router-for-me/CLIProxyAPI/blob/3fd0027da3ff6dd85e2f8d9e5d07a7c0e0908789/internal/api/server_management_v8.go)
is listed below. Handler references are relative to `internal/api/handlers/management/` at that commit.

Official reference: <https://help.router-for.me/management/apiv8>. The client follows the
pinned source wherever source and docs differ. Each difference is listed in
[Documentation differences](#documentation-differences).

Tests: **U** = unit test with a mocked fetch (`tests/unit/resources.test.ts`, `tests/unit/transport.test.ts`).
**E** = contract test against the real binary (`tests/e2e/contract.test.ts`) on linux-x64-musl and the
plugin-enabled linux-x64-gnu build; plugin store tests use a local registry through `plugins.store-sources`.

## Common behaviour

| Topic | Behaviour (verified against v8.1.39) | Client |
| --- | --- | --- |
| Auth | `Authorization: Bearer <key>`. CPA also accepts a bare `Authorization: <key>` or `X-Management-Key`. Wrong key → 401 `{"error":"invalid management key"}`. Five failures from one IP ban it for 30 minutes, localhost included (handler.go:351-388). Since v8.0.70 a verified key's hash is cached for one hour (auth_cache.go), so repeated requests skip bcrypt; changing `secret-key` clears the cache. | Always sends Bearer; `CpaHttpError.errorCode`. **U E** |
| Remote access | Non-loopback clients need `management.allow-remote`. Setting `MANAGEMENT_PASSWORD` also allows them; cpajs only sets it for `management.viaEnvironment`. | The default `startServer({ management: { key } })` writes a bcrypt hash and leaves `allow-remote` false; `management.viaEnvironment` uses `MANAGEMENT_PASSWORD`, which also allows them. |
| Disabled management | 404 with an empty body and no `X-CPA-*` headers. | `CpaHttpError` with `status: 404`, `data: undefined`. **U** |
| Version headers | `X-CPA-VERSION`, `X-CPA-COMMIT`, `X-CPA-BUILD-DATE`, `X-CPA-SUPPORT-PLUGIN` on every authenticated response, 401/403 included. | `client.server.info()`. **U E** |
| Error bodies | `{"error": string, "message"?: string, ...}`. The oauth status, session and callback routes use `{"status":"error","error": string}`. | `CpaHttpError.status/body/data/errorCode/errorMessage`. **U E** |
| 207 | Multi-file upload or delete with partial failures. | Resolved, not thrown (`status: 'partial'`). **U E** |
| Wrong method or unknown path | 404 with an empty body; gin does not return 405. | `CpaHttpError`. |
| CORS | `OPTIONS` → 204 before auth. | Not used. |

## Routes

### Config: `ConfigV8` (config_v8.go:31)

All config routes are served by one handler. Every read returns a strong `ETag`, which is the SHA-256 of
the file on disk. Every write accepts an optional `If-Match` and returns 412 `precondition_failed` on a
mismatch. A write without `If-Match` returns 409 `config_changed` if the file changed between CPA's read and its
write (CPA >= v8.1.0); both 409 and 412 carry the current ETag. A successful write returns
`{"status":"ok","config-version":8,"server-id":"<uuid>"}` (`server-id` since v8.1.0). Writes migrate a legacy
file to v8 and hot-reload it.

| Method | Path | Request | Response | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/config` | – | v8 document as JSON. TURN `username`/`credential` are removed and `auth_index` is injected into API keys. | `config.get()` → `{data, etag}` | U E | ✅ |
| PUT | `/config` | JSON object, full replace | write result | `config.replace(doc, {ifMatch})` | U | ✅ |
| PATCH | `/config` | JSON object, deep merge. Arrays replace; `null` is stored, not deleted. | write result | `config.patch(doc, {ifMatch})` | U E | ✅ |
| GET | `/config.yaml` | – | `application/yaml`, comments kept, nothing redacted; `server.server-id` is injected when the file has none | `config.getYaml()` | U E | ✅ |
| GET | `/config.yaml?raw=true` (since v8.1.39; `raw=1` too) | – | The file's bytes unchanged: no v8 projection, no `server-id` injection (the ID is only in the `X-CPA-SERVER-ID` header), `Cache-Control: no-store`, same ETag | `config.getYaml({ raw: true })` | U E | ✅ |
| PUT | `/config.yaml` | YAML or JSON | write result | `config.replaceYaml(text)` | U E | ✅ |
| GET | `/config/*path` | – | the node, any JSON value. Missing → 404 `not_found`. | `config.getPath(path)` | U E | ✅ |
| PUT | `/config/*path` | any JSON value. Missing parents are created. | write result | `config.set(path, value)` | U E | ✅ |
| PATCH | `/config/*path` | any JSON value; objects merge | write result | `config.patchPath(path, value)` | U E | ✅ |
| DELETE | `/config/*path` | – | write result. Empty ancestors are pruned; missing → 404. | `config.delete(path)` | U E | ✅ |

Since v8.1.0 CPA reads `config.yaml` under a shared file lock and replaces it with a compare-and-swap write under
an exclusive lock (`internal/config/config_file.go`), so the earlier transient `500 invalid_config "empty config"`
read during a rewrite no longer happens. Read a node with `config.getPath`, change it, and write it back with
`config.set` / `config.patchPath` plus the ETag as `ifMatch`. Note that `GET /config` strips TURN
`username`/`credential`, so read and write a node rather than the whole document when those matter.

Path rules: segments are dash-case YAML keys. List indices cannot be addressed, so lists are replaced whole.
`%2F` is split, which means a key that contains `/` cannot be addressed. `encodePath` rejects such segments
and empty segments. `DELETE /config` gives a 307 to `/config/`, which returns 400; the client refuses an
empty path. Validation errors: 400 `invalid_config` for unknown sections or legacy keys, 422 for type
errors, 400 `read_only_field` for revision fields. Writing a plaintext management secret makes the watcher
rewrite the file with its bcrypt hash a few seconds later, which changes the ETag (contract-tested).

### Server

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/healthz` (root, no auth) | server_routes.go:55 | `server.health()` | U E | ✅ |
| GET | `/server/latest-version` | config_basic.go:55 (calls GitHub) | `server.latestVersion()` → tag string | U | ✅ |
| GET | `/server/server-id` | server_id.go:33 (stable deployment UUID, `server.server-id` or a process-local one) | `server.serverId()` → UUID string | U E | ✅ |
| – | version headers | handler.go:353; `X-CPA-SERVER-ID` only on authenticated responses (handler.go:381) | `server.info()` (`serverId` since v8.1.0) | U E | ✅ |

### Requests

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| POST | `/requests/api-call` | api_tools.go:101 | `requests.apiCall({method, url, header, data, proxy_url, auth_index})` → `{status_code, header, body}`; returns 200 whenever the upstream call completed | U E | ✅ |

### Routing

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| POST | `/routing/cooldown/reset` | quota.go:28 | `routing.resetCooldown(authIndex)` | U E | ✅ |
| DELETE | `/routing/session-affinity` | `../managementv8/session_affinity.go:58` (`session_id` or `auth_index`/`name`; mutually exclusive) | `routing.releaseSessionAffinity(query)` | U E | ✅ |
| GET | `/routing/model-definitions/:channel` | model_definitions.go:65 (channel matched case-insensitively; `copilot` and `devin` IDs are prefixed `copilot/` / `devin/` since v8.1.0; `google-ultra` added in v8.1.x) | `routing.modelDefinitions(channel)` | U E | ✅ |
| POST | `/routing/model-definitions/refresh` | model_definitions.go:14 (no body; refetches `models.*` catalogs; 400 bad source, 502 fetch failed with the same fields) | `routing.refreshModelDefinitions()` | U | ✅ |
| POST | `/models/refresh` | model_definitions.go:14 (same handler as above) | covered by `routing.refreshModelDefinitions()` | – | ✅ (equivalent) |

### Observability

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/observability/logs` | logs.go:41 (needs `logging-to-file`) | `logs.get({limit, after, cursor})` | U E | ✅ |
| DELETE | `/observability/logs` | logs.go:136 | `logs.clear()` | U E | ✅ |
| GET | `/observability/logs/errors` | logs.go:198 | `logs.listErrorLogs()` | U E | ✅ |
| GET | `/observability/logs/errors/:name` | logs.go:431 (attachment) | `logs.downloadErrorLog(name)` → `{filename, blob}` | U E | ✅ |
| GET | `/observability/logs/requests/:id` | logs.go:262 (attachment; matches the last 8 chars of the ID) | `logs.downloadRequestLog(id)` | U E | ✅ |
| GET | `/observability/usage/api-keys` | api_key_usage.go:76 (raw keys in map keys; config API keys only, auth-file credentials are not counted since v8.1.39) | `usage.apiKeys()` | U E | ✅ |
| GET | `/observability/usage/queue` | usage.go:24 (**destructive pop**) | `usage.popQueue(count)` | U E | ✅ |
| GET | `/observability/requests/in-flight` | in_flight.go:22 (counts only; always 0 in Home mode) | `usage.inFlight()` | U E | ✅ |

### Credentials

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/credentials` | auth_files.go:109 (`name`, `auth_index`, `page`, `page_size`) | `credentials.list(query)`, `credentials.get(name)` | U E | ✅ |
| POST | `/credentials` (raw) | auth_files_crud.go:120, via oauth_siwc_mutations.go:29 | `credentials.upload({name, content})` | U E | ✅ |
| POST | `/credentials` (multipart) | auth_files_crud.go:245 | `credentials.uploadMany(files)` | U E | ✅ |
| DELETE | `/credentials` | auth_files_crud.go:146 via oauth_siwc_mutations.go:36 | `credentials.delete(name or names)`, `credentials.deleteAll()` | U E | ✅ |
| GET | `/credentials/models` | auth_files.go:339 | `credentials.models(name)` | U E | ✅ |
| GET | `/credentials/download` | auth_files_crud.go:32 (attachment) | `credentials.download(name)` → `Blob` | U E | ✅ |
| PATCH | `/credentials/status` | auth_files_fields.go:29 | `credentials.setStatus({name, disabled, auth_index?})` | U E | ✅ |
| PATCH | `/credentials/fields` | auth_files_fields.go:262 | `credentials.patchFields({name, ...fields})` | U E | ✅ |
| POST | `/credentials/refresh` | auth_files_refresh.go:15 (single refresh returns the redacted list entry since v8.0.50; since v8.1.39 an API-key credential fails with 500 `auth does not support token refresh`) | `credentials.refresh(selector)`, `credentials.refreshAll()` | U E | ✅ |
| POST | `/credentials/verify` | auth_files_v8.go:546 (test inference pinned to one credential; 409 / 502 carry `{status:'error', verified:false, ...}`) | `credentials.verify(selector & {model})` | U E | ✅ |
| GET | `/credentials/siwc/status` | oauth_siwc.go:189 | `credentials.siwcStatus(selector)` | U | ✅ |

E2E covers the success response shape with an API-key credential (its executor has no token to rotate) and
the missing-file 404. Rotation against a real provider needs provider tokens and stays unit-only.

### OAuth

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| GET, POST | `/oauth/auth-url` | auth_files_v8.go:135 (`target_auth_id` / `auth_index` re-login into an existing credential; `copilot` is a device flow since v8.1.0) | `oauth.start(request)` (always POST, so `proxy_url` is allowed) | U E | ✅ |
| GET | `/oauth/status` | auth_files_provider_oauth.go:1517 (a finished targeted, Codex, Claude, Devin or Antigravity login adds `auth_id`, `saved`, `adopted`, `recovery_stage`, ...) | `oauth.status(state)`, `oauth.waitForCompletion(state)` | U E | ✅ |
| DELETE | `/oauth/session` | auth_files_provider_oauth.go:1503 | `oauth.cancel(state)` | U E | ✅ |
| GET, POST | `/oauth/callback` (no auth) | oauth_siwc.go:380/389 | `oauth.callback(body)` (POST) | U E | ✅ |
| POST | `/oauth/import` | auth_files_v8.go:533 → vertex_import.go:18 | `oauth.importVertex({serviceAccount, location})` | U E | ✅ |
| POST | `/oauth/siwc/bind` | oauth_siwc.go:244 | `oauth.siwcBind(name)` | U | ✅ |
| GET | `/oauth/siwc/status` | oauth_siwc.go:189 | `oauth.siwcStatus(selector)` | U | ✅ |

The OAuth tests in CI never talk to a real provider, but `oauth.importVertex` is exercised end to end with a
generated RSA service-account key. They start a session, which only generates PKCE and a
URL, then poll, cancel, and fail a session through the callback route. To test against a real account,
run [`examples/oauth-login.ts`](../examples/oauth-login.ts) or follow these steps by hand:

1. Start a server with a management key: `startServer({ management: { key } })`.
2. Call `client.oauth.start({ provider: 'claude' })` and open `url` in a browser on the same machine.
   If the browser runs on another machine, pass `is_webui: true` or paste the final redirect URL into
   `client.oauth.callback({ redirect_url })`.
3. `await client.oauth.waitForCompletion(state)` should resolve `{ status: 'ok' }`.
4. `client.credentials.list()` now shows the new credential.

### Plugins

| Method | Path | Handler | Client method | Tests | Status |
| --- | --- | --- | --- | --- | --- |
| GET | `/plugins` | plugins.go:88 | `plugins.list()` | U E | ✅ |
| DELETE | `/plugins/:id` | plugins.go:490 | `plugins.delete(id)` | U E | ✅ |
| GET | `/plugins/store` | plugin_store.go:121 (network; `?refresh=true` re-checks releases) | `plugins.store({refresh})` | U E | ✅ |
| POST | `/plugins/store/:id/install` | plugin_store.go:231 (network) | `plugins.install(id, {source, version})` | U E | ✅ |
| GET | `/plugins/:id/quota` | plugin_quota.go:239 | `plugins.quota(id, authIndex)` | U E | ✅ |
| POST | `/plugins/:id/quota` | plugin_quota.go:253 | covered by `plugins.quota`; the handler is identical (`fetchQuotaForPlugin`) | – | ✅ (equivalent) |
| DELETE | `/plugins/:id/quota` | plugin_quota.go:303 | `plugins.resetQuota(id, authIndex)` | U E | ✅ |
| GET, POST, PUT, PATCH, DELETE, HEAD | `/plugin-routes/:id/*subpath` (since v8.1.39) | plugins.go:217 (requires `X-CPA-Plugin-Generation`; optional `X-CPA-Plugin-SHA256`; 400 `missing_plugin_generation` / `invalid_plugin_generation` / `invalid_plugin_sha256` / `invalid_plugin_route_path`, 404 `plugin_route_not_found`) | `plugins.invokeRoute(id, subpath, {generation, sha256, method, json, ...})` → whole response | U E | ✅ |

E2E installs a direct plugin from a local registry served by the test. Upstream always probes its built-in
official registry first, so an offline run records that source error but still lists and installs the local
plugin. Quota and resetQuota are covered end to end for their 400/404 error paths; a successful reset needs
an installed plugin with a quota provider.

`GET /plugins` lists a running plugin's `runtime_generation`, `artifact_sha256`, `fused` and `management_routes`
(v8 only). Pass the first two to `plugins.invokeRoute` so the call only reaches that exact plugin instance. E2E
covers the 400/404 error paths; a successful call needs a plugin that registers management routes.

Any other route can be called through `client.request({ method, path, query, json, body, responseType })`.

## Documentation differences

These are differences between the official docs and the v8.1.39 source. The client follows the source.

| Topic | Docs | Source (v8.1.39) |
| --- | --- | --- |
| SIWC routes | Not listed | `POST /oauth/siwc/bind`, `GET /oauth/siwc/status` and `GET /credentials/siwc/status` exist. |
| `/oauth/auth-url` | `GET` only | `POST` is also registered and is the only way to send `proxy_url` (it is refused in the query). |
| ETag / If-Match | Not mentioned | Every config route returns a strong ETag and honours `If-Match` (412 on mismatch). |
| `GET /credentials` pagination | Not mentioned | `page` / `page_size` enable `total`, `page`, `page_size` and `has_more`. |
| `DELETE /credentials` | `name` or `all=true` | Repeated `name`, a JSON body of names, and `all=1` / `all=*` also work. Partial failure returns 207. |
| `PUT /config.yaml` content type | `application/yaml` | The content type is never inspected. JSON bodies are accepted. |
| `secret-key` persistence | "hashed on startup" | It is also hashed after a management write: the watcher rewrites the file a few seconds later, which changes the ETag. |
| Management password env | Not mentioned on this page | `MANAGEMENT_PASSWORD` enables management, allows remote access and is compared in plaintext. Prefer `management: { key }`, which writes a bcrypt hash. |
