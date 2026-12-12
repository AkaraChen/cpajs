// Types for /healthz and /v8/management/server.
// Derived from CLIProxyAPI v8.1.23; see docs/api-coverage.md.

// ---------- /healthz ----------
export interface HealthzResponse { status: "ok" }

// ---------- server/latest-version ----------
export interface LatestVersionResponse { "latest-version": string } // raw GitHub tag, e.g. "v8.1.23"
export type LatestVersionErrorCode =
  | "request_create_failed" | "request_failed" | "unexpected_status" | "decode_failed" | "invalid_response";

// ---------- server/server-id ----------
/** Stable deployment UUID: `server.server-id` from the config, or a process-local UUID. */
export interface ServerIdResponse { "server-id": string }

/** Response headers set by the management auth middleware (handler.go:353-356, 381-385). */
export interface ServerInfo {
  version: string;        // X-CPA-VERSION (e.g. "8.1.23"; "dev" for unversioned builds)
  commit: string;         // X-CPA-COMMIT
  buildDate: string;      // X-CPA-BUILD-DATE ("unknown" when not stamped)
  supportPlugin: boolean; // X-CPA-SUPPORT-PLUGIN === "1"
  /** X-CPA-SERVER-ID (CPA >= v8.1.0); only sent once the request is authenticated. */
  serverId?: string;
}
