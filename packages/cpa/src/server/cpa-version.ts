/** The CLIProxyAPI release this package version is built and verified against. */
export const CPA_RELEASE = {
  version: '8.1.23',
  tag: 'v8.1.23',
  commit: '60c4f9a7395c20c140d244740a766158137efbae',
  /** Commit timestamp, used as the reproducible build date. */
  commitDate: '2026-12-12T04:41:15Z',
  repository: 'https://github.com/router-for-me/CLIProxyAPI',
  /** Go toolchain required by the pinned go.mod. */
  goVersion: '1.26.10',
} as const;

/**
 * The web control panel (management.html) shipped in this package, from the
 * release that was current for {@link CPA_RELEASE}. scripts/fetch-panel.ts
 * downloads it at pack time and checks the digest; CPA serves it through
 * MANAGEMENT_STATIC_PATH instead of downloading the latest from GitHub.
 */
export const CPA_PANEL = {
  version: 'v1.29.6',
  repository: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center',
  url: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center/releases/download/v1.29.6/management.html',
  sha256: 'd3fdd62f5d33c3fd78fd0d40d14661671789381e67be424bb6280f6b1cc9521f',
} as const;
