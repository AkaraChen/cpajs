/** The CLIProxyAPI release this package version is built and verified against. */
export const CPA_RELEASE = {
  version: '8.1.39',
  tag: 'v8.1.39',
  commit: '3fd0027da3ff6dd85e2f8d9e5d07a7c0e0908789',
  /** Commit timestamp, used as the reproducible build date. */
  commitDate: '2026-12-27T12:04:11Z',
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
  version: 'v1.29.9',
  repository: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center',
  url: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center/releases/download/v1.29.9/management.html',
  sha256: '63930daf9177d0796772922d5192db6db75cada7b6415b529a4a21c0fb5e675a',
} as const;
