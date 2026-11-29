/** The CLIProxyAPI release this package version is built and verified against. */
export const CPA_RELEASE = {
  version: '8.1.8',
  tag: 'v8.1.8',
  commit: 'dbe641f286a489ecb39e3c041c554371e6add864',
  /** Commit timestamp, used as the reproducible build date. */
  commitDate: '2026-11-27T14:50:07Z',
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
  version: 'v1.29.2',
  repository: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center',
  url: 'https://github.com/router-for-me/Cli-Proxy-API-Management-Center/releases/download/v1.29.2/management.html',
  sha256: 'b1b2785807c91cfea418fb0ae36607405140c639deef993174d62ba6cd6bcd74',
} as const;
