// Lite build: replaces the pion WebRTC media relay used by Codex live voice.
// The /v1/realtime/calls handler stays upstream and answers 503 with errLite
// when codex.live-media-relay is enabled; with the relay disabled, calls are
// forwarded upstream exactly as in the full build. scripts/lite.ts removes
// media.go, tcp_proxy.go and media_unsupported.go (upstream's solaris variant
// of this seam). Since v8.1.x the relay interfaces and the session limiter live
// in upstream live.go, so this file only provides the constructor.

package live

import (
	"errors"

	"github.com/router-for-me/CLIProxyAPI/v8/internal/config"
)

var errLite = errors.New("the Codex live media relay (WebRTC) is not available in the lite build of CLIProxyAPI; disable codex live-media-relay or use the full build")

func newMediaRelay(relayConfig config.CodexLiveMediaRelayConfig, limiter *mediaSessionLimiter) (mediaRelayFactory, error) {
	return nil, errLite
}
