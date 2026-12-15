package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

var learnerModuleKeys = []struct {
	dbKey     string
	exportKey string
}{
	{"assignment_work", "assignmentWork"},
	{"assignment_feedback", "assignmentFeedback"},
	{"passport", "passport"},
	{"projects", "projectsPage"},
	{"shorts", "shorts"},
	{"squads", "squadRoom"},
}

func rewriteLearnerAssets(v any, collected map[string]struct{}) any {
	switch x := v.(type) {
	case map[string]any:
		if rel, ok := x["$asset"].(string); ok && len(x) == 1 {
			if rel != "" {
				collected[rel] = struct{}{}
				return "/api/v1/site/assets/learner/" + filepath.Base(rel)
			}
			return ""
		}
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[k] = rewriteLearnerAssets(val, collected)
		}
		return out
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = rewriteLearnerAssets(item, collected)
		}
		return out
	default:
		return v
	}
}

func seedLearnerSuite(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, learnerEmail string) (int, int, error) {
	lRaw, ok := exported.Pages["learner"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no learner page")
	}
	var learnerMap map[string]any
	if err := json.Unmarshal(lRaw, &learnerMap); err != nil {
		return 0, 0, fmt.Errorf("parse learner export: %w", err)
	}
	var learnerID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learnerID); err != nil {
		return 0, 0, fmt.Errorf("find learner %s: %w", learnerEmail, err)
	}

	assets := map[string]struct{}{}
	avatarStr := ""
	if dash, ok := learnerMap["dashboard"].(map[string]any); ok {
		if av, exists := dash["avatar"]; exists {
			if s, ok := rewriteLearnerAssets(av, assets).(string); ok {
				avatarStr = s
			}
		}
	}
	var homeVal any
	if lh, exists := learnerMap["learnerHome"]; exists {
		homeVal = rewriteLearnerAssets(lh, assets)
	}

	count := 0
	for _, m := range learnerModuleKeys {
		rawSec, exists := learnerMap[m.exportKey]
		if !exists {
			continue
		}
		rewritten := rewriteLearnerAssets(rawSec, assets)
		sectionObj := rewritten
		if m.dbKey == "shorts" {
			sectionObj = map[string]any{"shorts": rewritten}
		}
		payload, err := json.Marshal(map[string]any{
			"avatar":  avatarStr,
			"home":    homeVal,
			"section": sectionObj,
		})
		if err != nil {
			return 0, 0, err
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO learner_workspace_modules (learner_user_id, module_key, payload_json, updated_at)
			VALUES ($1, $2, $3, now())
			ON CONFLICT (learner_user_id, module_key)
			DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()`,
			learnerID, m.dbKey, payload); err != nil {
			return 0, 0, fmt.Errorf("upsert learner module %s: %w", m.dbKey, err)
		}
		count++
	}

	uploaded := 0
	if appRoot != "" {
		for rel := range assets {
			clean := strings.TrimPrefix(rel, "@/")
			data, err := os.ReadFile(filepath.Join(appRoot, clean))
			if err != nil {
				data, err = os.ReadFile(filepath.Join(appRoot, "src", clean))
			}
			if err != nil {
				continue
			}
			base := filepath.Base(clean)
			ct := "image/png"
			low := strings.ToLower(base)
			if strings.HasSuffix(low, ".jpg") || strings.HasSuffix(low, ".jpeg") {
				ct = "image/jpeg"
			} else if strings.HasSuffix(low, ".webp") {
				ct = "image/webp"
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO site_assets (key, content_type, bytes)
				VALUES ($1, $2, $3)
				ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
				"learner/"+base, ct, data); err != nil {
				return 0, 0, fmt.Errorf("store learner asset %s: %w", base, err)
			}
			uploaded++
		}
	}
	return count, uploaded, nil
}
