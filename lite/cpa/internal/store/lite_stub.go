// Lite build: replaces the Postgres (pgx), object storage (minio) and git
// (go-git) token stores. scripts/lite.ts removes every other non-test file in
// this package. cmd/server/main.go only reaches these types when PGSTORE_DSN,
// OBJECTSTORE_ENDPOINT or GITSTORE_GIT_URL is set, and exits with errLite.

package store

import (
	"context"
	"errors"

	"github.com/router-for-me/CLIProxyAPI/v8/internal/config"
	coreauth "github.com/router-for-me/CLIProxyAPI/v8/sdk/cliproxy/auth"
)

var errLite = errors.New("remote token stores (PGSTORE_*, OBJECTSTORE_*, GITSTORE_*) are not available in the lite build of CLIProxyAPI; use the full build")

// PostgresStoreConfig mirrors the upstream configuration type.
type PostgresStoreConfig struct {
	DSN, Schema, ConfigTable, AuthTable, CooldownTable, SpoolDir string
	OptionalConfig                                               bool
}

// PostgresStore is never constructed in the lite build.
type PostgresStore struct{ coreauth.Store }

// NewPostgresStore reports that the Postgres store is not compiled in.
func NewPostgresStore(ctx context.Context, cfg PostgresStoreConfig) (*PostgresStore, error) {
	return nil, errLite
}

func (s *PostgresStore) BootstrapConfig(ctx context.Context, exampleConfigPath string) (*config.Config, error) {
	return nil, errLite
}
func (s *PostgresStore) ConfigPath() string { return "" }
func (s *PostgresStore) AuthDir() string    { return "" }
func (s *PostgresStore) WorkDir() string    { return "" }

// ObjectStoreConfig mirrors the upstream configuration type.
type ObjectStoreConfig struct {
	Endpoint, Bucket, AccessKey, SecretKey, Region, Prefix, LocalRoot string
	UseSSL, PathStyle, OptionalConfig                                 bool
}

// ObjectTokenStore is never constructed in the lite build.
type ObjectTokenStore struct{ coreauth.Store }

// NewObjectTokenStore reports that the object store is not compiled in.
func NewObjectTokenStore(cfg ObjectStoreConfig) (*ObjectTokenStore, error) { return nil, errLite }

func (s *ObjectTokenStore) BootstrapConfig(ctx context.Context, exampleConfigPath string) (*config.Config, error) {
	return nil, errLite
}
func (s *ObjectTokenStore) ConfigPath() string { return "" }
func (s *ObjectTokenStore) AuthDir() string    { return "" }

// GitTokenStore fails in BootstrapConfig, the first call main makes on it
// that can fail.
type GitTokenStore struct{ coreauth.Store }

func NewGitTokenStore(remote, username, password, branch string) *GitTokenStore {
	return &GitTokenStore{}
}
func (s *GitTokenStore) SetBaseDir(dir string)            {}
func (s *GitTokenStore) SetOptionalConfig(optional bool) {}
func (s *GitTokenStore) AuthDir() string                  { return "" }
func (s *GitTokenStore) ConfigPath() string               { return "" }
func (s *GitTokenStore) BootstrapConfig(ctx context.Context, example string) (*config.Config, error) {
	return nil, errLite
}
