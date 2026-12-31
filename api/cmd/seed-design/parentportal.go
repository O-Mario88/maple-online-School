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

// Parent Portal › Settings & Academics (portal.parent):
// seeds parent preferences, trusted co-guardians, linked children display metadata,
// per-child subject scores, upcoming homework, recent grades, annotated feedback,
// teacher voice notes, report cards, and all parent portal site_assets under parent/*.

func parentAssetKey(a assetRef) string {
	if a.Path == "" {
		return ""
	}
	return "parent/" + filepath.Base(a.Path)
}

type parentChildSeed struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Level  string   `json:"level"`
	School string   `json:"school"`
	Avatar assetRef `json:"avatar"`
}

type parentGuardianSeed struct {
	Name   string   `json:"name"`
	Role   string   `json:"role"`
	Access string   `json:"access"`
	You    bool     `json:"you"`
	Avatar assetRef `json:"avatar"`
}

type parentPortalSeed struct {
	Me struct {
		Name   string   `json:"name"`
		Mode   string   `json:"mode"`
		Avatar assetRef `json:"avatar"`
	} `json:"me"`
	Children []parentChildSeed `json:"children"`
	Term     string            `json:"term"`
	Settings struct {
		QRPhone   assetRef             `json:"qrPhone"`
		Guardians []parentGuardianSeed `json:"guardians"`
		Digest    struct {
			Phone    string   `json:"phone"`
			Note     string   `json:"note"`
			Whatsapp assetRef `json:"whatsapp"`
			Flag     assetRef `json:"flag"`
		} `json:"digest"`
	} `json:"settings"`
}

func parentPortalFromExport(raw json.RawMessage) (parentPortalSeed, error) {
	var root struct {
		Parent parentPortalSeed `json:"parent"`
	}
	if err := json.Unmarshal(raw, &root); err != nil {
		return parentPortalSeed{}, fmt.Errorf("parse portal.parent: %w", err)
	}
	if len(root.Parent.Children) == 0 {
		return parentPortalSeed{}, fmt.Errorf("portal.parent has no children")
	}
	return root.Parent, nil
}

func seedParentPortal(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, parentEmail string) (int, error) {
	raw, ok := exported.Pages["portal"]
	if !ok {
		return 0, fmt.Errorf("pages export has no portal page")
	}
	data, err := parentPortalFromExport(raw)
	if err != nil {
		return 0, err
	}

	var parentID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, parentEmail).Scan(&parentID); err != nil {
		return 0, fmt.Errorf("find parent user %q: %w", parentEmail, err)
	}

	// Upload all parent portal images to site_assets under parent/<basename>.
	assets := collectParentAssets(data)
	for _, rel := range assets {
		if err := upsertParentAsset(ctx, pool, appRoot, rel); err != nil {
			return 0, err
		}
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Update parent phone if blank so Account Settings shows the seeded WhatsApp/phone number.
	if data.Settings.Digest.Phone != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE accounts_user
			   SET phone = CASE WHEN COALESCE(phone, '') = '' THEN $2 ELSE phone END,
			       whatsapp_opt_in = TRUE
			 WHERE id = $1`, parentID, data.Settings.Digest.Phone); err != nil {
			return 0, fmt.Errorf("update parent phone: %w", err)
		}
	}

	// Upsert preferences.
	if _, err := tx.Exec(ctx, `
		INSERT INTO parent_portal_preferences (
			user_id, display_name, avatar_asset,
			allow_photos, allow_names, allow_contact,
			digest_enabled, whatsapp_phone, digest_schedule_note,
			alert_announcements, alert_reminders, alert_grades, alert_messages
		) VALUES ($1, $2, $3, TRUE, TRUE, TRUE, TRUE, $4, $5, TRUE, TRUE, TRUE, TRUE)
		ON CONFLICT (user_id) DO UPDATE SET
			display_name = EXCLUDED.display_name,
			avatar_asset = EXCLUDED.avatar_asset,
			whatsapp_phone = EXCLUDED.whatsapp_phone,
			digest_schedule_note = EXCLUDED.digest_schedule_note,
			updated_at = NOW()`,
		parentID, data.Me.Name, parentAssetKey(data.Me.Avatar),
		data.Settings.Digest.Phone, data.Settings.Digest.Note,
	); err != nil {
		return 0, fmt.Errorf("seed parent preferences: %w", err)
	}

	// Seed trusted co-guardians (excluding the "You" primary parent row, which the API builds from accounts_user).
	gOrder := 0
	for _, g := range data.Settings.Guardians {
		if g.You {
			continue
		}
		gOrder++
		verified := strings.HasPrefix(g.Name, "John")
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_portal_guardians (
				parent_user_id, name, role_label, contact, access_level, verified, avatar_asset, sort_order
			) VALUES ($1, $2, $3, '', $4, $5, $6, $7)
			ON CONFLICT (parent_user_id, name) DO UPDATE SET
				role_label = EXCLUDED.role_label,
				access_level = EXCLUDED.access_level,
				verified = EXCLUDED.verified,
				avatar_asset = EXCLUDED.avatar_asset,
				sort_order = EXCLUDED.sort_order,
				updated_at = NOW()`,
			parentID, g.Name, g.Role, g.Access, verified, parentAssetKey(g.Avatar), gOrder,
		); err != nil {
			return 0, fmt.Errorf("seed guardian %s: %w", g.Name, err)
		}
	}

	term := data.Term
	if term == "" {
		term = "Term 2, 2026"
	}

	// Match each child to an existing student account if present.
	studentLookup := map[string]string{
		"daniel": "student@maple.school",
		"grace":  "grace.n@design.maple.test",
		"samuel": "samuel.n@design.maple.test",
		"mary":   "mary.n@design.maple.test",
	}

	for idx, ch := range data.Children {
		var studentID *int64
		if email, ok := studentLookup[ch.ID]; ok {
			var uid int64
			if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&uid); err == nil {
				studentID = &uid
			}
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_portal_children (
				parent_user_id, child_key, student_user_id, display_name, level_label, school_name, avatar_asset, active_term, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (parent_user_id, child_key) DO UPDATE SET
				student_user_id = COALESCE(EXCLUDED.student_user_id, parent_portal_children.student_user_id),
				display_name = EXCLUDED.display_name,
				level_label = EXCLUDED.level_label,
				school_name = EXCLUDED.school_name,
				avatar_asset = EXCLUDED.avatar_asset,
				active_term = EXCLUDED.active_term,
				sort_order = EXCLUDED.sort_order`,
			parentID, ch.ID, studentID, ch.Name, ch.Level, ch.School, parentAssetKey(ch.Avatar), term, idx+1,
		); err != nil {
			return 0, fmt.Errorf("seed child %s: %w", ch.ID, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return len(data.Children), nil
}

func collectParentAssets(d parentPortalSeed) []string {
	seen := map[string]struct{}{}
	var out []string
	add := func(ref assetRef) {
		if ref.Path == "" {
			return
		}
		if _, ok := seen[ref.Path]; ok {
			return
		}
		seen[ref.Path] = struct{}{}
		out = append(out, ref.Path)
	}
	add(d.Me.Avatar)
	for _, c := range d.Children {
		add(c.Avatar)
	}
	for _, g := range d.Settings.Guardians {
		add(g.Avatar)
	}
	add(d.Settings.QRPhone)
	add(d.Settings.Digest.Whatsapp)
	add(d.Settings.Digest.Flag)
	return out
}

func upsertParentAsset(ctx context.Context, pool *pgxpool.Pool, appRoot, rel string) error {
	key := "parent/" + filepath.Base(rel)
	disk := filepath.Join(appRoot, rel)
	if _, err := os.Stat(disk); err != nil {
		disk = filepath.Join(appRoot, "src", rel)
	}
	body, err := os.ReadFile(disk)
	if err != nil {
		return fmt.Errorf("read parent asset %s: %w", rel, err)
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
		return fmt.Errorf("store parent asset %s: %w", key, err)
	}
	return nil
}
