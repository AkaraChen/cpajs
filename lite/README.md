# The lite CLIProxyAPI build

`node scripts/build-binary.ts --variant lite --target <id>` builds the pinned CLIProxyAPI without a few optional
subsystems. It is about 43% smaller (linux-x64: 45.8 MB instead of 80.6 MB, 17.6 MB instead of 27.0 MB gzipped)
and ships as the `@cpajs/lite-<target>` platform packages and the `@cpajs/cpa-lite` entry package.

Nothing here is a fork. [`scripts/lite.ts`](../scripts/lite.ts) builds a Go
[`-overlay`](https://pkg.go.dev/cmd/go#hdr-Compile_packages_and_dependencies) that deletes some upstream files and adds the
stubs in this directory. Each stub keeps the API the remaining code compiles against and returns an error that
names the lite build.

| Removed | Upstream files dropped | Stub | What happens instead |
| --- | --- | --- | --- |
| Terminal UI (`-tui`) and clipboard (bubbletea, lipgloss, atotto/clipboard) | `internal/tui/*` except `client.go`, `loghook.go` | [`cpa/internal/tui/lite_stub.go`](cpa/internal/tui/lite_stub.go) | `-tui` exits 1 with `TUI error: the terminal UI (-tui) is not available in the lite build…`. `-tui -standalone` starts the embedded server first, as upstream does, then fails the same way. |
| mDNS discovery (libp2p/zeroconf, miekg/dns) | `internal/discovery/zeroconf.go`, `browse_*.go` | [`cpa/internal/discovery/lite_stub.go`](cpa/internal/discovery/lite_stub.go) | `discover`, `-discover` and `-discover-json` exit 1 with `mDNS discovery is not available in the lite build…`. `discovery.enabled: true` logs that error as a warning and the server keeps serving HTTP (upstream's degraded mode). |
| Codex live WebRTC media relay (pion) | `internal/client/codex/live/media.go`, `tcp_proxy.go`, `media_unsupported.go` | [`cpa/internal/client/codex/live/lite_stub.go`](cpa/internal/client/codex/live/lite_stub.go) | With `codex.live-media-relay.enabled`, startup logs the lite error and `POST /v1/realtime/calls` answers 503 with it. With the relay disabled (the default) calls are forwarded upstream as in the full build. |
| Postgres, object storage (S3) and git token stores (pgx, minio, go-git) | every non-test file in `internal/store` | [`cpa/internal/store/lite_stub.go`](cpa/internal/store/lite_stub.go) | `PGSTORE_DSN`, `OBJECTSTORE_ENDPOINT` or `GITSTORE_GIT_URL` makes CPA exit 1 with `remote token stores (PGSTORE_*, OBJECTSTORE_*, GITSTORE_*) are not available in the lite build…`. |
| tiktoken cl100k_base, p50k and r50k vocabularies | see below | [`tokenizer/codec/`](tokenizer/codec) | Every encoding is o200k_base. |

Everything else stays, including Redis / Home mode, kv.db (bbolt), plugins (in the `plugin` builds) and uTLS.

### Tokenizer

CPA counts tokens locally with `github.com/tiktoken-go/tokenizer`, which compiles four vocabularies into the binary
as Go map literals (11.8 MB). The lite build keeps only o200k_base, stored as a 1.57 MB gzip blob and decoded on
the first count:

- [`vocabgen/`](vocabgen) parses the pinned module's `codec/o200k_base_vocab.go` and writes
  `o200k_base.vocab.gz` (records of id, length, bytes, sorted by id). The blob is generated at build time and not
  committed; it is byte-identical on every run with the same input.
- [`tokenizer/codec/o200k_base_vocab.go`](tokenizer/codec/o200k_base_vocab.go) replaces the map literal with
  the loader.
- [`tokenizer/codec/lite_aliases.go`](tokenizer/codec/lite_aliases.go) answers `cl100k_base`, `p50k_base`,
  `p50k_edit` and `r50k_base` with the o200k_base codec.

Go refuses overlays inside `GOMODCACHE`, so `scripts/lite.ts` writes a patched copy of the module to
`.cache/lite/` and the overlay replaces CPA's `go.mod` with one that adds
`replace github.com/tiktoken-go/tokenizer => <that copy>` (a relative path, so the binary's build info does not
record the checkout location). `go.sum` is unchanged.

Counts for models upstream already counts with o200k_base (gpt-5\*, gpt-4o, gpt-4.1, o1/o3/o4, unknown models of
OpenAI-compatible providers, Claude, xAI, Meta) are identical to the full build. Models upstream maps to
cl100k_base are counted with o200k_base instead: `gpt-4`, `gpt-3.5*`, and Codex model names that match none of
upstream's prefixes (which includes `gpt-6.x`). `tests/e2e/lite.test.ts` checks both.

## Guarding against upstream changes

`scripts/lite.ts` pins the SHA-256 of every upstream file the overlay deletes or replaces, the exact set of non-test
Go files in each touched directory, and the tokenizer module version. A CPA upgrade that changes any of them fails
the lite build before Go runs and lists what changed. A change to an API the stubs implement or call fails to
compile. After the build, `go version -m` must not list any module in `LITE_FORBIDDEN_MODULES` (pion, go-git,
minio, pgx, zeroconf, miekg/dns, charmbracelet, atotto/clipboard), so a removed feature cannot come back through
another import unnoticed.

When the pinned CLIProxyAPI moves:

1. `node scripts/lite.ts` lists every pin that no longer matches.
2. Diff each listed file between the old and new tag. Bring the stubs in line with any API change, and copy any
   helper a kept file now needs from a removed one (the stubs mark the copied parts).
3. Update the hashes and file lists in `scripts/lite.ts`, build with `--variant lite`, and run
   `CPA_BINARY=… CPA_LITE_BINARY=… CPA_FULL_BINARY=… pnpm test:e2e` against the new lite and full builds.
