// Lite build: replaces the mDNS (zeroconf, miekg/dns) advertiser and browser.
// The service spec, interface filters and types stay upstream; scripts/lite.ts
// removes zeroconf.go and the browse_*.go files.

package discovery

import (
	"context"
	"errors"
	"net"
	"strings"
)

var errLite = errors.New("mDNS discovery is not available in the lite build of CLIProxyAPI; use the full build")

// ZeroconfAdvertiser reports that mDNS advertising is not compiled in.
type ZeroconfAdvertiser struct{}

// NewZeroconfAdvertiser returns an advertiser whose Start always fails.
func NewZeroconfAdvertiser() *ZeroconfAdvertiser { return &ZeroconfAdvertiser{} }

// Start reports that mDNS advertising is not compiled in.
func (a *ZeroconfAdvertiser) Start(ctx context.Context, spec ServiceSpec) error { return errLite }

// Stop has nothing to stop.
func (a *ZeroconfAdvertiser) Stop() error { return nil }

// ZeroconfBrowser reports that mDNS browsing is not compiled in.
type ZeroconfBrowser struct{}

// NewZeroconfBrowser returns a browser whose methods always fail.
func NewZeroconfBrowser(ifaces ...net.Interface) *ZeroconfBrowser { return &ZeroconfBrowser{} }

// Browse reports that mDNS browsing is not compiled in.
func (b *ZeroconfBrowser) Browse(ctx context.Context, serviceType, domain string) ([]DiscoveredService, error) {
	return nil, errLite
}

// BrowseWithFallback reports that mDNS browsing is not compiled in.
func (b *ZeroconfBrowser) BrowseWithFallback(ctx context.Context) ([]DiscoveredService, error) {
	return nil, errLite
}

// BrowseWithFallbackServiceType reports that mDNS browsing is not compiled in.
func (b *ZeroconfBrowser) BrowseWithFallbackServiceType(ctx context.Context, serviceType string) ([]DiscoveredService, error) {
	return nil, errLite
}

// The declarations below are copied verbatim from upstream zeroconf.go, which
// the lite build removes; service.go and spec.go use them.

const (
	maxDiscoveredMetadataItems = 32
	maxMetadataItemBytes       = 64
)

func extractInterfaceAddrs(addrs []net.Addr) []string {
	var v4, v6Global, v6LinkLocal []string
	for _, addr := range addrs {
		var ip net.IP
		switch v := addr.(type) {
		case *net.IPNet:
			ip = v.IP
		case *net.IPAddr:
			ip = v.IP
		}
		if ip == nil || ip.IsLoopback() || ip.IsUnspecified() {
			continue
		}
		if ip4 := ip.To4(); ip4 != nil {
			v4 = append(v4, ip4.String())
			continue
		}
		if ip16 := ip.To16(); ip16 != nil {
			if ip16.IsGlobalUnicast() {
				v6Global = append(v6Global, ip16.String())
			} else if ip16.IsLinkLocalUnicast() {
				v6LinkLocal = append(v6LinkLocal, ip16.String())
			}
		}
	}
	if len(v6Global) > 0 {
		return append(v4, v6Global...)
	}
	return append(v4, v6LinkLocal...)
}

// extractInterfaceIPs collects non-loopback IP addresses from the selected interfaces.
func extractInterfaceIPs(ifaces []net.Interface) []string {
	var ips []string
	for _, iface := range ifaces {
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		ips = append(ips, extractInterfaceAddrs(addrs)...)
	}
	return ips
}

func appendUniqueStrings(dst, src []string) []string {
	for _, value := range src {
		value = strings.TrimSpace(value)
		if value == "" || len(value) > maxMetadataItemBytes || len(dst) >= maxDiscoveredMetadataItems {
			continue
		}
		duplicate := false
		for _, existing := range dst {
			if existing == value {
				duplicate = true
				break
			}
		}
		if !duplicate {
			dst = append(dst, value)
		}
	}
	return dst
}

func parseTXTList(value string) []string {
	var result []string
	for len(value) > 0 && len(result) < maxDiscoveredMetadataItems {
		item := value
		if before, after, ok := strings.Cut(value, ","); ok {
			item = before
			value = after
		} else {
			value = ""
		}
		item = strings.TrimSpace(item)
		if item == "" || len(item) > maxMetadataItemBytes {
			continue
		}
		result = appendUniqueStrings(result, []string{item})
	}
	return result
}
