// Package config reads settings from environment variables.
package config

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/cellmeter"
	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
)

// Config is everything the service needs to start.
type Config struct {
	Addr        string
	DatabaseURL string
	// TransactionPooling is on when DATABASE_URL goes through PgBouncer or PgCat in transaction mode (phase 30b);
	// MigrationsDatabaseURL is then a direct connection for migrations, and DATABASE_URL otherwise.
	TransactionPooling    bool
	MigrationsDatabaseURL string
	JWTSigningKey         []byte
	AccessTTL             time.Duration
	RefreshTTL            time.Duration
	RequireVerified       bool
	CORSOrigins           []string
	TrustProxyHeaders     bool
	AppURL                string // where emailed links open (the app)
	SMTP                  SMTP
	Finance               Finance
	// DesignPages serves the sample pages stored in the local design database (npm run db:design), so
	// the app on it draws every sample page from the database. Only on a database named *_design, and
	// never in production.
	DesignPages bool
	// SquadChat opens the chat of study squads (SQUAD_CHAT_OPEN). Off by default: learners read their squad but
	// nothing they write is stored, until the class's teacher has a screen to look after the squad on.
	SquadChat bool
	// MarkingAssistant is who suggests marks to teachers (AI_MARKING): "" for nobody, the default, "claude", or
	// "stand-in", which only looks for the marking guide's figures and is for made-up work in development. Learners
	// never use it.
	MarkingAssistant string
	// MediaDir is the folder uploaded images live in (profile photos, class pictures). Development
	// defaults to .local/media; production must name a folder on a disk that persists.
	MediaDir string
	// ArchiveDir is the write-once archive's folder: sealed audit packs and signed auditor's reports, kept five years
	// (the audit and tax spec, section 2.5). Development defaults to .local/archive; production must name a disk that
	// persists, ideally retention-locked.
	ArchiveDir string
	// Offline is Maple Secure Offline Learning (docs/offline-learning.md), off until OFFLINE_LEARNING is on.
	Offline Offline
	// IntelligenceURL is Maple's Python Academic Intelligence service (default http://localhost:8091).
	IntelligenceURL string
	// Cell is the region this server runs in (MAPLE_CELL: ea, wa, za or eu). It then records how it answers each
	// minute, which is what Maple Command's Regions page judges a cell on; "" records nothing.
	Cell string
	// IntegrationsKey seals Maple's financial integrations' credentials (INTEGRATIONS_KEY, 32 bytes in base64).
	IntegrationsKey []byte
	// PassportKey signs published report cards for the Maple Learning Passport (PASSPORT_SIGNING_KEY, a 32-byte
	// seed in base64). A development server makes one from JWT_SIGNING_KEY; production without one refuses to publish.
	PassportKey ed25519.PrivateKey
	// Teams is Maple's Microsoft app registration for live classes on Microsoft Teams (docs/live-classes-teams.md):
	// all four of MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET and MS_TEAMS_ORGANIZER, or none (Teams links are pasted).
	Teams msteams.Config
}

// Offline switches secure offline learning on and holds the Ed25519 key licences are signed with
// (OFFLINE_SIGNING_KEY, a 32-byte seed in base64). Production must name its own key; a development server
// makes one from JWT_SIGNING_KEY so it stays the same every start.
type Offline struct {
	Enabled bool
	Key     ed25519.PrivateKey
}

// Finance configures fee payments. WebhookSecret verifies provider
// confirmations. Sandbox turns on a fake provider for development; it is
// refused when APP_ENV is production.
type Finance struct {
	WebhookSecret []byte
	Sandbox       bool
}

// SMTP is the mail server for sign-up and password emails. With no host,
// emails are written to the log (development only).
type SMTP struct {
	Host, Port, Username, Password, From string
}

// minKeyLength guards against short, guessable signing keys.
const minKeyLength = 32

// Load reads and validates the environment.
func Load() (Config, error) {
	cfg := Config{
		Addr:              env("MAPLE_ADDR", ":8080"),
		DatabaseURL:       os.Getenv("DATABASE_URL"),
		JWTSigningKey:     []byte(os.Getenv("JWT_SIGNING_KEY")),
		RequireVerified:   envBool("REQUIRE_EMAIL_VERIFICATION"),
		CORSOrigins:       envList("CORS_ORIGINS"),
		TrustProxyHeaders: envBool("TRUST_PROXY_HEADERS"),
		AppURL:            env("APP_URL", "http://localhost:8081"),
		Finance:           Finance{WebhookSecret: []byte(os.Getenv("FINANCE_WEBHOOK_SECRET")), Sandbox: envBool("FINANCE_SANDBOX")},
		DesignPages:       envBool("DESIGN_PAGES"),
		SquadChat:         envBool("SQUAD_CHAT_OPEN"),
		MarkingAssistant:  os.Getenv("AI_MARKING"),
		MediaDir:          os.Getenv("MEDIA_DIR"),
		IntelligenceURL:   env("INTELLIGENCE_URL", "http://localhost:8091"),
		ArchiveDir:        os.Getenv("ARCHIVE_DIR"),
		Cell:              os.Getenv("MAPLE_CELL"),
		Teams: msteams.Config{
			TenantID: os.Getenv("MS_TENANT_ID"), ClientID: os.Getenv("MS_CLIENT_ID"),
			ClientSecret: os.Getenv("MS_CLIENT_SECRET"), Organizer: os.Getenv("MS_TEAMS_ORGANIZER"),
		},
		SMTP: SMTP{
			Host: os.Getenv("SMTP_HOST"), Port: env("SMTP_PORT", "587"), Username: os.Getenv("SMTP_USERNAME"),
			Password: os.Getenv("SMTP_PASSWORD"), From: env("MAIL_FROM", "no-reply@maple.school"),
		},
	}
	var err error
	if cfg.AccessTTL, err = envDuration("ACCESS_TOKEN_TTL", 15*time.Minute); err != nil {
		return Config{}, err
	}
	if cfg.RefreshTTL, err = envDuration("REFRESH_TOKEN_TTL", 7*24*time.Hour); err != nil {
		return Config{}, err
	}

	var problems []error
	if cfg.DatabaseURL == "" {
		problems = append(problems, errors.New("DATABASE_URL is required"))
	}
	cfg.TransactionPooling, cfg.MigrationsDatabaseURL = envBool("DB_TRANSACTION_POOLING"), os.Getenv("MIGRATIONS_DATABASE_URL")
	switch {
	case cfg.TransactionPooling && cfg.MigrationsDatabaseURL == "":
		problems = append(problems, errors.New("MIGRATIONS_DATABASE_URL is required with DB_TRANSACTION_POOLING: migrations need a direct connection, not the pooler"))
	case cfg.MigrationsDatabaseURL == "":
		cfg.MigrationsDatabaseURL = cfg.DatabaseURL
	}
	if len(cfg.JWTSigningKey) < minKeyLength {
		problems = append(problems, fmt.Errorf("JWT_SIGNING_KEY must be at least %d characters (keep the old Django SECRET_KEY to keep existing sessions)", minKeyLength))
	}
	if cfg.Cell != "" && !cellmeter.Known(cfg.Cell) {
		problems = append(problems, fmt.Errorf("MAPLE_CELL must be one of %s", strings.Join(cellmeter.Cells, ", ")))
	}
	problems = append(problems, teamsProblems(cfg.Teams)...)
	problems = append(problems, assistantProblems(cfg.MarkingAssistant, os.Getenv("APP_ENV"))...)
	if !cfg.RequireVerified && os.Getenv("APP_ENV") == "production" {
		problems = append(problems, errors.New("REQUIRE_EMAIL_VERIFICATION must be true in production: without it anyone can sign in with an address that isn't theirs"))
	}
	if cfg.Finance.Sandbox && os.Getenv("APP_ENV") == "production" {
		problems = append(problems, errors.New("FINANCE_SANDBOX can't be on in production: it confirms payments without moving money"))
	}
	if len(cfg.Finance.WebhookSecret) > 0 && len(cfg.Finance.WebhookSecret) < minKeyLength {
		problems = append(problems, fmt.Errorf("FINANCE_WEBHOOK_SECRET must be at least %d characters", minKeyLength))
	}
	if cfg.DesignPages {
		problems = append(problems, designPagesProblems(cfg.DatabaseURL, os.Getenv("APP_ENV"))...)
	}
	if cfg.MediaDir == "" {
		if os.Getenv("APP_ENV") == "production" {
			problems = append(problems, errors.New("MEDIA_DIR is required in production: a folder on a disk that persists, or uploaded photos are lost"))
		}
		cfg.MediaDir = ".local/media"
	}
	if cfg.ArchiveDir == "" {
		if os.Getenv("APP_ENV") == "production" {
			problems = append(problems, errors.New("ARCHIVE_DIR is required in production: a disk that persists, where sealed audit packs are kept five years"))
		}
		cfg.ArchiveDir = ".local/archive"
	}
	if cfg.Offline.Enabled = envBool("OFFLINE_LEARNING"); cfg.Offline.Enabled {
		var problem error
		cfg.Offline.Key, problem = offlineKey(os.Getenv("OFFLINE_SIGNING_KEY"), cfg.JWTSigningKey, os.Getenv("APP_ENV") == "production")
		if problem != nil {
			problems = append(problems, problem)
		}
	}
	var keyProblem error
	if cfg.IntegrationsKey, keyProblem = integrationsKey(os.Getenv("INTEGRATIONS_KEY"), cfg.JWTSigningKey, os.Getenv("APP_ENV") == "production"); keyProblem != nil {
		problems = append(problems, keyProblem)
	}
	if cfg.PassportKey, keyProblem = passportKey(os.Getenv("PASSPORT_SIGNING_KEY"), cfg.JWTSigningKey, os.Getenv("APP_ENV") == "production"); keyProblem != nil {
		problems = append(problems, keyProblem)
	}
	if err := errors.Join(problems...); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

// passportKey is the key report cards are signed with: the seed given, or on a development server one made from the
// session signing key. Production without one has none, and publishing waits for it.
func passportKey(seed string, jwtKey []byte, production bool) (ed25519.PrivateKey, error) {
	if seed == "" {
		if production {
			return nil, nil
		}
		sum := sha256.Sum256(append([]byte("maple-learning-passport|"), jwtKey...))
		return ed25519.NewKeyFromSeed(sum[:]), nil
	}
	raw, err := base64.StdEncoding.DecodeString(seed)
	if err != nil || len(raw) != ed25519.SeedSize {
		return nil, errors.New("PASSPORT_SIGNING_KEY must be a 32-byte seed in base64")
	}
	return ed25519.NewKeyFromSeed(raw), nil
}

// integrationsKey is the key integrations' credentials are sealed with: the one given, or on a development server
// one made from the session signing key. Production without one connects nothing until it is set.
func integrationsKey(given string, jwtKey []byte, production bool) ([]byte, error) {
	if given == "" {
		if production {
			return nil, nil
		}
		sum := sha256.Sum256(append([]byte("maple-integrations|"), jwtKey...))
		return sum[:], nil
	}
	raw, err := base64.StdEncoding.DecodeString(given)
	if err != nil || len(raw) != sha256.Size {
		return nil, errors.New("INTEGRATIONS_KEY must be 32 bytes in base64")
	}
	return raw, nil
}

// offlineKey is the key licences are signed with: the seed given, or on a development server one made from
// the session signing key.
func offlineKey(seed string, jwtKey []byte, production bool) (ed25519.PrivateKey, error) {
	if seed == "" {
		if production {
			return nil, errors.New("OFFLINE_SIGNING_KEY is required in production when OFFLINE_LEARNING is on: a 32-byte seed in base64")
		}
		sum := sha256.Sum256(append([]byte("maple-offline-licence|"), jwtKey...))
		return ed25519.NewKeyFromSeed(sum[:]), nil
	}
	raw, err := base64.StdEncoding.DecodeString(seed)
	if err != nil || len(raw) != ed25519.SeedSize {
		return nil, errors.New("OFFLINE_SIGNING_KEY must be a 32-byte seed in base64")
	}
	return ed25519.NewKeyFromSeed(raw), nil
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envBool(key string) bool {
	v, _ := strconv.ParseBool(os.Getenv(key))
	return v
}

func envList(key string) []string {
	var out []string
	for _, part := range strings.Split(os.Getenv(key), ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func envDuration(key string, fallback time.Duration) (time.Duration, error) {
	v := os.Getenv(key)
	if v == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(v)
	if err != nil || d <= 0 {
		return 0, fmt.Errorf("%s must be a positive duration like 15m or 168h", key)
	}
	return d, nil
}

// designSuffix ends the name of every local design database (api/cmd/seed-design builds them).
const designSuffix = "_design"

// designPagesProblems keeps the sample pages to a local design database: never in production, and
// only on a database whose name says it holds design data.
func designPagesProblems(databaseURL, appEnv string) []error {
	var out []error
	if appEnv == "production" {
		out = append(out, errors.New("DESIGN_PAGES can't be on in production: it serves the designs' sample data"))
	}
	if name := databaseName(databaseURL); !strings.HasSuffix(name, designSuffix) {
		out = append(out, fmt.Errorf("DESIGN_PAGES needs the design database (a name ending in %s), not %q", designSuffix, name))
	}
	return out
}

// databaseName is the database a postgres:// address names, or "" when it names none.
func databaseName(databaseURL string) string {
	u, err := url.Parse(databaseURL)
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(u.Path, "/")
}

const (
	// StandInAssistant is the marking assistant that asks no outside service.
	StandInAssistant = "stand-in"
	// ClaudeAssistant is Anthropic's Claude; markassist.NewClaude refuses to start without a key or sign-in.
	ClaudeAssistant = "claude"
)

// assistantProblems refuses a marking assistant Maple does not have, and the stand-in on real learners' work.
func assistantProblems(name, env string) []error {
	switch {
	case name == "", name == ClaudeAssistant:
		return nil
	case name != StandInAssistant:
		return []error{fmt.Errorf("AI_MARKING must be %q, %q or left out", ClaudeAssistant, StandInAssistant)}
	case env == "production":
		return []error{errors.New("AI_MARKING can't be the stand-in in production: it understands nothing it reads")}
	}
	return nil
}

// teamsProblems names the Microsoft Teams settings that are missing when some of them are set.
func teamsProblems(t msteams.Config) []error {
	settings := []struct{ name, value string }{
		{"MS_TENANT_ID", t.TenantID}, {"MS_CLIENT_ID", t.ClientID},
		{"MS_CLIENT_SECRET", t.ClientSecret}, {"MS_TEAMS_ORGANIZER", t.Organizer},
	}
	var missing []string
	for _, s := range settings {
		if s.value == "" {
			missing = append(missing, s.name)
		}
	}
	if len(missing) == 0 || len(missing) == len(settings) {
		return nil
	}
	return []error{fmt.Errorf("Microsoft Teams needs %s too (or none of the MS_ settings)", strings.Join(missing, ", "))}
}
