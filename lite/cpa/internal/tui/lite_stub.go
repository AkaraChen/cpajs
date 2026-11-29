// Lite build: replaces the Bubble Tea terminal UI (and its clipboard support).
// client.go and loghook.go stay upstream; scripts/lite.ts removes the rest.

package tui

import (
	"errors"
	"io"
)

var errLite = errors.New("the terminal UI (-tui) is not available in the lite build of CLIProxyAPI; use the full build")

// Run reports that the terminal UI is not compiled in.
func Run(port int, secretKey string, hook *LogHook, output io.Writer) error { return errLite }

// RunWithBaseURL reports that the terminal UI is not compiled in.
func RunWithBaseURL(baseURL string, secretKey string, hook *LogHook, output io.Writer) error {
	return errLite
}

// Copied verbatim from upstream dashboard.go, which the lite build removes;
// client.go uses it.

func getString(m map[string]any, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	return ""
}
