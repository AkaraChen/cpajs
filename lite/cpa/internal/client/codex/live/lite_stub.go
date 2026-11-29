// Lite build: replaces the pion WebRTC media relay used by Codex live voice.
// The /v1/realtime/calls handler stays upstream and answers 503 with errLite
// when codex.live-media-relay is enabled; with the relay disabled, calls are
// forwarded upstream exactly as in the full build. scripts/lite.ts removes
// media.go and tcp_proxy.go.

package live

import (
	"context"
	"errors"

	"github.com/router-for-me/CLIProxyAPI/v8/internal/config"
)

var errLite = errors.New("the Codex live media relay (WebRTC) is not available in the lite build of CLIProxyAPI; disable codex live-media-relay or use the full build")

func newPionMediaRelayWithLimiter(relayConfig config.CodexLiveMediaRelayConfig, limiter *mediaSessionLimiter) (mediaRelayFactory, error) {
	return nil, errLite
}

// The declarations below are copied from upstream media.go, which the lite
// build removes; live.go and websocket.go use them.

type mediaRelaySession interface {
	AcceptUpstreamAnswer(context.Context, string) (string, error)
	SetCallID(string)
	SetCloseHandler(func(string))
	Close() error
	CloseWithReason(string) error
}

type mediaRelayFactory interface {
	NewSession(context.Context, string, mediaSessionRoute) (mediaRelaySession, string, error)
}

type mediaSessionRoute struct {
	proxyURL   string
	credential string
	authIndex  string
}

type mediaSessionLimiter struct{}

func (l *mediaSessionLimiter) setLimit(limit int) {}
