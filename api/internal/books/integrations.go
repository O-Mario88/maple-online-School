package books

// Maple Command › Finance › Financial Integrations: the banks, payment gateways and accounting exports Maple's
// corporate books are connected to (schools upload statements instead: Option C, hybrid accounting), each one's
// masked credential, status, last sync and today's deliveries; today's imports and thirty days of webhook health from
// the provider deliveries counted in maple_integration_traffic; the exceptions failed deliveries raise; the sync log,
// the sync schedule and the audit trail. Syncing an integration imports the ledger entries its provider posted since
// its last sync; syncing them all also batches the days' provider money for Settlements.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

const (
	integrationsPath = "/api/v1/command/integrations/"
	integrationsPage = "integrations"
	// healthDays is how far back the webhook health looks; an event is healthy at this success rate or better.
	healthDays       = 30
	healthyRate      = 0.99
	maxRetryAttempts = 5
	listedRows       = 20
	auditRows        = 50
	defaultSchedule  = "15 minutes"
	maxIntegrationNm = 60
	maxNote          = 200
)

// DeliveryOutcome is how a provider's delivery went: imported, imported with a warning, or failed.
type DeliveryOutcome string

const (
	DeliveryOK      DeliveryOutcome = "ok"
	DeliveryWarning DeliveryOutcome = "warning"
	DeliveryFailed  DeliveryOutcome = "failed"
)

var (
	integrationKinds = []string{"Bank Feed", "Payment Gateway", "Accounting Export", "Webhook"}
	syncSchedules    = []string{"15 minutes", "5 minutes", "1 hour"}
)

type integration struct {
	ID          string     `json:"id"`
	Name        string     `json:"name"`
	Kind        string     `json:"kind"`
	Status      string     `json:"status"`
	Credential  string     `json:"credential"`
	LastRotated string     `json:"last_rotated"`
	LastSync    *time.Time `json:"last_sync"`
	Today       int64      `json:"today"`
}

type integrationException struct {
	ID       string    `json:"id"`
	At       time.Time `json:"at"`
	Source   string    `json:"source"`
	Issue    string    `json:"issue"`
	Status   string    `json:"status"`
	Attempts int       `json:"attempts"`
	Log      []string  `json:"log"`
}

type webhookHealth struct {
	Name    string  `json:"name"`
	Healthy bool    `json:"healthy"`
	Ms      int64   `json:"ms"`
	Success float64 `json:"success"`
}

type syncRun struct {
	At          time.Time `json:"at"`
	Integration string    `json:"integration"`
	Activity    string    `json:"activity"`
	Records     *int64    `json:"records"`
}

type auditLine struct {
	At   time.Time `json:"at"`
	By   string    `json:"by"`
	Line string    `json:"line"`
}

type importCounts struct {
	OK       int64 `json:"ok"`
	Warnings int64 `json:"warnings"`
	Failed   int64 `json:"failed"`
}

func (h *Handler) mountIntegrations(r chi.Router) {
	r.Get(integrationsPath, h.integrationsPage)
	r.Post(integrationsPath, h.addIntegration)
	r.Post(integrationsPath+"sync/", h.syncAllIntegrations)
	r.Post(integrationsPath+"schedule/", h.setSyncSchedule)
	r.Post(integrationsPath+"{code}/action/", h.integrationAction)
	r.Post(integrationsPath+"exceptions/{code}/", h.integrationExceptionAction)
}

// RecordDelivery counts one provider delivery for today and, when it failed for a reason, raises an exception. It
// never fails the delivery it records: a problem is logged.
func (h *Handler) RecordDelivery(ctx context.Context, source, event string, outcome DeliveryOutcome, ms int64, issue string) {
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO maple_integration_traffic (day, source, event, outcome, deliveries, total_ms) VALUES ($1, $2, $3, $4, 1, $5)
			ON CONFLICT (day, source, event, outcome) DO UPDATE SET deliveries = maple_integration_traffic.deliveries + 1,
				total_ms = maple_integration_traffic.total_ms + EXCLUDED.total_ms`, h.today(), source, event, string(outcome), max(ms, 0))
		if err != nil || outcome != DeliveryFailed || issue == "" {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO maple_integration_exceptions (source, issue) VALUES ($1, $2)`, source, clip(issue, maxNote))
		return err
	})
	if err != nil {
		slog.Error("books: record a provider delivery", "source", source, "event", event, "err", err)
	}
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func (h *Handler) integrationsPage(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"as_of": h.today().Format(time.DateOnly)}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return readIntegrationsPage(r.Context(), tx, h.today(), out)
	})
	if err != nil {
		fail(w, "read the integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func readIntegrationsPage(ctx context.Context, tx pgx.Tx, today time.Time, out map[string]any) error {
	list, err := integrationsOf(ctx, tx, today)
	if err != nil {
		return err
	}
	out["integrations"] = list
	var imports importCounts
	if err := tx.QueryRow(ctx, `SELECT COALESCE(sum(deliveries) FILTER (WHERE outcome = 'ok'), 0)::bigint,
			COALESCE(sum(deliveries) FILTER (WHERE outcome = 'warning'), 0)::bigint, COALESCE(sum(deliveries) FILTER (WHERE outcome = 'failed'), 0)::bigint
		FROM maple_integration_traffic WHERE day = $1`, today).Scan(&imports.OK, &imports.Warnings, &imports.Failed); err != nil {
		return fmt.Errorf("today's imports: %w", err)
	}
	out["imports"] = imports
	if out["webhooks"], err = webhooksOf(ctx, tx, today); err != nil {
		return err
	}
	if out["exceptions"], out["open_exceptions"], err = exceptionsOf(ctx, tx); err != nil {
		return err
	}
	if out["sync_log"], err = syncLogOf(ctx, tx); err != nil {
		return err
	}
	if out["audit"], err = auditOf(ctx, tx); err != nil {
		return err
	}
	if out["schedule"], err = scheduleOf(ctx, tx); err != nil {
		return err
	}
	if out["synced_ytd"], err = syncedThisYear(ctx, tx, today); err != nil {
		return err
	}
	out["synced_last_year"], err = syncedLastYearToDate(ctx, tx, today)
	return err
}

func integrationsOf(ctx context.Context, tx pgx.Tx, today time.Time) ([]integration, error) {
	rows, err := tx.Query(ctx, `SELECT i.code, i.name, i.kind, i.status, i.secret_hint, to_char(i.last_rotated, 'YYYY-MM-DD'), i.last_sync_at,
			COALESCE((SELECT sum(t.deliveries) FROM maple_integration_traffic t WHERE t.source = i.name AND t.day = $1 AND t.outcome <> 'failed'), 0)::bigint
		FROM maple_integrations i ORDER BY i.id`, today)
	if err != nil {
		return nil, fmt.Errorf("the integrations: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (i integration, err error) {
		err = r.Scan(&i.ID, &i.Name, &i.Kind, &i.Status, &i.Credential, &i.LastRotated, &i.LastSync, &i.Today)
		return
	})
}

func webhooksOf(ctx context.Context, tx pgx.Tx, today time.Time) ([]webhookHealth, error) {
	rows, err := tx.Query(ctx, `SELECT event, sum(deliveries)::bigint, COALESCE(sum(deliveries) FILTER (WHERE outcome <> 'failed'), 0)::bigint, sum(total_ms)::bigint
		FROM maple_integration_traffic WHERE day > $1::date - $2::int GROUP BY event ORDER BY min(source), event`, today, healthDays)
	if err != nil {
		return nil, fmt.Errorf("the webhook health: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (w webhookHealth, err error) {
		var total, good, ms int64
		if err = r.Scan(&w.Name, &total, &good, &ms); err != nil || total == 0 {
			return
		}
		w.Success = float64(good) / float64(total)
		w.Ms, w.Healthy = ms/total, w.Success >= healthyRate
		return
	})
}

func exceptionsOf(ctx context.Context, tx pgx.Tx) ([]integrationException, int, error) {
	rows, err := tx.Query(ctx, `SELECT code, raised_at, source, issue, status, attempts, log FROM maple_integration_exceptions
		ORDER BY status = 'Resolved', raised_at DESC, id DESC LIMIT $1`, listedRows)
	if err != nil {
		return nil, 0, fmt.Errorf("the exceptions: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (e integrationException, err error) {
		err = r.Scan(&e.ID, &e.At, &e.Source, &e.Issue, &e.Status, &e.Attempts, &e.Log)
		return
	})
	if err != nil {
		return nil, 0, err
	}
	var open int
	err = tx.QueryRow(ctx, `SELECT count(*) FROM maple_integration_exceptions WHERE status <> 'Resolved'`).Scan(&open)
	return list, open, err
}

func syncLogOf(ctx context.Context, tx pgx.Tx) ([]syncRun, error) {
	rows, err := tx.Query(ctx, `SELECT at, integration, activity, records FROM maple_integration_syncs ORDER BY at DESC, id DESC LIMIT $1`, listedRows)
	if err != nil {
		return nil, fmt.Errorf("the sync log: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (s syncRun, err error) {
		err = r.Scan(&s.At, &s.Integration, &s.Activity, &s.Records)
		return
	})
}

func auditOf(ctx context.Context, tx pgx.Tx) ([]auditLine, error) {
	rows, err := tx.Query(ctx, `SELECT a.at, COALESCE(NULLIF(u.full_name, ''), u.email, 'Maple'), a.line
		FROM maple_integration_audit a LEFT JOIN accounts_user u ON u.id = a.by ORDER BY a.at DESC, a.id DESC LIMIT $1`, auditRows)
	if err != nil {
		return nil, fmt.Errorf("the audit trail: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (a auditLine, err error) {
		err = r.Scan(&a.At, &a.By, &a.Line)
		return
	})
}

func scheduleOf(ctx context.Context, tx pgx.Tx) (string, error) {
	var every string
	err := tx.QueryRow(ctx, `SELECT value FROM maple_integration_settings WHERE key = 'sync_every'`).Scan(&every)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultSchedule, nil
	}
	return every, err
}

// syncedThisYear is the deliveries imported since 1 January, with the year's figure brought forward from before the
// records (page "integrations", measure "synced", period the year).
func syncedThisYear(ctx context.Context, tx pgx.Tx, today time.Time) (int64, error) {
	jan1 := time.Date(today.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT sum(deliveries) FROM maple_integration_traffic WHERE day >= $1 AND outcome <> 'failed'), 0)::bigint
		+ COALESCE((SELECT sum(amount) FROM maple_brought_forward WHERE page = $2 AND measure = 'synced' AND period = $3), 0)::bigint`,
		jan1, integrationsPage, today.Format("2006")).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("the year's syncs: %w", err)
	}
	return n, nil
}

// syncedLastYearToDate is last year's deliveries from 1 January to the same day, with the figure brought forward
// from before the records (page "integrations", measure "synced_to_date", period last year). The YTD tile's change
// compares this year's syncs with it.
func syncedLastYearToDate(ctx context.Context, tx pgx.Tx, today time.Time) (int64, error) {
	sameDay := today.AddDate(-1, 0, 0)
	jan1 := time.Date(sameDay.Year(), time.January, 1, 0, 0, 0, 0, time.UTC)
	var n int64
	err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT sum(deliveries) FROM maple_integration_traffic WHERE day >= $1 AND day <= $2 AND outcome <> 'failed'), 0)::bigint
		+ COALESCE((SELECT sum(amount) FROM maple_brought_forward WHERE page = $3 AND measure = 'synced_to_date' AND period = $4), 0)::bigint`,
		jan1, sameDay, integrationsPage, sameDay.Format("2006")).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("last year's syncs: %w", err)
	}
	return n, nil
}

func note(ctx context.Context, tx pgx.Tx, by int64, line string) error {
	_, err := tx.Exec(ctx, `INSERT INTO maple_integration_audit (by, line) VALUES ($1, $2)`, by, clip(line, 300))
	return err
}

type newIntegration struct {
	Name   string `json:"name"`
	Kind   string `json:"kind"`
	Books  string `json:"books"`
	Secret string `json:"secret"`
}

func (in newIntegration) problem() string {
	switch {
	case in.Books != "corporate":
		return "Option C: schools don't connect live feeds. They upload bank statements on the school accounting page."
	case strings.TrimSpace(in.Name) == "" || len([]rune(strings.TrimSpace(in.Name))) > maxIntegrationNm:
		return "Name the integration."
	case !contains(integrationKinds, in.Kind):
		return "Choose a bank feed, payment gateway, accounting export or webhook."
	case len(strings.TrimSpace(in.Secret)) < minSecretLength || len(in.Secret) > maxSecretLength:
		return "Paste the full API key (at least 12 characters)."
	}
	return ""
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func (h *Handler) addIntegration(w http.ResponseWriter, r *http.Request) {
	var in newIntegration
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the name, kind, books and key.")
		return
	}
	if p := in.problem(); p != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", p)
		return
	}
	name, secret := strings.TrimSpace(in.Name), strings.TrimSpace(in.Secret)
	sealed, err := h.seal(secret)
	if err != nil {
		fail(w, "seal a credential", err)
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `INSERT INTO maple_integrations (name, kind, secret_cipher, secret_hint, last_rotated, created_by)
			VALUES ($1, $2, $3, $4, $5, $6)`, name, in.Kind, sealed, maskSecret(secret), h.today(), me)
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return refused{http.StatusConflict, "exists", name + " is already connected."}
		}
		if err != nil {
			return err
		}
		return note(r.Context(), tx, me, fmt.Sprintf("connected %s (%s); key %s", name, in.Kind, maskSecret(secret)))
	})
	if err != nil {
		fail(w, "connect an integration", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]string{"name": name})
}

func (h *Handler) setSyncSchedule(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Every string `json:"every"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !contains(syncSchedules, in.Every) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Sync every 15 minutes, 5 minutes or 1 hour.")
		return
	}
	me := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO maple_integration_settings (key, value) VALUES ('sync_every', $1)
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, in.Every); err != nil {
			return err
		}
		return note(r.Context(), tx, me, "sync schedule set to every "+in.Every)
	})
	if err != nil {
		fail(w, "set the sync schedule", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"schedule": in.Every})
}

// importedSince counts what an integration brought into the ledger since its last sync: a gateway's provider
// entries, a bank feed's entries on the operating bank. An accounting export imports nothing.
func importedSince(ctx context.Context, tx pgx.Tx, i integration) (*int64, error) {
	var n int64
	var err error
	switch i.Kind {
	case "Payment Gateway", "Webhook":
		err = tx.QueryRow(ctx, `SELECT count(*) FROM journal_entries WHERE metadata->>$1 = $2 AND ($3::timestamptz IS NULL OR posted_at > $3)`,
			ledger.MetaProvider, i.Name, i.LastSync).Scan(&n)
	case "Bank Feed":
		err = tx.QueryRow(ctx, `SELECT count(DISTINCT e.id) FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id
			WHERE l.account_code = $1 AND ($2::timestamptz IS NULL OR e.posted_at > $2)`, ledger.OperatingBank, i.LastSync).Scan(&n)
	default:
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("what %s imported: %w", i.Name, err)
	}
	return &n, nil
}

var syncActivity = map[string]string{
	"Payment Gateway": "Payment transactions imported", "Webhook": "Payment transactions imported",
	"Bank Feed": "Bank transactions imported", "Accounting Export": "GL export completed",
}

// syncOne imports what the integration brought since its last sync and logs the run.
func syncOne(ctx context.Context, tx pgx.Tx, i integration) (*int64, error) {
	n, err := importedSince(ctx, tx, i)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE maple_integrations SET last_sync_at = clock_timestamp() WHERE code = $1`, i.ID); err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `INSERT INTO maple_integration_syncs (integration, activity, records) VALUES ($1, $2, $3)`, i.Name, syncActivity[i.Kind], n)
	return n, err
}
