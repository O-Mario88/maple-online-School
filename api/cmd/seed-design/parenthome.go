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

// Parent Portal › Home Dashboard (family.parentHome):
// seeds linked child dashboard profiles + cross-school claimable child profile,
// and uploads all dashboard images into site_assets under parent-home/*.

func parentHomeAssetKey(a assetRef) string {
	if a.Path == "" {
		return ""
	}
	return "parent-home/" + filepath.Base(a.Path)
}

type phSubjectSeed struct {
	ID      string `json:"id"`
	Subject string `json:"subject"`
	Score   string `json:"score"`
	Delta   string `json:"delta"`
	Color   string `json:"color"`
	Bg      string `json:"bg"`
	Icon    string `json:"icon"`
}

type phActivitySeed struct {
	ID         string `json:"id"`
	Dow        string `json:"dow"`
	Date       string `json:"date"`
	Title      string `json:"title"`
	Time       string `json:"time"`
	DotColor   string `json:"dotColor"`
	RightIcon  string `json:"rightIcon"`
	RightColor string `json:"rightColor"`
	RightBg    string `json:"rightBg"`
	Href       string `json:"href"`
}

type phRecentWorkSeed struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Subject   string `json:"subject"`
	Status    string `json:"status"`
	Score     string `json:"score"`
	IconColor string `json:"iconColor"`
	IconBg    string `json:"iconBg"`
	Href      string `json:"href"`
}

type phAchievementSeed struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Sub   string `json:"sub"`
	Icon  string `json:"icon"`
	Color string `json:"color"`
	Bg    string `json:"bg"`
}

type phContinueReadingSeed struct {
	Title        string   `json:"title"`
	Meta         string   `json:"meta"`
	Progress     float64  `json:"progress"`
	PercentLabel string   `json:"percentLabel"`
	Thumb        assetRef `json:"thumb"`
}

type phCompletedReadingSeed struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	Meta  string   `json:"meta"`
	Thumb assetRef `json:"thumb"`
}

type phChildProfileSeed struct {
	ID                string          `json:"id"`
	TabName           string          `json:"tabName"`
	TabGrade          string          `json:"tabGrade"`
	FirstName         string          `json:"firstName"`
	FullName          string          `json:"fullName"`
	Grade             string          `json:"grade"`
	School            string          `json:"school"`
	GradeAndSchool    string          `json:"gradeAndSchool"`
	ClaimSource       string          `json:"claimSource"`
	ClaimToken        string          `json:"claimToken"`
	AdmissionNo       string          `json:"admissionNo"`
	Avatar            assetRef        `json:"avatar"`
	HeroPhoto         assetRef        `json:"heroPhoto"`
	StatusBadge       string          `json:"statusBadge"`
	WeekSummaryTitle  string          `json:"weekSummaryTitle"`
	WeekSummaryBody   string          `json:"weekSummaryBody"`
	OverallCompletion int             `json:"overallCompletion"`
	AchievementsCount int             `json:"achievementsCount"`
	WeeklyDelta       string          `json:"weeklyDelta"`
	Subjects          []phSubjectSeed `json:"subjects"`
	TeacherMessage    struct {
		Heading     string   `json:"heading"`
		TeacherName string   `json:"teacherName"`
		TeacherRole string   `json:"teacherRole"`
		Avatar      assetRef `json:"avatar"`
		Duration    string   `json:"duration"`
		Quote       string   `json:"quote"`
	} `json:"teacherMessage"`
	UpcomingActivities []phActivitySeed    `json:"upcomingActivities"`
	RecentWork         []phRecentWorkSeed  `json:"recentWork"`
	Achievements       []phAchievementSeed `json:"achievements"`
	HomeTips           struct {
		Subtitle string   `json:"subtitle"`
		Items    []string `json:"items"`
	} `json:"homeTips"`
	ContinueReading  phContinueReadingSeed    `json:"continueReading"`
	CompletedReading []phCompletedReadingSeed `json:"completedReading"`
}

type parentHomeSeed struct {
	WeekRange           string               `json:"weekRange"`
	UnreadNotifications int                  `json:"unreadNotifications"`
	SidebarBooksArt     assetRef             `json:"sidebarBooksArt"`
	HeroBooksArt        assetRef             `json:"heroBooksArt"`
	ChildrenProfiles    []phChildProfileSeed `json:"childrenProfiles"`
	ClaimableChild      phChildProfileSeed   `json:"claimableChild"`
}

func parentHomeFromExport(raw json.RawMessage) (parentHomeSeed, error) {
	var root struct {
		ParentHome parentHomeSeed `json:"parentHome"`
	}
	if err := json.Unmarshal(raw, &root); err != nil {
		return parentHomeSeed{}, fmt.Errorf("parse family.parentHome: %w", err)
	}
	if len(root.ParentHome.ChildrenProfiles) == 0 {
		return parentHomeSeed{}, fmt.Errorf("family.parentHome has no childrenProfiles")
	}
	return root.ParentHome, nil
}

func seedParentHome(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, parentEmail string) (int, error) {
	raw, ok := exported.Pages["family"]
	if !ok {
		return 0, fmt.Errorf("pages export has no family page")
	}
	data, err := parentHomeFromExport(raw)
	if err != nil {
		return 0, err
	}

	var parentID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, parentEmail).Scan(&parentID); err != nil {
		return 0, fmt.Errorf("find parent user %q: %w", parentEmail, err)
	}

	// Upload all assets referenced in parentHome to site_assets under parent-home/*.
	seen := map[string]struct{}{}
	upload := func(ref assetRef) error {
		if ref.Path == "" {
			return nil
		}
		if _, ok := seen[ref.Path]; ok {
			return nil
		}
		seen[ref.Path] = struct{}{}
		return upsertParentHomeAsset(ctx, pool, appRoot, ref.Path)
	}
	if err := upload(data.SidebarBooksArt); err != nil {
		return 0, err
	}
	if err := upload(data.HeroBooksArt); err != nil {
		return 0, err
	}

	allProfiles := make([]phChildProfileSeed, 0, len(data.ChildrenProfiles)+1)
	allProfiles = append(allProfiles, data.ChildrenProfiles...)
	if data.ClaimableChild.ID != "" {
		allProfiles = append(allProfiles, data.ClaimableChild)
	}
	for _, c := range allProfiles {
		for _, ref := range []assetRef{c.Avatar, c.HeroPhoto, c.TeacherMessage.Avatar, c.ContinueReading.Thumb} {
			if err := upload(ref); err != nil {
				return 0, err
			}
		}
		for _, cr := range c.CompletedReading {
			if err := upload(cr.Thumb); err != nil {
				return 0, err
			}
		}
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	for idx, c := range data.ChildrenProfiles {
		if err := upsertParentHomeProfile(ctx, tx, parentID, data.WeekRange, c, false, idx+1); err != nil {
			return 0, fmt.Errorf("seed child profile %s: %w", c.ID, err)
		}
	}
	if data.ClaimableChild.ID != "" {
		if err := upsertParentHomeProfile(ctx, tx, parentID, data.WeekRange, data.ClaimableChild, true, len(data.ChildrenProfiles)+1); err != nil {
			return 0, fmt.Errorf("seed claimable child %s: %w", data.ClaimableChild.ID, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return len(data.ChildrenProfiles), nil
}

func upsertParentHomeProfile(ctx context.Context, tx pgx.Tx, parentID int64, weekRange string, c phChildProfileSeed, claimable bool, sortOrder int) error {
	tipsJSON, _ := json.Marshal(c.HomeTips.Items)
	subjectsJSON, _ := json.Marshal(c.Subjects)
	activitiesJSON, _ := json.Marshal(c.UpcomingActivities)
	workJSON, _ := json.Marshal(c.RecentWork)
	achievementsJSON, _ := json.Marshal(c.Achievements)

	crObj := map[string]any{
		"title":        c.ContinueReading.Title,
		"meta":         c.ContinueReading.Meta,
		"progress":     c.ContinueReading.Progress,
		"percentLabel": c.ContinueReading.PercentLabel,
		"thumb":        parentHomeAssetKey(c.ContinueReading.Thumb),
	}
	crJSON, _ := json.Marshal(crObj)

	completedList := make([]map[string]any, 0, len(c.CompletedReading))
	for _, b := range c.CompletedReading {
		completedList = append(completedList, map[string]any{
			"id":    b.ID,
			"title": b.Title,
			"meta":  b.Meta,
			"thumb": parentHomeAssetKey(b.Thumb),
		})
	}
	completedJSON, _ := json.Marshal(completedList)

	_, err := tx.Exec(ctx, `
		INSERT INTO parent_home_child_profiles (
			parent_user_id, child_key, is_claimable,
			tab_name, tab_grade, first_name, full_name, grade, school, grade_and_school,
			claim_source, claim_token, admission_no,
			avatar_asset, hero_photo_asset, status_badge,
			week_range, week_summary_title, week_summary_body,
			overall_completion, achievements_count, weekly_delta,
			teacher_heading, teacher_name, teacher_role, teacher_avatar_asset, teacher_duration, teacher_quote,
			home_tips_subtitle, home_tips_json, subjects_json, upcoming_activities_json,
			recent_work_json, achievements_json, continue_reading_json, completed_reading_json,
			sort_order, updated_at
		) VALUES (
			$1, $2, $3,
			$4, $5, $6, $7, $8, $9, $10,
			$11, $12, $13,
			$14, $15, $16,
			$17, $18, $19,
			$20, $21, $22,
			$23, $24, $25, $26, $27, $28,
			$29, $30, $31, $32,
			$33, $34, $35, $36,
			$37, NOW()
		)
		ON CONFLICT (parent_user_id, child_key) DO UPDATE SET
			is_claimable = EXCLUDED.is_claimable,
			tab_name = EXCLUDED.tab_name,
			tab_grade = EXCLUDED.tab_grade,
			first_name = EXCLUDED.first_name,
			full_name = EXCLUDED.full_name,
			grade = EXCLUDED.grade,
			school = EXCLUDED.school,
			grade_and_school = EXCLUDED.grade_and_school,
			claim_source = EXCLUDED.claim_source,
			claim_token = EXCLUDED.claim_token,
			admission_no = EXCLUDED.admission_no,
			avatar_asset = EXCLUDED.avatar_asset,
			hero_photo_asset = EXCLUDED.hero_photo_asset,
			status_badge = EXCLUDED.status_badge,
			week_range = EXCLUDED.week_range,
			week_summary_title = EXCLUDED.week_summary_title,
			week_summary_body = EXCLUDED.week_summary_body,
			overall_completion = EXCLUDED.overall_completion,
			achievements_count = EXCLUDED.achievements_count,
			weekly_delta = EXCLUDED.weekly_delta,
			teacher_heading = EXCLUDED.teacher_heading,
			teacher_name = EXCLUDED.teacher_name,
			teacher_role = EXCLUDED.teacher_role,
			teacher_avatar_asset = EXCLUDED.teacher_avatar_asset,
			teacher_duration = EXCLUDED.teacher_duration,
			teacher_quote = EXCLUDED.teacher_quote,
			home_tips_subtitle = EXCLUDED.home_tips_subtitle,
			home_tips_json = EXCLUDED.home_tips_json,
			subjects_json = EXCLUDED.subjects_json,
			upcoming_activities_json = EXCLUDED.upcoming_activities_json,
			recent_work_json = EXCLUDED.recent_work_json,
			achievements_json = EXCLUDED.achievements_json,
			continue_reading_json = EXCLUDED.continue_reading_json,
			completed_reading_json = EXCLUDED.completed_reading_json,
			sort_order = EXCLUDED.sort_order,
			updated_at = NOW()`,
		parentID, c.ID, claimable,
		c.TabName, c.TabGrade, c.FirstName, c.FullName, c.Grade, c.School, c.GradeAndSchool,
		c.ClaimSource, c.ClaimToken, c.AdmissionNo,
		parentHomeAssetKey(c.Avatar), parentHomeAssetKey(c.HeroPhoto), c.StatusBadge,
		weekRange, c.WeekSummaryTitle, c.WeekSummaryBody,
		c.OverallCompletion, c.AchievementsCount, c.WeeklyDelta,
		c.TeacherMessage.Heading, c.TeacherMessage.TeacherName, c.TeacherMessage.TeacherRole,
		parentHomeAssetKey(c.TeacherMessage.Avatar), c.TeacherMessage.Duration, c.TeacherMessage.Quote,
		c.HomeTips.Subtitle, tipsJSON, subjectsJSON, activitiesJSON,
		workJSON, achievementsJSON, crJSON, completedJSON,
		sortOrder,
	)
	return err
}

func upsertParentHomeAsset(ctx context.Context, pool *pgxpool.Pool, appRoot, rel string) error {
	key := "parent-home/" + filepath.Base(rel)
	disk := filepath.Join(appRoot, rel)
	if _, err := os.Stat(disk); err != nil {
		disk = filepath.Join(appRoot, "src", rel)
	}
	body, err := os.ReadFile(disk)
	if err != nil {
		return fmt.Errorf("read parent home asset %s: %w", rel, err)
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
		return fmt.Errorf("store parent home asset %s: %w", key, err)
	}
	return nil
}
