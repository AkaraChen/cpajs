import type {
  DeletePluginResponse,
  PluginInstallQuery,
  PluginInstallResponse,
  PluginListResponse,
  PluginQuotaResetResponse,
  PluginStoreListResponse,
  PluginStoreQuery,
  QuotaFetchResponse,
} from '../types/plugins.ts';
import type { RawRequest, RequestOptions, Transport, TransportResponse } from '../transport.ts';
import { encodePath } from '../transport.ts';

/** Options for {@link PluginsResource.invokeRoute}. */
export interface PluginRouteRequest extends Omit<RawRequest, 'path' | 'root' | 'anonymous'> {
  /** Expected `runtime_generation` of the plugin (from {@link PluginsResource.list}); sent as `X-CPA-Plugin-Generation`. */
  generation: number | bigint;
  /** Expected `artifact_sha256`; sent as `X-CPA-Plugin-SHA256` when given. */
  sha256?: string;
}

/** `/v8/management/plugins*`. */
export class PluginsResource {
  readonly #t: Transport;

  constructor(transport: Transport) {
    this.#t = transport;
  }

  async list(options: RequestOptions = {}): Promise<PluginListResponse> {
    return (await this.#t.request<PluginListResponse>({ ...options, method: 'GET', path: '/plugins' })).data;
  }

  /** Deletes the plugin file and its `plugins.configs` entry. */
  async delete(id: string, options: RequestOptions = {}): Promise<DeletePluginResponse> {
    return (await this.#t.request<DeletePluginResponse>({ ...options, method: 'DELETE', path: `/plugins/${encodeURIComponent(id)}` })).data;
  }

  /**
   * Lists plugins from every store source (network access on the server).
   * `refresh: true` makes the server re-check plugin releases instead of using its cache.
   */
  async store(options: RequestOptions & PluginStoreQuery = {}): Promise<PluginStoreListResponse> {
    const { refresh, ...rest } = options;
    return (
      await this.#t.request<PluginStoreListResponse>({
        ...rest,
        method: 'GET',
        path: '/plugins/store',
        ...(refresh ? { query: { refresh: 'true' } } : {}),
      })
    ).data;
  }

  /**
   * Installs a store plugin by plugin id (not `store_id`) and enables it.
   * The global `plugins.enabled` switch is left unchanged.
   */
  async install(id: string, query: PluginInstallQuery = {}, options: RequestOptions = {}): Promise<PluginInstallResponse> {
    return (
      await this.#t.request<PluginInstallResponse>({
        ...options,
        method: 'POST',
        path: `/plugins/store/${encodeURIComponent(id)}/install`,
        query: { ...query },
      })
    ).data;
  }

  /**
   * Fetches quota for a credential from the plugin's quota provider.
   * (`POST /plugins/:id/quota` runs the same handler and is not exposed separately.)
   */
  async quota(id: string, authIndex: string, options: RequestOptions = {}): Promise<QuotaFetchResponse> {
    return (
      await this.#t.request<QuotaFetchResponse>({ ...options, method: 'GET', path: `/plugins/${encodeURIComponent(id)}/quota`, query: { auth_index: authIndex } })
    ).data;
  }

  /** Resets plugin quota state for a credential, then its routing cooldown. */
  async resetQuota(id: string, authIndex: string, options: RequestOptions = {}): Promise<PluginQuotaResetResponse> {
    return (
      await this.#t.request<PluginQuotaResetResponse>({
        ...options,
        method: 'DELETE',
        path: `/plugins/${encodeURIComponent(id)}/quota`,
        query: { auth_index: authIndex },
      })
    ).data;
  }

  /**
   * Calls a plugin-scoped management route (`/plugin-routes/<id>/<subpath>`, CPA >= v8.1.39).
   * The request only reaches the plugin if it still runs at `generation` (and `sha256`, when
   * given); otherwise CPA answers with a `CpaHttpError` whose `errorCode` is a {@link PluginRouteErrorCode}.
   * The response is returned whole because the plugin decides its shape.
   */
  invokeRoute<T = unknown>(id: string, subpath: string | readonly string[], request: PluginRouteRequest): Promise<TransportResponse<T>> {
    const { generation, sha256, headers: extra, ...rest } = request;
    const headers = new Headers(extra);
    headers.set('X-CPA-Plugin-Generation', String(generation));
    if (sha256 !== undefined) headers.set('X-CPA-Plugin-SHA256', sha256);
    const encoded = encodePath(subpath, 'plugin route path');
    return this.#t.request<T>({ ...rest, headers, path: `/plugin-routes/${encodeURIComponent(id)}/${encoded}` });
  }
}
