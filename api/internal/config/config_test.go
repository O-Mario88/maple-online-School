package config

import (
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
