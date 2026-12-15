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

var teacherModuleKeys = []struct {
	dbKey     string
	exportKey string
}{
	{"attendance", "attendanceRegister"},
	{"course_editor", "courseBuilder"},
	{"host", "teacherHost"},
	{"library", "teacherLibrary"},
	{"studio", "studioNew"},
	{"verification", "verificationKyc"},
	{"shorts", "clips"},
}

func rewriteTeacherAssets(v any, collected map[string]struct{}) any {
	switch x := v.(type) {
	case map[string]any:
		if rel, ok := x["$asset"].(string); ok && len(x) == 1 {
			if rel != "" {
				collected[rel] = struct{}{}
				return "/api/v1/site/assets/teacher/" + filepath.Base(rel)
			}
			return ""
		}
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[k] = rewriteTeacherAssets(val, collected)
		}
		return out
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = rewriteTeacherAssets(item, collected)
		}
		return out
	default:
		return v
	}
}

func seedTeacherSuite(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, teacherEmail string) (int, int, error) {
	tRaw, ok := exported.Pages["teacher"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no teacher page")
	}
	var teacherMap map[string]any
	if err := json.Unmarshal(tRaw, &teacherMap); err != nil {
		return 0, 0, fmt.Errorf("parse teacher export: %w", err)
	}
	var teacherID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
		return 0, 0, fmt.Errorf("find teacher %s: %w", teacherEmail, err)
	}

	assets := map[string]struct{}{}
	var meVal any
	if home, ok := teacherMap["teacherHome"].(map[string]any); ok {
		if m, exists := home["me"]; exists {
			meVal = rewriteTeacherAssets(m, assets)
		}
	}

	count := 0
	for _, m := range teacherModuleKeys {
		rawSec, exists := teacherMap[m.exportKey]
		if !exists {
			continue
		}
		rewritten := rewriteTeacherAssets(rawSec, assets)
		sectionObj := rewritten
		if m.dbKey == "shorts" {
			sectionObj = map[string]any{"clips": rewritten}
			// Also populate normalized teacher_shorts_clips table.
			if list, ok := rewritten.([]any); ok {
				for _, item := range list {
					if clip, ok := item.(map[string]any); ok {
						idStr := fmt.Sprint(clip["id"])
						title := fmt.Sprint(clip["title"])
						src := fmt.Sprint(clip["source"])
						moment := fmt.Sprint(clip["moment"])
						_, _ = pool.Exec(ctx, `
							INSERT INTO teacher_shorts_clips (teacher_user_id, clip_ref, title, source_label, moment_label, status)
							VALUES ($1, $2, $3, $4, $5, 'suggested')
							ON CONFLICT (teacher_user_id, clip_ref) DO UPDATE SET
							    title = EXCLUDED.title, source_label = EXCLUDED.source_label, moment_label = EXCLUDED.moment_label`,
							teacherID, idStr, title, src, moment)
					}
				}
			}
		}
		payload, err := json.Marshal(map[string]any{
			"me":      meVal,
			"section": sectionObj,
		})
		if err != nil {
			return 0, 0, err
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO teacher_workspace_modules (teacher_user_id, module_key, payload_json, updated_at)
			VALUES ($1, $2, $3, now())
			ON CONFLICT (teacher_user_id, module_key)
			DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()`,
			teacherID, m.dbKey, payload); err != nil {
			return 0, 0, fmt.Errorf("upsert teacher module %s: %w", m.dbKey, err)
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
				"teacher/"+base, ct, data); err != nil {
				return 0, 0, fmt.Errorf("store teacher asset %s: %w", base, err)
			}
			uploaded++
		}
	}
	return count, uploaded, nil
}
