package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Finance › Financial Integrations (commandCenter.platformFinance.ops):
// seeds connected banks, payment gateways, accounting exports, webhooks, exceptions,
// recent sync log and idempotency references into PostgreSQL. Credentials are masked on write.

type integrationItemSeed struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Type        string `json:"type"`
	Badge       string `json:"badge"`
	Color       string `json:"color"`
	Status      string `json:"status"`
	LastSync    string `json:"lastSync"`
	Today       int    `json:"today"`
	Secret      string `json:"secret"`
	LastRotated string `json:"lastRotated"`
}

type integrationStatsSeed struct {
	SyncedYtd  int64 `json:"syncedYtd"`
	Banks      int   `json:"banks"`
	Gateways   int   `json:"gateways"`
	Exports    int   `json:"exports"`
	Webhooks   int   `json:"webhooks"`
	Exceptions int   `json:"exceptions"`
}

type integrationImportsSeed struct {
	Ok       int `json:"ok"`
	Warnings int `json:"warnings"`
	Failed   int `json:"failed"`
}

type integrationWebhookSeed struct {
	Name    string  `json:"name"`
	Healthy bool    `json:"healthy"`
	Ms      int     `json:"ms"`
	Success float64 `json:"success"`
}

type integrationExceptionSeed struct {
	ID       string   `json:"id"`
	At       string   `json:"at"`
	Source   string   `json:"source"`
	Issue    string   `json:"issue"`
	Status   string   `json:"status"`
	Attempts int      `json:"attempts"`
	Log      []string `json:"log"`
}

type integrationSyncLogSeed struct {
	At          string `json:"at"`
	Integration string `json:"integration"`
	Activity    string `json:"activity"`
	Records     *int   `json:"records"`
}

type integrationsSeed struct {
	integrations []integrationItemSeed
	stats        integrationStatsSeed
	imports      integrationImportsSeed
	webhooks     []integrationWebhookSeed
	exceptions   []integrationExceptionSeed
	syncLog      []integrationSyncLogSeed
}

func maskSeedSecret(secret string) string {
	s := strings.TrimSpace(secret)
	if len(s) <= 4 {
		return "••••••••0000"
	}
	return "••••••••" + s[len(s)-4:]
}

func integrationsFromExport(raw json.RawMessage) (integrationsSeed, error) {
	var o struct {
		Integrations []integrationItemSeed      `json:"integrations"`
		IntStats     integrationStatsSeed       `json:"intStats"`
		Imports      integrationImportsSeed     `json:"imports"`
		Webhooks     []integrationWebhookSeed   `json:"webhooks"`
		Exceptions   []integrationExceptionSeed `json:"exceptions"`
		SyncLog      []integrationSyncLogSeed   `json:"syncLog"`
	}
	if err := json.Unmarshal(raw, &o); err != nil {
		return integrationsSeed{}, fmt.Errorf("read integrations export: %w", err)
	}
	if len(o.Integrations) == 0 {
		return integrationsSeed{}, fmt.Errorf("integrations export has no integrations")
	}
	return integrationsSeed{
		integrations: o.Integrations,
		stats:        o.IntStats,
		imports:      o.Imports,
		webhooks:     o.Webhooks,
		exceptions:   o.Exceptions,
		syncLog:      o.SyncLog,
	}, nil
}

func seedIntegrations(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var cc struct {
		PlatformFinance struct {
			Ops json.RawMessage `json:"ops"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.PlatformFinance.Ops) == 0 {
		return 0, fmt.Errorf("the export has no commandCenter.platformFinance.ops: %v", err)
	}
	seed, err := integrationsFromExport(cc.PlatformFinance.Ops)
	if err != nil {
		return 0, err
	}

	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM maple_integrations`,
			`DELETE FROM maple_integration_webhooks`,
			`DELETE FROM maple_integration_exceptions`,
			`DELETE FROM maple_integration_sync_log`,
			`DELETE FROM maple_integration_seen_refs`,
			`DELETE FROM maple_integration_audit`,
			`DELETE FROM maple_integration_config`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}

		if _, err := tx.Exec(ctx, `
			INSERT INTO maple_integration_config
				(id, synced_ytd, banks_count, gateways_count, exports_count, webhooks_count,
				 exceptions_total, imports_ok, imports_warnings, imports_failed, sync_schedule)
			VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, '15 minutes')`,
			seed.stats.SyncedYtd,
			seed.stats.Banks,
			seed.stats.Gateways,
			seed.stats.Exports,
			seed.stats.Webhooks,
			seed.stats.Exceptions,
			seed.imports.Ok,
			seed.imports.Warnings,
			seed.imports.Failed,
		); err != nil {
			return err
		}

		for i, it := range seed.integrations {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_integrations
					(ref_id, sort_order, name, integration_type, badge, color, status, last_sync, today_count, secret_masked, last_rotated)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
				it.ID, i+1, it.Name, it.Type, it.Badge, it.Color, it.Status, it.LastSync, it.Today, maskSeedSecret(it.Secret), it.LastRotated); err != nil {
				return err
			}
		}

		for i, wh := range seed.webhooks {
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_integration_webhooks (sort_order, name, healthy, response_ms, success_rate)
				VALUES ($1, $2, $3, $4, $5)`, i+1, wh.Name, wh.Healthy, wh.Ms, wh.Success); err != nil {
				return err
			}
		}

		for i, ex := range seed.exceptions {
			logBytes, _ := json.Marshal(ex.Log)
			if len(ex.Log) == 0 {
				logBytes = []byte("[]")
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_integration_exceptions (ref_id, sort_order, raised_at, source, issue, status, attempts, log_entries)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
				ex.ID, i+1, ex.At, ex.Source, ex.Issue, ex.Status, ex.Attempts, string(logBytes)); err != nil {
				return err
			}
		}

		// Insert sync log in reverse order so ORDER BY id DESC returns newest first.
		for i := len(seed.syncLog) - 1; i >= 0; i-- {
			sl := seed.syncLog[i]
			if _, err := tx.Exec(ctx, `
				INSERT INTO maple_integration_sync_log (sort_order, at_label, integration_name, activity, records)
				VALUES ($1, $2, $3, $4, $5)`, i+1, sl.At, sl.Integration, sl.Activity, sl.Records); err != nil {
				return err
			}
		}

		for _, ref := range []string{"mtn:MM-784532", "stanbic:SB-20261031-0099"} {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_integration_seen_refs (provider_ref) VALUES ($1) ON CONFLICT DO NOTHING`, ref); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(seed.integrations), nil
}
