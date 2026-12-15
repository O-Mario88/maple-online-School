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

// School Admin › Settings (schoolAdmin.settings):
// seeds school profile/system/plan settings, staff users & roles, role permissions matrix,
// immutable tenant audit log entries, and staff avatar images under site_assets school/*.

type schoolStaffSeed struct {
	N      int       `json:"n"`
	Name   string    `json:"name"`
	Email  string    `json:"email"`
	Role   string    `json:"role"`
	Status string    `json:"status"`
	Last   string    `json:"last"`
	Avatar *assetRef `json:"avatar"`
}

type schoolPlanSeed struct {
	Name     string   `json:"name"`
	Until    string   `json:"until"`
	Price    string   `json:"price"`
	Students int      `json:"students"`
	Limit    int      `json:"limit"`
	Features []string `json:"features"`
	Next     string   `json:"next"`
	Amount   string   `json:"amount"`
	Method   string   `json:"method"`
}

type schoolLogSeed struct {
	N      int    `json:"n"`
	When   string `json:"when"`
	User   string `json:"user"`
	Action string `json:"action"`
	Detail string `json:"detail"`
	IP     string `json:"ip"`
}

type schoolSettingsSeed struct {
	Users           []schoolStaffSeed   `json:"users"`
	Roles           []string            `json:"roles"`
	PermissionAreas []string            `json:"permissionAreas"`
	Permissions     map[string][][2]any `json:"permissions"`
	Plan            schoolPlanSeed      `json:"plan"`
	Log             []schoolLogSeed     `json:"log"`
}

func schoolAssetKey(a *assetRef) string {
	if a == nil || a.Path == "" {
		return ""
	}
	return "school/" + filepath.Base(a.Path)
}

func schoolSettingsFromExport(raw json.RawMessage) (schoolSettingsSeed, error) {
	var root struct {
		Settings schoolSettingsSeed `json:"settings"`
	}
	if err := json.Unmarshal(raw, &root); err != nil {
		return schoolSettingsSeed{}, fmt.Errorf("parse schoolAdmin.settings: %w", err)
	}
	if len(root.Settings.Users) == 0 {
		return schoolSettingsSeed{}, fmt.Errorf("schoolAdmin.settings has no users")
	}
	return root.Settings, nil
}

func seedSchoolSettings(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot string) (int, int, error) {
	raw, ok := exported.Pages["schoolAdmin"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no schoolAdmin page")
	}
	data, err := schoolSettingsFromExport(raw)
	if err != nil {
		return 0, 0, err
	}

	var instID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM institutions_institution ORDER BY id LIMIT 1`).Scan(&instID); err != nil {
		return 0, 0, fmt.Errorf("find primary institution: %w", err)
	}

	// Upload staff avatars to site_assets under school/*.
	seen := map[string]struct{}{}
	for _, u := range data.Users {
		if u.Avatar == nil || u.Avatar.Path == "" {
			continue
		}
		if _, ok := seen[u.Avatar.Path]; ok {
			continue
		}
		seen[u.Avatar.Path] = struct{}{}
		if err := upsertSiteAssetUnder(ctx, pool, appRoot, "school", u.Avatar.Path); err != nil {
			return 0, 0, err
		}
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	featuresJSON, _ := json.Marshal(data.Plan.Features)
	if _, err := tx.Exec(ctx, `
		INSERT INTO school_settings_profile (
			institution_id, school_name, curriculum_label, address,
			time_zone, languages, data_retention,
			plan_name, plan_until, plan_price, plan_students, plan_limit, plan_features_json,
			billing_next_date, billing_amount, payment_method,
			extra_users_brought_forward, extra_pending_brought_forward, updated_at
		) VALUES (
			$1, 'Kampala Hill School', 'UNEB (Uganda National Curriculum)', 'Plot 12, Kampala Road, Kampala',
			'East Africa Time (UTC+3)', 'English, Luganda', '7 years (Uganda Data Protection Act)',
			$2, $3, $4, $5, $6, $7,
			$8, $9, $10,
			18, 3, NOW()
		)
		ON CONFLICT (institution_id) DO UPDATE SET
			plan_name = EXCLUDED.plan_name,
			plan_until = EXCLUDED.plan_until,
			plan_price = EXCLUDED.plan_price,
			plan_students = EXCLUDED.plan_students,
			plan_limit = EXCLUDED.plan_limit,
			plan_features_json = EXCLUDED.plan_features_json,
			billing_next_date = EXCLUDED.billing_next_date,
			billing_amount = EXCLUDED.billing_amount,
			payment_method = EXCLUDED.payment_method,
			updated_at = NOW()`,
		instID, data.Plan.Name, data.Plan.Until, data.Plan.Price,
		data.Plan.Students, data.Plan.Limit, featuresJSON,
		data.Plan.Next, data.Plan.Amount, data.Plan.Method,
	); err != nil {
		return 0, 0, fmt.Errorf("seed school settings profile: %w", err)
	}

	// Seed staff directory.
	for idx, u := range data.Users {
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_staff_directory (institution_id, name, email, role_name, status, last_active, avatar_asset, sort_order)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (institution_id, email) DO UPDATE SET
				name = EXCLUDED.name,
				role_name = EXCLUDED.role_name,
				status = EXCLUDED.status,
				last_active = EXCLUDED.last_active,
				avatar_asset = EXCLUDED.avatar_asset,
				sort_order = EXCLUDED.sort_order,
				updated_at = NOW()`,
			instID, u.Name, u.Email, u.Role, u.Status, u.Last, schoolAssetKey(u.Avatar), idx+1,
		); err != nil {
			return 0, 0, fmt.Errorf("seed staff %s: %w", u.Email, err)
		}
	}

	// Seed permissions matrix for every role (starting from the approved baseline permissions).
	for _, role := range data.Roles {
		for area, pairs := range data.Permissions {
			for pIdx, pair := range pairs {
				label, _ := pair[0].(string)
				allowed, _ := pair[1].(bool)
				if label == "" {
					continue
				}
				// Principal has full access by default; other roles inherit baseline switches.
				if role == "Principal" {
					allowed = true
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO school_role_permissions (institution_id, role_name, area, label, allowed, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6)
					ON CONFLICT (institution_id, role_name, area, label) DO UPDATE SET
						allowed = EXCLUDED.allowed, sort_order = EXCLUDED.sort_order, updated_at = NOW()`,
					instID, role, area, label, allowed, pIdx+1,
				); err != nil {
					return 0, 0, fmt.Errorf("seed permission %s/%s/%s: %w", role, area, label, err)
				}
			}
		}
	}

	// Seed baseline audit log idempotently (clear & re-seed only if seeding fresh design DB).
	if _, err := tx.Exec(ctx, `DELETE FROM school_audit_log WHERE institution_id = $1`, instID); err != nil {
		return 0, 0, err
	}
	// Insert in reverse order so ORDER BY id DESC matches the reference order (entry 1 at top).
	for i := len(data.Log) - 1; i >= 0; i-- {
		l := data.Log[i]
		if _, err := tx.Exec(ctx, `
			INSERT INTO school_audit_log (institution_id, when_label, actor_name, action, detail, ip_address)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			instID, l.When, l.User, l.Action, l.Detail, l.IP,
		); err != nil {
			return 0, 0, fmt.Errorf("seed audit log: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}
	return len(data.Users), len(data.Log), nil
}

func upsertSiteAssetUnder(ctx context.Context, pool *pgxpool.Pool, appRoot, prefix, rel string) error {
	key := prefix + "/" + filepath.Base(rel)
	disk := filepath.Join(appRoot, rel)
	if _, err := os.Stat(disk); err != nil {
		disk = filepath.Join(appRoot, "src", rel)
	}
	body, err := os.ReadFile(disk)
	if err != nil {
		return fmt.Errorf("read school asset %s: %w", rel, err)
	}
	mime := "image/png"
	if strings.HasSuffix(strings.ToLower(rel), ".jpg") || strings.HasSuffix(strings.ToLower(rel), ".jpeg") {
		mime = "image/jpeg"
	}
	_, err = pool.Exec(ctx, `
		INSERT INTO site_assets (key, content_type, bytes)
		VALUES ($1, $2, $3)
		ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes`,
		key, mime, body,
	)
	if err != nil {
		return fmt.Errorf("store school asset %s: %w", key, err)
	}
	return nil
}
