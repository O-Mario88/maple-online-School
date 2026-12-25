package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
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

type parentSubjectSeed struct {
	Subject string `json:"subject"`
	Score   int    `json:"score"`
	Delta   int    `json:"delta"`
	Tone    string `json:"tone"`
	Icon    string `json:"icon"`
}

type parentHomeworkSeed struct {
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Subject string `json:"subject"`
	Due     string `json:"due"`
	Date    string `json:"date"`
	Status  string `json:"status"`
	Tone    string `json:"tone"`
	Icon    string `json:"icon"`
}

type parentGradeSeed struct {
	Assessment string `json:"assessment"`
	Title      string `json:"title"`
	Topic      string `json:"topic"`
	Subject    string `json:"subject"`
	Score      int    `json:"score"`
	Grade      string `json:"grade"`
	Date       string `json:"date"`
	Tone       string `json:"tone"`
	Icon       string `json:"icon"`
}

type parentTeacherNoteSeed struct {
	Teacher  string   `json:"teacher"`
	Role     string   `json:"role"`
	Avatar   assetRef `json:"avatar"`
	Duration string   `json:"duration"`
	Text     string   `json:"text"`
	Date     string   `json:"date"`
}

type parentFeedbackSeed struct {
	Title    string   `json:"title"`
	Topic    string   `json:"topic"`
	Status   string   `json:"status"`
	Score    string   `json:"score"`
	Date     string   `json:"date"`
	Duration string   `json:"duration"`
	Text     string   `json:"text"`
	Paper    assetRef `json:"paper"`
}

type parentReportCardSeed struct {
	Title  string `json:"title"`
	Year   string `json:"year"`
	Status string `json:"status"`
	Date   string `json:"date"`
}

type parentPastReportSeed struct {
	Term string `json:"term"`
	Size string `json:"size"`
}

type parentPortalSeed struct {
	Me struct {
		Name   string   `json:"name"`
		Mode   string   `json:"mode"`
		Avatar assetRef `json:"avatar"`
	} `json:"me"`
	Children  []parentChildSeed `json:"children"`
	Term      string            `json:"term"`
	Academics struct {
		Subjects     []parentSubjectSeed     `json:"subjects"`
		Homework     []parentHomeworkSeed    `json:"homework"`
		Grades       []parentGradeSeed       `json:"grades"`
		TeacherNotes []parentTeacherNoteSeed `json:"teacherNotes"`
		Feedback     parentFeedbackSeed      `json:"feedback"`
		ReportCard   parentReportCardSeed    `json:"reportCard"`
		PastReports  []parentPastReportSeed  `json:"pastReports"`
	} `json:"academics"`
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

		// Seed academic records for each child. Daniel receives the exact approved mock figures;
		// Grace and Samuel receive deterministic child-specific variations so switching children in the
		// live portal visibly reflects each learner's own progress and records.
		scoreOffset := 0
		if ch.ID == "grace" {
			scoreOffset = 4
		} else if ch.ID == "samuel" {
			scoreOffset = -5
		}
		if err := seedChildAcademics(ctx, tx, parentID, ch.ID, term, data, scoreOffset); err != nil {
			return 0, fmt.Errorf("seed academics for %s: %w", ch.ID, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return len(data.Children), nil
}

func seedChildAcademics(ctx context.Context, tx pgx.Tx, parentID int64, childKey, term string, data parentPortalSeed, offset int) error {
	clamp := func(v int) int {
		if v < 40 {
			return 40
		}
		if v > 98 {
			return 98
		}
		return v
	}

	for i, s := range data.Academics.Subjects {
		score := clamp(s.Score + offset)
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_child_subject_scores (
				parent_user_id, child_key, term_label, subject, score, delta, tone, icon, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (parent_user_id, child_key, term_label, subject) DO UPDATE SET
				score = EXCLUDED.score, delta = EXCLUDED.delta, tone = EXCLUDED.tone, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order`,
			parentID, childKey, term, s.Subject, score, s.Delta, s.Tone, s.Icon, i+1,
		); err != nil {
			return err
		}
	}

	for i, h := range data.Academics.Homework {
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_child_homework (
				parent_user_id, child_key, term_label, title, topic, subject, due_label, date_label, status, tone, icon, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (parent_user_id, child_key, term_label, title) DO UPDATE SET
				topic = EXCLUDED.topic, subject = EXCLUDED.subject, due_label = EXCLUDED.due_label,
				date_label = EXCLUDED.date_label, status = EXCLUDED.status, tone = EXCLUDED.tone,
				icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order`,
			parentID, childKey, term, h.Title, h.Topic, h.Subject, h.Due, h.Date, h.Status, h.Tone, h.Icon, i+1,
		); err != nil {
			return err
		}
	}

	fb := data.Academics.Feedback
	for i, g := range data.Academics.Grades {
		score := clamp(g.Score + offset)
		featured := i == 0 || g.Assessment == fb.Title
		fbStatus, fbDur, fbText, fbPaper := "Graded", "", "", ""
		if featured {
			fbStatus = fb.Status
			fbDur = fb.Duration
			fbText = fb.Text
			fbPaper = parentAssetKey(fb.Paper)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_child_grades (
				parent_user_id, child_key, term_label, assessment, title, topic, subject,
				score, grade, date_label, tone, icon,
				feedback_status, feedback_duration, feedback_text, feedback_paper_asset, is_featured_feedback, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
			ON CONFLICT (parent_user_id, child_key, term_label, assessment) DO UPDATE SET
				title = EXCLUDED.title, topic = EXCLUDED.topic, subject = EXCLUDED.subject,
				score = EXCLUDED.score, grade = EXCLUDED.grade, date_label = EXCLUDED.date_label,
				tone = EXCLUDED.tone, icon = EXCLUDED.icon,
				feedback_status = EXCLUDED.feedback_status, feedback_duration = EXCLUDED.feedback_duration,
				feedback_text = EXCLUDED.feedback_text, feedback_paper_asset = EXCLUDED.feedback_paper_asset,
				is_featured_feedback = EXCLUDED.is_featured_feedback, sort_order = EXCLUDED.sort_order`,
			parentID, childKey, term, g.Assessment, g.Title, g.Topic, g.Subject,
			score, g.Grade, g.Date, g.Tone, g.Icon,
			fbStatus, fbDur, fbText, fbPaper, featured, i+1,
		); err != nil {
			return err
		}
	}

	for i, n := range data.Academics.TeacherNotes {
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_child_teacher_notes (
				parent_user_id, child_key, term_label, teacher_name, teacher_role, avatar_asset, duration, body, date_label, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			ON CONFLICT (parent_user_id, child_key, term_label, teacher_name, date_label) DO UPDATE SET
				teacher_role = EXCLUDED.teacher_role, avatar_asset = EXCLUDED.avatar_asset,
				duration = EXCLUDED.duration, body = EXCLUDED.body, sort_order = EXCLUDED.sort_order`,
			parentID, childKey, term, n.Teacher, n.Role, parentAssetKey(n.Avatar), n.Duration, n.Text, n.Date, i+1,
		); err != nil {
			return err
		}
	}

	rc := data.Academics.ReportCard
	if _, err := tx.Exec(ctx, `
		INSERT INTO parent_child_report_cards (
			parent_user_id, child_key, term_label, title, academic_year, status, published_date, file_size, is_current, sort_order
		) VALUES ($1, $2, $3, $4, $5, $6, $7, '2.0 MB', TRUE, 1)
		ON CONFLICT (parent_user_id, child_key, term_label, title) DO UPDATE SET
			academic_year = EXCLUDED.academic_year, status = EXCLUDED.status,
			published_date = EXCLUDED.published_date, is_current = TRUE, sort_order = 1`,
		parentID, childKey, term, rc.Title, rc.Year, rc.Status, rc.Date,
	); err != nil {
		return err
	}

	for i, pr := range data.Academics.PastReports {
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_child_report_cards (
				parent_user_id, child_key, term_label, title, academic_year, status, published_date, file_size, is_current, sort_order
			) VALUES ($1, $2, $3, $4, '', 'Published', '', $5, FALSE, $6)
			ON CONFLICT (parent_user_id, child_key, term_label, title) DO UPDATE SET
				file_size = EXCLUDED.file_size, is_current = FALSE, sort_order = EXCLUDED.sort_order`,
			parentID, childKey, pr.Term, pr.Term, pr.Size, i+2,
		); err != nil {
			return err
		}
	}

	return nil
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
	for _, n := range d.Academics.TeacherNotes {
		add(n.Avatar)
	}
	add(d.Academics.Feedback.Paper)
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
