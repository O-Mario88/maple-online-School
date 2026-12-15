package main

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"

	"github.com/jackc/pgx/v5/pgxpool"
)

// School Admin Complete Suite (all remaining School Admin modules + Onboarding):
// uploads every referenced design image into site_assets under school/*,
// rewrites {"$asset": "..."} references to "/api/v1/site/assets/school/<basename>",
// and stores each module's normalized payload into school_admin_workspace_modules.

var schoolAdminModuleKeys = []struct {
	dbKey     string
	exportKey string
}{
	{"attendance", "attendance"},
	{"timetable", "timetable"},
	{"report_cards", "reportCards"},
	{"library", "library"},
	{"ledger", "ledger"},
	{"accounting", "accounting"},
	{"admissions", "admissionsHub"},
	{"growth", "schoolGrowth"},
	{"profile", "schoolProfile"},
	{"subscription", "subscription"},
}

// rewriteSchoolAssets recursively walks decoded JSON, collects every {"$asset": relPath}
// and replaces that object with the served URL path "/api/v1/site/assets/school/<basename>".
func rewriteSchoolAssets(v any, collected map[string]struct{}) any {
	switch x := v.(type) {
	case map[string]any:
		if rel, ok := x["$asset"].(string); ok && len(x) == 1 {
			if rel != "" {
				collected[rel] = struct{}{}
				return "/api/v1/site/assets/school/" + filepath.Base(rel)
			}
			return ""
		}
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[k] = rewriteSchoolAssets(val, collected)
		}
		return out
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = rewriteSchoolAssets(item, collected)
		}
		return out
	default:
		return v
	}
}

func seedSchoolAdminSuite(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot string) (int, int, error) {
	saRaw, ok := exported.Pages["schoolAdmin"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no schoolAdmin page")
	}
	var sa map[string]any
	if err := json.Unmarshal(saRaw, &sa); err != nil {
		return 0, 0, fmt.Errorf("parse schoolAdmin: %w", err)
	}

	var portalRoot struct {
		School struct {
			Onboarding any `json:"onboarding"`
		} `json:"school"`
	}
	if pRaw, ok := exported.Pages["portal"]; ok {
		_ = json.Unmarshal(pRaw, &portalRoot)
	}

	var instID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM institutions_institution ORDER BY id LIMIT 1`).Scan(&instID); err != nil {
		return 0, 0, fmt.Errorf("find primary institution: %w", err)
	}

	assets := map[string]struct{}{}
	// Also collect shared metadata from schoolAdmin (me, ROLE_TONE, SUBJECT_TONE, campuses, terms, years, planCards, planVersions, comparison).
	sharedMeta := map[string]any{}
	for _, k := range []string{"me", "ROLE_TONE", "SUBJECT_TONE", "campuses", "terms", "years", "planCards", "planVersions", "comparison", "institutionPricing", "books", "admissionsHub", "schoolGrowth"} {
		if val, exists := sa[k]; exists {
			sharedMeta[k] = rewriteSchoolAssets(val, assets)
		}
	}

	modulePayloads := map[string]any{}
	for _, m := range schoolAdminModuleKeys {
		section, exists := sa[m.exportKey]
		if !exists {
			return 0, 0, fmt.Errorf("schoolAdmin export missing %q", m.exportKey)
		}
		rewritten := rewriteSchoolAssets(section, assets)
		wrapper := map[string]any{
			"section": rewritten,
			"shared":  sharedMeta,
		}
		modulePayloads[m.dbKey] = wrapper
	}
	if portalRoot.School.Onboarding != nil {
		modulePayloads["onboarding"] = map[string]any{
			"section": rewriteSchoolAssets(portalRoot.School.Onboarding, assets),
			"shared":  sharedMeta,
		}
	}

	// Upload all discovered assets into site_assets under school/<basename>.
	for rel := range assets {
		if err := upsertSiteAssetUnder(ctx, pool, appRoot, "school", rel); err != nil {
			return 0, 0, err
		}
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	for modKey, payload := range modulePayloads {
		rawBytes, err := json.Marshal(payload)
		if err != nil {
			return 0, 0, fmt.Errorf("marshal module %s: %w", modKey, err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_admin_workspace_modules (institution_id, module_key, payload_json, updated_at)
			VALUES ($1, $2, $3, NOW())
			ON CONFLICT (institution_id, module_key) DO UPDATE SET
				payload_json = EXCLUDED.payload_json,
				updated_at = NOW()`,
			instID, modKey, rawBytes,
		); err != nil {
			return 0, 0, fmt.Errorf("store module %s: %w", modKey, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}
	return len(modulePayloads), len(assets), nil
}
