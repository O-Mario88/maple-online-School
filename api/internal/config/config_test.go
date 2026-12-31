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
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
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
	t.Setenv("ARCHIVE_DIR", "/var/lib/maple/archive")
	cfg, err := Load()
	if err != nil || cfg.MediaDir != ".local/media" {
		t.Errorf("development keeps images in .local/media: %q %v", cfg.MediaDir, err)
	}

	t.Setenv("APP_ENV", "production")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "MEDIA_DIR") {
		t.Errorf("production says where images live rather than losing them: %v", err)
	}

	t.Setenv("MEDIA_DIR", "/var/lib/maple/media")
	if cfg, err := Load(); err != nil || cfg.MediaDir != "/var/lib/maple/media" {
		t.Errorf("production with a media folder starts: %q %v", cfg.MediaDir, err)
	}
}

// An account opened with someone else's address must not be usable, so production says so before it starts.
func TestProductionAsksPeopleToConfirmTheirEmail(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("MEDIA_DIR", "/var/lib/maple/media")
	t.Setenv("ARCHIVE_DIR", "/var/lib/maple/archive")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "")
	t.Setenv("APP_ENV", "")
	if _, err := Load(); err != nil {
		t.Errorf("a developer's server may leave it off: %v", err)
	}
	t.Setenv("APP_ENV", "production")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "REQUIRE_EMAIL_VERIFICATION") {
		t.Errorf("production without it is refused: %v", err)
	}
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	if _, err := Load(); err != nil && strings.Contains(err.Error(), "REQUIRE_EMAIL_VERIFICATION") {
		t.Errorf("production with it: %v", err)
	}
}

// A server may say which region it answers for, but only one Maple has.
func TestAServerNamesARegionMapleHas(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("APP_ENV", "")
	for region, wants := range map[string]bool{"": true, "ea": true, "eu": true, "mars": false} {
		t.Setenv("MAPLE_CELL", region)
		cfg, err := Load()
		if wants && (err != nil || cfg.Cell != region) {
			t.Errorf("a server in %q starts: %q %v", region, cfg.Cell, err)
		}
		if !wants && (err == nil || !strings.Contains(err.Error(), "MAPLE_CELL")) {
			t.Errorf("a server in %q must be told so: %v", region, err)
		}
	}
}

// Sealed audit packs and signed reports are kept for five years: production names the folder (a retention-locked
// disk or mount) rather than keeping them somewhere temporary.
func TestTheArchiveHasAPlaceToLive(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("APP_ENV", "")
	t.Setenv("MEDIA_DIR", "/var/lib/maple/media")
	t.Setenv("ARCHIVE_DIR", "")
	if cfg, err := Load(); err != nil || cfg.ArchiveDir != ".local/archive" {
		t.Errorf("development keeps the archive in .local/archive: %q %v", cfg.ArchiveDir, err)
	}
	t.Setenv("APP_ENV", "production")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "ARCHIVE_DIR") {
		t.Errorf("production names the archive's folder: %v", err)
	}
	t.Setenv("ARCHIVE_DIR", "/var/lib/maple/archive")
	if cfg, err := Load(); err != nil || cfg.ArchiveDir != "/var/lib/maple/archive" {
		t.Errorf("production with an archive folder starts: %q %v", cfg.ArchiveDir, err)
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
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	t.Setenv("MEDIA_DIR", t.TempDir())
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "OFFLINE_SIGNING_KEY") {
		t.Errorf("production needs its own licence key: %v", err)
	}
}

func TestReportCardsAreSignedWithThePassportKey(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("PASSPORT_SIGNING_KEY", "")
	cfg, err := Load()
	if err != nil || len(cfg.PassportKey) != ed25519.PrivateKeySize {
		t.Fatalf("on a development server a passport key is made from the signing key: %v", err)
	}
	if again, _ := Load(); !bytes.Equal(cfg.PassportKey, again.PassportKey) {
		t.Error("the same key every start, so cards already published still verify")
	}
	if bytes.Equal(cfg.PassportKey, cfg.Offline.Key) && cfg.Offline.Key != nil {
		t.Error("the passport key isn't the offline licence key")
	}

	seed := bytes.Repeat([]byte{9}, ed25519.SeedSize)
	t.Setenv("PASSPORT_SIGNING_KEY", base64.StdEncoding.EncodeToString(seed))
	if cfg, err := Load(); err != nil || !bytes.Equal(cfg.PassportKey, ed25519.NewKeyFromSeed(seed)) {
		t.Errorf("PASSPORT_SIGNING_KEY is the passport key: %v", err)
	}
	t.Setenv("PASSPORT_SIGNING_KEY", "not a key")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "PASSPORT_SIGNING_KEY") {
		t.Errorf("a key that isn't one is refused: %v", err)
	}

	t.Setenv("PASSPORT_SIGNING_KEY", "")
	t.Setenv("APP_ENV", "production")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	t.Setenv("MEDIA_DIR", t.TempDir())
	t.Setenv("ARCHIVE_DIR", t.TempDir())
	if cfg, err := Load(); err != nil || cfg.PassportKey != nil {
		t.Errorf("production without its own key starts, and publishing is refused until it is set: %v", err)
	}
}

// Behind PgBouncer in transaction mode (the multi-region spec, phase 30b) the API's pool can't keep prepared
// statements or session locks, so migrations take a direct connection of their own.
func TestTransactionPoolingNeedsADirectURLForMigrations(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://u:p@pgbouncer:6432/maple")
	t.Setenv("APP_ENV", "")
	t.Setenv("MIGRATIONS_DATABASE_URL", "")
	t.Setenv("DB_TRANSACTION_POOLING", "true")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "MIGRATIONS_DATABASE_URL") {
		t.Errorf("transaction pooling with no direct URL: %v", err)
	}
	t.Setenv("MIGRATIONS_DATABASE_URL", "postgres://u:p@db:5432/maple")
	cfg, err := Load()
	if err != nil || !cfg.TransactionPooling || cfg.MigrationsDatabaseURL != "postgres://u:p@db:5432/maple" {
		t.Errorf("with a direct URL: %+v %v", cfg, err)
	}
	t.Setenv("DB_TRANSACTION_POOLING", "")
	t.Setenv("MIGRATIONS_DATABASE_URL", "")
	if cfg, err := Load(); err != nil || cfg.TransactionPooling || cfg.MigrationsDatabaseURL != cfg.DatabaseURL {
		t.Errorf("without pooling, migrations use DATABASE_URL: %+v %v", cfg, err)
	}
}

// Integrations' credentials are sealed with a 32-byte key (INTEGRATIONS_KEY, base64). A development server makes one
// from the session signing key so it stays the same every start; production without its own connects nothing.
func TestIntegrationsCredentialsAreSealedWithTheirOwnKey(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	t.Setenv("APP_ENV", "")
	t.Setenv("INTEGRATIONS_KEY", "")
	cfg, err := Load()
	if err != nil || len(cfg.IntegrationsKey) != 32 {
		t.Fatalf("a development key is made from the signing key: %d %v", len(cfg.IntegrationsKey), err)
	}
	again, _ := Load()
	if !bytes.Equal(cfg.IntegrationsKey, again.IntegrationsKey) {
		t.Error("the same key every start, or stored credentials can't be read")
	}
	own := bytes.Repeat([]byte{9}, 32)
	t.Setenv("INTEGRATIONS_KEY", base64.StdEncoding.EncodeToString(own))
	if cfg, err := Load(); err != nil || !bytes.Equal(cfg.IntegrationsKey, own) {
		t.Errorf("INTEGRATIONS_KEY is the key: %v", err)
	}
	t.Setenv("INTEGRATIONS_KEY", "short")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "INTEGRATIONS_KEY") {
		t.Errorf("a key that isn't one is refused: %v", err)
	}
	t.Setenv("INTEGRATIONS_KEY", "")
	t.Setenv("APP_ENV", "production")
	t.Setenv("REQUIRE_EMAIL_VERIFICATION", "true")
	t.Setenv("MEDIA_DIR", t.TempDir())
	t.Setenv("ARCHIVE_DIR", t.TempDir())
	if cfg, err := Load(); err != nil || cfg.IntegrationsKey != nil {
		t.Errorf("production makes no key of its own: %v", err)
	}
}

// Microsoft Teams needs all four settings; some of them is a mistake the server names at start.
func TestTeamsSettings(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple_dev")
	cfg, err := Load()
	if err != nil || cfg.Teams.TenantID != "" {
		t.Fatalf("no teams settings: %v %+v", err, cfg.Teams)
	}
	t.Setenv("MS_TENANT_ID", "tenant-1")
	t.Setenv("MS_CLIENT_ID", "app-1")
	if _, err := Load(); err == nil || !strings.Contains(err.Error(), "MS_CLIENT_SECRET") {
		t.Errorf("half the teams settings: %v", err)
	}
	t.Setenv("MS_CLIENT_SECRET", "shh")
	t.Setenv("MS_TEAMS_ORGANIZER", "live@maple.example")
	cfg, err = Load()
	if err != nil || cfg.Teams.Organizer != "live@maple.example" || cfg.Teams.ClientSecret != "shh" {
		t.Errorf("all teams settings: %v", err)
	}
}

// Learners' work is never marked by a stand-in that understands none of it, and a name Maple doesn't know is a mistake.
func TestTheMarkingAssistantIsOffUntilNamed(t *testing.T) {
	t.Setenv("JWT_SIGNING_KEY", key)
	t.Setenv("DATABASE_URL", "postgres://localhost/maple")
	for _, c := range []struct {
		name, env string
		starts    bool
	}{{"", "", true}, {"stand-in", "", true}, {"stand-in", "production", false}, {"claude", "", true}, {"claude", "production", true}, {"somebody", "", false}} {
		t.Setenv("AI_MARKING", c.name)
		t.Setenv("APP_ENV", c.env)
		cfg, err := Load()
		refused := err != nil && strings.Contains(err.Error(), "AI_MARKING")
		// A production server needs other settings too, which this test leaves out.
		if refused == c.starts || err == nil && cfg.MarkingAssistant != c.name {
			t.Errorf("AI_MARKING=%q in %q: %v", c.name, c.env, err)
		}
	}
}
