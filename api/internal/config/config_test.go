package config

import (
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"strings"
	"testing"
)

const key = "a-signing-key-that-is-long-enough-123"

func TestDesignPagesOnlyOnTheLocalDesignDatabase(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DESIGN_PAGES", "true")

	t.Setenv("DATABASE_URL", "postgres://localhost/maple_design")
	cfg, err := Load()
	if err != nil || !cfg.DesignPages {
		t.Fatalf("the design database serves its sample pages: %v", err)
	}

	t.Setenv("DATABASE_URL", "postgres://localhost/maple_dev")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "design database") {
		t.Errorf("a database that may hold real data is refused: %v", err)
	}

	t.Setenv("DATABASE_URL", "postgres://localhost/maple_design")
	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "production") {
		t.Errorf("production is refused: %v", err)
	}
}

func TestDesignPagesOffByDefault(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("DESIGN_PAGES", "")
	cfg, err := Load()
	if err != nil || cfg.DesignPages {
		t.Errorf("no sample pages unless asked for: %v %v", cfg.DesignPages, err)
	}
}

func TestImagesHaveAPlaceToLive(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("APP_ENV", "")
	t.Setenv("MEDIA_DIR", "")
	cfg, err := Load()
	if err != nil || cfg.MediaDir != ".local/media" {
		t.Errorf("development keeps images in .local/media: %q %v", cfg.MediaDir, err)
	}

	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "MEDIA_DIR") {
		t.Errorf("production says where images live rather than losing them: %v", err)
	}

	t.Setenv("MEDIA_DIR", "/var/lib/maple/media")
	if cfg, err := Load(); err != nil || cfg.MediaDir != "/var/lib/maple/media" {
		t.Errorf("production with a media folder starts: %q %v", cfg.MediaDir, err)
	}
}

func TestOfflineLearningIsOffUntilSwitchedOnAndSignsWithItsOwnKey(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("OFFLINE_LEARNING", "")
	if cfg, err := Load(); err != nil || cfg.Offline.Enabled || cfg.Offline.Key != nil {
		t.Fatalf("offline is off unless asked for: %v %v", cfg.Offline, err)
	}

	t.Setenv("OFFLINE_LEARNING", "true")
	cfg, err := Load()
	if err != nil || !cfg.Offline.Enabled || len(cfg.Offline.Key) != ed25519.PrivateKeySize {
		t.Fatalf("on a development server a licence key is made from the signing key: %v", err)
	}
	again, _ := Load()
	if !bytes.Equal(cfg.Offline.Key, again.Offline.Key) {
		t.Error("the same key every start, so licences already given still check out")
	}

	seed := bytes.Repeat([]byte{7}, ed25519.SeedSize)
	t.Setenv("OFFLINE_SIGNING_KEY", base64.StdEncoding.EncodeToString(seed))
	if cfg, err := Load(); err != nil || !bytes.Equal(cfg.Offline.Key, ed25519.NewKeyFromSeed(seed)) {
		t.Errorf("OFFLINE_SIGNING_KEY is the licence key: %v", err)
	}
	t.Setenv("OFFLINE_SIGNING_KEY", "not a key")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "OFFLINE_SIGNING_KEY") {
		t.Errorf("a key that isn't one is refused: %v", err)
	}

	t.Setenv("OFFLINE_SIGNING_KEY", "")
	t.Setenv("APP_ENV", "production")
	t.Setenv("MEDIA_DIR", t.TempDir())
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "OFFLINE_SIGNING_KEY") {
		t.Errorf("production needs its own licence key: %v", err)
	}
}
