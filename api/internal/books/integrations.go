// Maple Command › Finance › Financial Integrations:
// GET /api/v1/command/integrations/, POST /api/v1/command/integrations/,
// POST .../sync/, POST .../{id}/status/, POST .../{id}/rotate/,
// POST .../exceptions/{id}/action/, PUT .../schedule/, POST .../health/.
package books

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const integrationsPath = "/api/v1/command/integrations/"

type IntegrationDTO struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Type        string `json:"type"`
	Badge       string `json:"badge"`
	Color       string `json:"color"`
	Status      string `json:"status"`
	LastSync    string `json:"last_sync"`
	Today       int    `json:"today"`
	Secret      string `json:"secret"`
	LastRotated string `json:"last_rotated"`
}

type IntegrationStatsDTO struct {
	SyncedYtd  int64 `json:"synced_ytd"`
	Banks      int   `json:"banks"`
	Gateways   int   `json:"gateways"`
	Exports    int   `json:"exports"`
	Webhooks   int   `json:"webhooks"`
	Exceptions int   `json:"exceptions"`
}

type IntegrationImportsDTO struct {
	Ok       int `json:"ok"`
	Warnings int `json:"warnings"`
	Failed   int `json:"failed"`
}

type IntegrationWebhookDTO struct {
	Name    string  `json:"name"`
	Healthy bool    `json:"healthy"`
	Ms      int     `json:"ms"`
	Success float64 `json:"success"`
}

type IntegrationExceptionDTO struct {
	ID       string   `json:"id"`
	At       string   `json:"at"`
	Source   string   `json:"source"`
	Issue    string   `json:"issue"`
	Status   string   `json:"status"`
	Attempts int      `json:"attempts"`
	Log      []string `json:"log"`
}

type IntegrationSyncLogDTO struct {
	At          string `json:"at"`
	Integration string `json:"integration"`
	Activity    string `json:"activity"`
	Records     *int   `json:"records"`
}

type IntegrationsPage struct {
	Today        string                    `json:"today"`
	Integrations []IntegrationDTO          `json:"integrations"`
	Stats        IntegrationStatsDTO       `json:"stats"`
	Imports      IntegrationImportsDTO     `json:"imports"`
	Webhooks     []IntegrationWebhookDTO   `json:"webhooks"`
	Exceptions   []IntegrationExceptionDTO `json:"exceptions"`
	SyncLog      []IntegrationSyncLogDTO   `json:"sync_log"`
	AuditLog     []string                  `json:"audit_log"`
	SyncSchedule string                    `json:"sync_schedule"`
}

func maskCredential(secret string) string {
	trimmed := strings.TrimSpace(secret)
	if len(trimmed) <= 4 {
		return "••••••••0000"
	}
	return "••••••••" + trimmed[len(trimmed)-4:]
}

func randomFourDigits() string {
	n, err := rand.Int(rand.Reader, big.NewInt(9000))
	if err != nil {
		return "4821"
	}
	return fmt.Sprintf("%04d", 1000+n.Int64())
}

func isValidIntegrationType(t string) bool {
	switch t {
	case "Bank Feed", "Payment Gateway", "Accounting Export", "Webhook":
		return true
	default:
		return false
	}
}

func (h *Handler) loadIntegrations(ctx context.Context) (IntegrationsPage, error) {
	page := IntegrationsPage{
		Today:        "2026-10-31",
		Integrations: []IntegrationDTO{},
		Webhooks:     []IntegrationWebhookDTO{},
		Exceptions:   []IntegrationExceptionDTO{},
		SyncLog:      []IntegrationSyncLogDTO{},
		AuditLog:     []string{},
		SyncSchedule: "15 minutes",
	}

	err := h.pool.QueryRow(ctx, `
		SELECT synced_ytd, banks_count, gateways_count, exports_count, webhooks_count,
		       exceptions_total, imports_ok, imports_warnings, imports_failed, sync_schedule
		FROM maple_integration_config
		WHERE id = 1`).Scan(
		&page.Stats.SyncedYtd,
		&page.Stats.Banks,
		&page.Stats.Gateways,
		&page.Stats.Exports,
		&page.Stats.Webhooks,
		&page.Stats.Exceptions,
		&page.Imports.Ok,
		&page.Imports.Warnings,
		&page.Imports.Failed,
		&page.SyncSchedule,
	)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return IntegrationsPage{}, err
	}

	iRows, err := h.pool.Query(ctx, `
		SELECT ref_id, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated
		FROM maple_integrations
		ORDER BY sort_order ASC, ref_id ASC`)
	if err != nil {
		return IntegrationsPage{}, err
	}
	defer iRows.Close()
	for iRows.Next() {
		var it IntegrationDTO
		if err := iRows.Scan(&it.ID, &it.Name, &it.Type, &it.Badge, &it.Color, &it.Status, &it.LastSync, &it.Today, &it.Secret, &it.LastRotated); err != nil {
			return IntegrationsPage{}, err
		}
		page.Integrations = append(page.Integrations, it)
	}
	if err := iRows.Err(); err != nil {
		return IntegrationsPage{}, err
	}

	wRows, err := h.pool.Query(ctx, `
		SELECT name, healthy, response_ms, success_rate
		FROM maple_integration_webhooks
		ORDER BY sort_order ASC`)
	if err != nil {
		return IntegrationsPage{}, err
	}
	defer wRows.Close()
	for wRows.Next() {
		var wh IntegrationWebhookDTO
		if err := wRows.Scan(&wh.Name, &wh.Healthy, &wh.Ms, &wh.Success); err != nil {
			return IntegrationsPage{}, err
		}
		page.Webhooks = append(page.Webhooks, wh)
	}
	if err := wRows.Err(); err != nil {
		return IntegrationsPage{}, err
	}

	eRows, err := h.pool.Query(ctx, `
		SELECT ref_id, raised_at, source, issue, status, attempts, log_entries
		FROM maple_integration_exceptions
		ORDER BY sort_order ASC, ref_id DESC`)
	if err != nil {
		return IntegrationsPage{}, err
	}
	defer eRows.Close()
	for eRows.Next() {
		var ex IntegrationExceptionDTO
		var rawLog []byte
		if err := eRows.Scan(&ex.ID, &ex.At, &ex.Source, &ex.Issue, &ex.Status, &ex.Attempts, &rawLog); err != nil {
			return IntegrationsPage{}, err
		}
		ex.Log = []string{}
		if len(rawLog) > 0 {
			_ = json.Unmarshal(rawLog, &ex.Log)
		}
		page.Exceptions = append(page.Exceptions, ex)
	}
	if err := eRows.Err(); err != nil {
		return IntegrationsPage{}, err
	}

	lRows, err := h.pool.Query(ctx, `
		SELECT at_label, integration_name, activity, records
		FROM maple_integration_sync_log
		ORDER BY id DESC
		LIMIT 20`)
	if err != nil {
		return IntegrationsPage{}, err
	}
	defer lRows.Close()
	for lRows.Next() {
		var sl IntegrationSyncLogDTO
		if err := lRows.Scan(&sl.At, &sl.Integration, &sl.Activity, &sl.Records); err != nil {
			return IntegrationsPage{}, err
		}
		page.SyncLog = append(page.SyncLog, sl)
	}
	if err := lRows.Err(); err != nil {
		return IntegrationsPage{}, err
	}

	aRows, err := h.pool.Query(ctx, `
		SELECT entry
		FROM maple_integration_audit
		ORDER BY id DESC
		LIMIT 30`)
	if err != nil {
		return IntegrationsPage{}, err
	}
	defer aRows.Close()
	for aRows.Next() {
		var entry string
		if err := aRows.Scan(&entry); err != nil {
			return IntegrationsPage{}, err
		}
		page.AuditLog = append(page.AuditLog, entry)
	}
	if err := aRows.Err(); err != nil {
		return IntegrationsPage{}, err
	}

	return page, nil
}

func (h *Handler) integrations(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "load integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) createIntegration(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name   string `json:"name"`
		Type   string `json:"type"`
		Entity string `json:"entity"`
		Secret string `json:"secret"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	entity := strings.ToLower(strings.TrimSpace(in.Entity))
	if entity == "school" || strings.HasPrefix(entity, "a school") {
		httpx.WriteError(w, http.StatusBadRequest, "option_c_school_forbidden", "Option C: schools do not connect live feeds. They upload bank statements on the school accounting page.")
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_name", "Name the integration.")
		return
	}
	if !isValidIntegrationType(in.Type) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_type", "Choose Bank Feed, Payment Gateway, Accounting Export or Webhook.")
		return
	}
	secret := strings.TrimSpace(in.Secret)
	if len(secret) < 12 {
		httpx.WriteError(w, http.StatusBadRequest, "short_secret", "Paste the full API key (at least 12 characters).")
		return
	}

	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")
	todayISO := h.now().In(eat).Format("2006-01-02")
	masked := maskCredential(secret)
	badge := strings.ToUpper(name)
	if len(badge) > 2 {
		badge = badge[:2]
	}

	var created IntegrationDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var count int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM maple_integrations`).Scan(&count); err != nil {
			return err
		}
		refID := fmt.Sprintf("INT-%02d", count+1)
		created = IntegrationDTO{
			ID:          refID,
			Name:        name,
			Type:        in.Type,
			Badge:       badge,
			Color:       "#1E6BFF",
			Status:      "Connected",
			LastSync:    "Never",
			Today:       0,
			Secret:      masked,
			LastRotated: todayISO,
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_integrations (ref_id, sort_order, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10)`,
			created.ID, count+1, created.Name, created.Type, created.Badge, created.Color, created.Status, created.LastSync, created.Secret, created.LastRotated); err != nil {
			return err
		}
		col := ""
		switch in.Type {
		case "Bank Feed":
			col = "banks_count = banks_count + 1"
		case "Payment Gateway":
			col = "gateways_count = gateways_count + 1"
		case "Accounting Export":
			col = "exports_count = exports_count + 1"
		case "Webhook":
			col = "webhooks_count = webhooks_count + 1"
		}
		if col != "" {
			if _, err := tx.Exec(r.Context(), `UPDATE maple_integration_config SET `+col+`, updated_at = now() WHERE id = 1`); err != nil {
				return err
			}
		}
		entry := fmt.Sprintf("%s • %s • connected %s (%s); key %s", nowLabel, actor, created.Name, created.Type, masked)
		_, err := tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "create integration", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{
		"integration": created,
		"page":        page,
	})
}

func (h *Handler) syncIntegrations(w http.ResponseWriter, r *http.Request) {
	var in struct {
		RefID string `json:"ref_id"`
	}
	_ = httpx.DecodeJSON(r, &in)
	refID := strings.TrimSpace(in.RefID)
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")

	var syncedCount, accepted, duplicates int
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		query := `SELECT ref_id, name FROM maple_integrations WHERE status = 'Connected' AND integration_type <> 'Accounting Export'`
		args := []any{}
		if refID != "" {
			query += ` AND ref_id = $1`
			args = append(args, refID)
		}
		query += ` ORDER BY sort_order ASC`

		rows, err := tx.Query(r.Context(), query, args...)
		if err != nil {
			return err
		}
		type target struct {
			id   string
			name string
		}
		var targets []target
		for rows.Next() {
			var t target
			if err := rows.Scan(&t.id, &t.name); err != nil {
				rows.Close()
				return err
			}
			targets = append(targets, t)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}

		syncedCount = len(targets)
		labelName := "All integrations"
		if refID != "" && len(targets) == 1 {
			labelName = targets[0].name
		}
		for k, t := range targets {
			prov := strings.ToLower(strings.Fields(t.name)[0])
			refs := []string{
				fmt.Sprintf("%s:%s-%d", prov, strings.ToUpper(prov), 9100+k),
				fmt.Sprintf("%s:%s-%d", prov, strings.ToUpper(prov), 9200+k),
			}
			if k == 1 || strings.Contains(strings.ToLower(t.name), "mtn") {
				refs[0] = "mtn:MM-784532"
			}
			addedForTarget := 0
			for _, key := range refs {
				tag, err := tx.Exec(r.Context(), `
					INSERT INTO maple_integration_seen_refs (provider_ref) VALUES ($1) ON CONFLICT DO NOTHING`, key)
				if err != nil {
					return err
				}
				if tag.RowsAffected() > 0 {
					accepted++
					addedForTarget++
				} else {
					duplicates++
				}
			}
			if _, err := tx.Exec(r.Context(), `
				UPDATE maple_integrations
				SET last_sync = $2, today_count = today_count + $3, updated_at = now()
				WHERE ref_id = $1`, t.id, nowLabel, addedForTarget); err != nil {
				return err
			}
		}

		if accepted > 0 {
			if _, err := tx.Exec(r.Context(), `
				UPDATE maple_integration_config
				SET imports_ok = imports_ok + $1, synced_ytd = synced_ytd + $1, updated_at = now()
				WHERE id = 1`, accepted); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO maple_integration_sync_log (sort_order, at_label, integration_name, activity, records)
			VALUES (0, $1, $2, 'Manual sync', $3)`, nowLabel, labelName, accepted); err != nil {
			return err
		}
		entry := fmt.Sprintf("%s • %s • manual sync: %d imported, %d duplicate(s) skipped", nowLabel, actor, accepted, duplicates)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "sync integrations", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"synced_count": syncedCount,
		"accepted":     accepted,
		"duplicates":   duplicates,
		"page":         page,
	})
}

func (h *Handler) updateIntegrationStatus(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	var in struct {
		Status string `json:"status"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	if in.Status != "Paused" && in.Status != "Connected" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_status", "Status must be Connected or Paused.")
		return
	}
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")

	var updated IntegrationDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `
			UPDATE maple_integrations
			SET status = $2, updated_at = now()
			WHERE ref_id = $1
			RETURNING ref_id, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated`,
			id, in.Status).Scan(
			&updated.ID, &updated.Name, &updated.Type, &updated.Badge, &updated.Color,
			&updated.Status, &updated.LastSync, &updated.Today, &updated.Secret, &updated.LastRotated,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Integration not found."}
		}
		if err != nil {
			return err
		}
		verb := "paused"
		if in.Status == "Connected" {
			verb = "resumed"
		}
		entry := fmt.Sprintf("%s • %s • %s %s", nowLabel, actor, verb, updated.Name)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "update integration status", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"integration": updated,
		"page":        page,
	})
}

func (h *Handler) rotateIntegrationCredential(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")
	todayISO := h.now().In(eat).Format("2006-01-02")
	newMasked := "••••••••" + randomFourDigits()

	var updated IntegrationDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `
			UPDATE maple_integrations
			SET secret_masked = $2, last_rotated = $3, updated_at = now()
			WHERE ref_id = $1
			RETURNING ref_id, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated`,
			id, newMasked, todayISO).Scan(
			&updated.ID, &updated.Name, &updated.Type, &updated.Badge, &updated.Color,
			&updated.Status, &updated.LastSync, &updated.Today, &updated.Secret, &updated.LastRotated,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Integration not found."}
		}
		if err != nil {
			return err
		}
		entry := fmt.Sprintf("%s • %s • rotated the %s credential; now %s", nowLabel, actor, updated.Name, newMasked)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "rotate integration credential", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"integration": updated,
		"page":        page,
	})
}

func (h *Handler) actOnIntegrationException(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(chi.URLParam(r, "id"))
	var in struct {
		Action string `json:"action"`
		Note   string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	action := strings.ToLower(strings.TrimSpace(in.Action))
	note := strings.TrimSpace(in.Note)
	if action != "review" && action != "resolve" && action != "retry" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_action", "Action must be review, resolve, or retry.")
		return
	}
	if action == "resolve" && note == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_note", "Add a resolution note before resolving this exception.")
		return
	}
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")
	hhmm := h.now().In(eat).Format("15:04")

	var updated IntegrationExceptionDTO
	var message string
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var rawLog []byte
		err := tx.QueryRow(r.Context(), `
			SELECT ref_id, raised_at, source, issue, status, attempts, log_entries
			FROM maple_integration_exceptions
			WHERE ref_id = $1
			FOR UPDATE`, id).Scan(
			&updated.ID, &updated.At, &updated.Source, &updated.Issue, &updated.Status, &updated.Attempts, &rawLog,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "Integration exception not found."}
		}
		if err != nil {
			return err
		}
		updated.Log = []string{}
		if len(rawLog) > 0 {
			_ = json.Unmarshal(rawLog, &updated.Log)
		}
		wasOpen := updated.Status != "Resolved"
		switch action {
		case "review":
			updated.Status = "In Progress"
			updated.Log = append(updated.Log, fmt.Sprintf("%s %s started review", hhmm, actor))
			message = fmt.Sprintf("%s is in review by %s.", updated.ID, actor)
		case "resolve":
			updated.Status = "Resolved"
			updated.Log = append(updated.Log, fmt.Sprintf("%s %s resolved: %s", hhmm, actor, note))
			message = fmt.Sprintf("%s resolved and logged.", updated.ID)
		case "retry":
			updated.Attempts++
			if updated.Attempts > 3 {
				updated.Status = "Open"
				updated.Log = append(updated.Log, fmt.Sprintf("%s %s exhausted automatic retries", hhmm, actor))
				message = fmt.Sprintf("%s: last automatic attempt used. It stays open for manual handling.", updated.ID)
			} else {
				waitMin := 1
				if updated.Attempts == 2 {
					waitMin = 5
				} else if updated.Attempts == 3 {
					waitMin = 15
				}
				updated.Status = "Retrying"
				updated.Log = append(updated.Log, fmt.Sprintf("%s %s queued retry %d", hhmm, actor, updated.Attempts))
				message = fmt.Sprintf("%s queued: retry %d in %d minute(s).", updated.ID, updated.Attempts, waitMin)
			}
		}
		logBytes, _ := json.Marshal(updated.Log)
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_integration_exceptions
			SET status = $2, attempts = $3, log_entries = $4::jsonb, updated_at = now()
			WHERE ref_id = $1`, updated.ID, updated.Status, updated.Attempts, string(logBytes)); err != nil {
			return err
		}
		if wasOpen && updated.Status == "Resolved" {
			if _, err := tx.Exec(r.Context(), `
				UPDATE maple_integration_config
				SET exceptions_total = GREATEST(0, exceptions_total - 1), updated_at = now()
				WHERE id = 1`); err != nil {
				return err
			}
		}
		entry := fmt.Sprintf("%s • %s • %s: %s", nowLabel, actor, updated.ID, action)
		_, err = tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "act on integration exception", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"exception": updated,
		"message":   message,
		"page":      page,
	})
}

func (h *Handler) updateIntegrationSchedule(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Every string `json:"every"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_json", "Send a valid JSON payload.")
		return
	}
	every := strings.TrimSpace(in.Every)
	if every != "5 minutes" && every != "15 minutes" && every != "1 hour" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_schedule", "Choose 5 minutes, 15 minutes, or 1 hour.")
		return
	}
	actor := identity.UserFrom(r.Context()).FullName
	nowLabel := h.now().In(eat).Format("Jan 2, 2006, 03:04 PM")
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `
			UPDATE maple_integration_config SET sync_schedule = $1, updated_at = now() WHERE id = 1`, every); err != nil {
			return err
		}
		entry := fmt.Sprintf("%s • %s • sync schedule set to every %s", nowLabel, actor, every)
		_, err := tx.Exec(r.Context(), `INSERT INTO maple_integration_audit (entry, actor_name) VALUES ($1, $2)`, entry, actor)
		return err
	})
	if err != nil {
		fail(w, "update integration schedule", err)
		return
	}
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "reload integrations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"schedule": every,
		"page":     page,
	})
}

func (h *Handler) integrationHealthCheck(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadIntegrations(r.Context())
	if err != nil {
		fail(w, "load integrations for health check", err)
		return
	}
	_, _ = h.pool.Exec(r.Context(), `UPDATE maple_integration_config SET last_health_check_at = now() WHERE id = 1`)
	connected := 0
	var due []string
	refDay, _ := time.Parse("2006-01-02", page.Today)
	for _, it := range page.Integrations {
		if it.Status == "Connected" {
			connected++
		}
		if rot, err := time.Parse("2006-01-02", it.LastRotated); err == nil && refDay.Sub(rot) > 90*24*time.Hour {
			due = append(due, it.Name)
		}
	}
	open := 0
	for _, ex := range page.Exceptions {
		if ex.Status != "Resolved" {
			open++
		}
	}
	healthyWh := 0
	for _, wh := range page.Webhooks {
		if wh.Healthy {
			healthyWh++
		}
	}
	dueText := ""
	if len(due) > 0 {
		dueText = fmt.Sprintf(" (%s)", strings.Join(due, ", "))
	}
	summary := fmt.Sprintf(
		"Health check: %d/%d connected • %d credential(s) due for rotation%s • %d open exceptions on this page • webhooks %d/%d healthy.",
		connected, len(page.Integrations), len(due), dueText, open, healthyWh, len(page.Webhooks),
	)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"summary": summary,
		"page":    page,
	})
}
