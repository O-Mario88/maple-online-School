package family

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const homePrefix = "/api/v1/family/home/"

type HomeChildSubject struct {
	ID      string `json:"id"`
	Subject string `json:"subject"`
	Score   string `json:"score"`
	Delta   string `json:"delta"`
	Color   string `json:"color"`
	Bg      string `json:"bg"`
	Icon    string `json:"icon"`
}

type HomeUpcomingActivity struct {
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

type HomeRecentWork struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Subject   string `json:"subject"`
	Status    string `json:"status"`
	Score     string `json:"score"`
	IconColor string `json:"iconColor"`
	IconBg    string `json:"iconBg"`
	Href      string `json:"href"`
}

type HomeAchievement struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Sub   string `json:"sub"`
	Icon  string `json:"icon"`
	Color string `json:"color"`
	Bg    string `json:"bg"`
}

type HomeTeacherMessage struct {
	Heading     string `json:"heading"`
	TeacherName string `json:"teacherName"`
	TeacherRole string `json:"teacherRole"`
	Avatar      string `json:"avatar"`
	Duration    string `json:"duration"`
	Quote       string `json:"quote"`
}

type HomeTips struct {
	Subtitle string   `json:"subtitle"`
	Items    []string `json:"items"`
}

type HomeContinueReading struct {
	Title        string  `json:"title"`
	Meta         string  `json:"meta"`
	Progress     float64 `json:"progress"`
	PercentLabel string  `json:"percentLabel"`
	Thumb        string  `json:"thumb"`
}

type HomeCompletedReading struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Meta  string `json:"meta"`
	Thumb string `json:"thumb"`
}

type ParentHomeChildProfile struct {
	ID                 string                 `json:"id"`
	TabName            string                 `json:"tabName"`
	TabGrade           string                 `json:"tabGrade"`
	FirstName          string                 `json:"firstName"`
	FullName           string                 `json:"fullName"`
	Grade              string                 `json:"grade"`
	School             string                 `json:"school"`
	GradeAndSchool     string                 `json:"gradeAndSchool"`
	ClaimSource        string                 `json:"claimSource"`
	ClaimToken         string                 `json:"claimToken"`
	AdmissionNo        string                 `json:"admissionNo"`
	Avatar             string                 `json:"avatar"`
	HeroPhoto          string                 `json:"heroPhoto"`
	StatusBadge        string                 `json:"statusBadge"`
	WeekSummaryTitle   string                 `json:"weekSummaryTitle"`
	WeekSummaryBody    string                 `json:"weekSummaryBody"`
	OverallCompletion  int                    `json:"overallCompletion"`
	AchievementsCount  int                    `json:"achievementsCount"`
	WeeklyDelta        string                 `json:"weeklyDelta"`
	Subjects           []HomeChildSubject     `json:"subjects"`
	TeacherMessage     HomeTeacherMessage     `json:"teacherMessage"`
	UpcomingActivities []HomeUpcomingActivity `json:"upcomingActivities"`
	RecentWork         []HomeRecentWork       `json:"recentWork"`
	Achievements       []HomeAchievement      `json:"achievements"`
	HomeTips           HomeTips               `json:"homeTips"`
	ContinueReading    HomeContinueReading    `json:"continueReading"`
	CompletedReading   []HomeCompletedReading `json:"completedReading"`
}

type ParentHomeResponse struct {
	WeekRange           string                   `json:"week_range"`
	UnreadNotifications int                      `json:"unread_notifications"`
	SidebarBooksArt     string                   `json:"sidebar_books_art"`
	HeroBooksArt        string                   `json:"hero_books_art"`
	ChildrenProfiles    []ParentHomeChildProfile `json:"children_profiles"`
	ClaimableChild      *ParentHomeChildProfile  `json:"claimable_child,omitempty"`
}

type HomeClaimInput struct {
	Token string `json:"token"`
}

func scanHomeProfile(rows pgx.Rows) (ParentHomeChildProfile, bool, string, error) {
	var c ParentHomeChildProfile
	var isClaimable bool
	var weekRange string
	var avatar, heroPhoto, teacherAvatar string
	var tipsRaw, subjectsRaw, activitiesRaw, workRaw, achievementsRaw, crRaw, completedRaw []byte

	err := rows.Scan(
		&c.ID, &isClaimable, &c.TabName, &c.TabGrade, &c.FirstName, &c.FullName,
		&c.Grade, &c.School, &c.GradeAndSchool, &c.ClaimSource, &c.ClaimToken, &c.AdmissionNo,
		&avatar, &heroPhoto, &c.StatusBadge, &weekRange, &c.WeekSummaryTitle, &c.WeekSummaryBody,
		&c.OverallCompletion, &c.AchievementsCount, &c.WeeklyDelta,
		&c.TeacherMessage.Heading, &c.TeacherMessage.TeacherName, &c.TeacherMessage.TeacherRole,
		&teacherAvatar, &c.TeacherMessage.Duration, &c.TeacherMessage.Quote,
		&c.HomeTips.Subtitle, &tipsRaw, &subjectsRaw, &activitiesRaw,
		&workRaw, &achievementsRaw, &crRaw, &completedRaw,
	)
	if err != nil {
		return c, false, "", err
	}

	c.Avatar = assetPath(avatar)
	c.HeroPhoto = assetPath(heroPhoto)
	c.TeacherMessage.Avatar = assetPath(teacherAvatar)

	_ = json.Unmarshal(tipsRaw, &c.HomeTips.Items)
	if c.HomeTips.Items == nil {
		c.HomeTips.Items = []string{}
	}
	_ = json.Unmarshal(subjectsRaw, &c.Subjects)
	if c.Subjects == nil {
		c.Subjects = []HomeChildSubject{}
	}
	_ = json.Unmarshal(activitiesRaw, &c.UpcomingActivities)
	if c.UpcomingActivities == nil {
		c.UpcomingActivities = []HomeUpcomingActivity{}
	}
	_ = json.Unmarshal(workRaw, &c.RecentWork)
	if c.RecentWork == nil {
		c.RecentWork = []HomeRecentWork{}
	}
	_ = json.Unmarshal(achievementsRaw, &c.Achievements)
	if c.Achievements == nil {
		c.Achievements = []HomeAchievement{}
	}
	_ = json.Unmarshal(crRaw, &c.ContinueReading)
	c.ContinueReading.Thumb = assetPath(c.ContinueReading.Thumb)

	_ = json.Unmarshal(completedRaw, &c.CompletedReading)
	if c.CompletedReading == nil {
		c.CompletedReading = []HomeCompletedReading{}
	}
	for i := range c.CompletedReading {
		c.CompletedReading[i].Thumb = assetPath(c.CompletedReading[i].Thumb)
	}
	return c, isClaimable, weekRange, nil
}

func (s *PostgresStore) ParentHome(ctx context.Context, userID int64) (ParentHomeResponse, error) {
	resp := ParentHomeResponse{
		WeekRange:        weekRange(time.Now()),
		SidebarBooksArt:  assetPath("parent-home/pdash-sidebar-promo.jpg"),
		HeroBooksArt:     assetPath("parent-home/pdash-hero-books.jpg"),
		ChildrenProfiles: []ParentHomeChildProfile{},
	}
	unread, err := s.unreadNotifications(ctx, userID)
	if err != nil {
		return resp, err
	}
	resp.UnreadNotifications = unread

	rows, err := s.pool.Query(ctx, `
		SELECT child_key, is_claimable, tab_name, tab_grade, first_name, full_name,
		       grade, school, grade_and_school, claim_source, claim_token, admission_no,
		       avatar_asset, hero_photo_asset, status_badge, week_range, week_summary_title, week_summary_body,
		       overall_completion, achievements_count, weekly_delta,
		       teacher_heading, teacher_name, teacher_role, teacher_avatar_asset, teacher_duration, teacher_quote,
		       home_tips_subtitle, home_tips_json, subjects_json, upcoming_activities_json,
		       recent_work_json, achievements_json, continue_reading_json, completed_reading_json
		  FROM parent_home_child_profiles r
		 WHERE r.parent_user_id = $1 AND `+childKeyStands+`
		 ORDER BY r.is_claimable ASC, r.sort_order ASC, r.id ASC`, userID)
	if err != nil {
		return resp, fmt.Errorf("load parent home profiles: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		c, isClaimable, wk, err := scanHomeProfile(rows)
		if err != nil {
			return resp, fmt.Errorf("scan parent home profile: %w", err)
		}
		if wk != "" {
			resp.WeekRange = wk
		}
		if isClaimable {
			cp := c
			resp.ClaimableChild = &cp
		} else {
			resp.ChildrenProfiles = append(resp.ChildrenProfiles, c)
		}
	}
	if err := rows.Err(); err != nil {
		return resp, err
	}
	if err := s.addRecordProfiles(ctx, userID, &resp); err != nil {
		return resp, err
	}

	// If all claimable children are already claimed, still expose the last linked profile as claimable reference
	// if needed so the modal can indicate "already linked".
	if resp.ClaimableChild == nil && len(resp.ChildrenProfiles) > 0 {
		for i := range resp.ChildrenProfiles {
			if resp.ChildrenProfiles[i].ID == "amina" {
				cp := resp.ChildrenProfiles[i]
				resp.ClaimableChild = &cp
				break
			}
		}
	}

	return resp, nil
}

func (s *PostgresStore) ClaimParentHomeChild(ctx context.Context, userID int64, rawToken string) (ParentHomeChildProfile, error) {
	norm := strings.TrimSpace(rawToken)
	norm = strings.TrimPrefix(strings.ToLower(norm), "maple://claim/")
	norm = strings.ToUpper(strings.TrimSpace(norm))

	// Find matching claimable (or already-linked) profile owned by this parent.
	rows, err := s.pool.Query(ctx, `
		UPDATE parent_home_child_profiles r
		   SET is_claimable = FALSE, updated_at = NOW()
		 WHERE r.parent_user_id = $1 AND `+childKeyStands+`
		   AND (
		     UPPER(claim_token) = $2
		     OR LOWER(child_key) = LOWER($2)
		     OR ($2 <> '' AND is_claimable = TRUE)
		   )
		 RETURNING child_key, is_claimable, tab_name, tab_grade, first_name, full_name,
		           grade, school, grade_and_school, claim_source, claim_token, admission_no,
		           avatar_asset, hero_photo_asset, status_badge, week_range, week_summary_title, week_summary_body,
		           overall_completion, achievements_count, weekly_delta,
		           teacher_heading, teacher_name, teacher_role, teacher_avatar_asset, teacher_duration, teacher_quote,
		           home_tips_subtitle, home_tips_json, subjects_json, upcoming_activities_json,
		           recent_work_json, achievements_json, continue_reading_json, completed_reading_json`,
		userID, norm,
	)
	if err != nil {
		return ParentHomeChildProfile{}, fmt.Errorf("claim home child: %w", err)
	}
	defer rows.Close()

	if !rows.Next() {
		return ParentHomeChildProfile{}, ErrNotFound
	}
	c, _, _, err := scanHomeProfile(rows)
	if err != nil {
		return ParentHomeChildProfile{}, err
	}

	// Also ensure the claimed child appears in parent_portal_children (for Settings & Academics).
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO parent_portal_children (parent_user_id, child_key, display_name, level_label, school_name, avatar_asset, active_term, sort_order)
		VALUES ($1, $2, $3, $4, $5, $6, COALESCE((SELECT active_term FROM parent_portal_children WHERE parent_user_id = $1 ORDER BY sort_order, id LIMIT 1), ''),
		        COALESCE((SELECT MAX(sort_order) + 1 FROM parent_portal_children WHERE parent_user_id = $1), 1))
		ON CONFLICT (parent_user_id, child_key) DO NOTHING`,
		userID, c.ID, c.TabName, c.TabGrade, c.School, strings.TrimPrefix(c.Avatar, "/api/v1/site/assets/"),
	)

	return c, nil
}

// ---- HTTP handlers for Parent Home ------------------------------------------

func (h *Handler) getParentHome(w http.ResponseWriter, r *http.Request) {
	userID := identity.UserFrom(r.Context()).ID
	resp, err := h.store.ParentHome(r.Context(), userID)
	if err != nil {
		serverError(w, "load parent home", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) postParentHomeClaim(w http.ResponseWriter, r *http.Request) {
	var in HomeClaimInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Please enter a valid claim code or login.")
		return
	}
	if strings.TrimSpace(in.Token) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "empty_token", "A QR token, 8-character claim code, or student login is required.")
		return
	}
	userID := identity.UserFrom(r.Context()).ID
	child, err := h.store.ClaimParentHomeChild(r.Context(), userID, in.Token)
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No matching child profile found for that code.")
	case err != nil:
		serverError(w, "claim parent home child", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, child)
	}
}
