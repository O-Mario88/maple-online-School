// Package teacherhome serves a teacher's home (/) — works for both independent teachers (no school
// membership required) and school teachers: next live class, today's schedule (by chosen date),
// ungraded/overdue submissions, struggling learners with one-tap intervention, unread messages,
// pending tutoring requests, tomorrow's lesson, and weekly/monthly/lifetime earnings.
package teacherhome

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/insights"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/sms"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathHome      = "/api/v1/teacher/home/"
	pathIntervene = pathHome + "intervene/"
	// PicturesKey is the site_content key of the teacher home's pictures (live thumb + seeded faces).
	PicturesKey        = "teacher-home"
	lookbackDays       = 30
	upcomingWindowDays = 30
	defaultTermWeeks   = 13
	maxFlaggedRows     = 20
	maxNoteLength      = 2000
	defaultCurrency    = "UGX"
	defaultNote        = "Support pack sent: a short video, 5 practice questions and a note to the family."
)

var kampala = func() *time.Location {
	if loc, err := time.LoadLocation("Africa/Kampala"); err == nil {
		return loc
	}
	return time.FixedZone("EAT", 3*3600)
}()

// Photos looks up signed profile photo URLs for users (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Pictures is site_content 'teacher-home': optional site-asset keys for the live class card and faces.
type Pictures struct {
	LiveThumb *string           `json:"live_thumb"`
	Students  map[string]string `json:"students"`
}

// Home is GET /api/v1/teacher/home/.
type Home struct {
	Date            string         `json:"date"`
	Week            int            `json:"week"`
	Weeks           int            `json:"weeks"`
	Independent     bool           `json:"independent"`
	FirstClassID    *int64         `json:"first_class_id"`
	NextClass       *NextClass     `json:"next_class"`
	Ungraded        UngradedStats  `json:"ungraded"`
	Struggling      int            `json:"struggling"`
	UnreadMessages  int            `json:"unread_messages"`
	PendingTutoring int            `json:"pending_tutoring"`
	TomorrowLesson  *LessonPreview `json:"tomorrow_lesson"`
	Earnings        Earnings       `json:"earnings"`
	Flagged         []FlaggedRow   `json:"flagged"`
	Schedule        []ScheduleSlot `json:"schedule"`
}

type NextClass struct {
	ID              int64     `json:"id"`
	Source          string    `json:"source"`
	Subject         string    `json:"subject"`
	Topic           string    `json:"topic"`
	StartsAt        time.Time `json:"starts_at"`
	DurationMinutes int       `json:"duration_minutes"`
	Enrolled        int       `json:"enrolled"`
	MeetingLink     string    `json:"meeting_link"`
	Thumb           *string   `json:"thumb"`
}

type UngradedStats struct {
	Count   int `json:"count"`
	Overdue int `json:"overdue"`
}

type LessonPreview struct {
	Title    string    `json:"title"`
	Subject  string    `json:"subject"`
	StartsAt time.Time `json:"starts_at"`
}

type DayEarning struct {
	Day         string `json:"day"`
	AmountMinor int64  `json:"amount_minor"`
}

type Earnings struct {
	Currency     string       `json:"currency"`
	WeekMinor    int64        `json:"week_minor"`
	ChangePct    *int         `json:"change_pct"`
	MonthMinor   int64        `json:"month_minor"`
	AllTimeMinor int64        `json:"all_time_minor"`
	Days         []DayEarning `json:"days"`
}

type FlaggedRow struct {
	StudentID       int64   `json:"student_id"`
	ClassID         int64   `json:"class_id"`
	Name            string  `json:"name"`
	Course          string  `json:"course"`
	Score           int     `json:"score"`
	Reason          string  `json:"reason"`
	Level           string  `json:"level"`
	IntervenedToday bool    `json:"intervened_today"`
	Photo           *string `json:"photo"`
}

type ScheduleSlot struct {
	ID              string    `json:"id"`
	Source          string    `json:"source"`
	Title           string    `json:"title"`
	Subject         string    `json:"subject"`
	Kind            string    `json:"kind"`
	StartsAt        time.Time `json:"starts_at"`
	DurationMinutes int       `json:"duration_minutes"`
	Now             bool      `json:"now"`
}

type InterventionResult struct {
	ID        int64     `json:"id"`
	ClassID   int64     `json:"class_id"`
	StudentID int64     `json:"student_id"`
	CreatedAt time.Time `json:"created_at"`
}

type Handler struct {
	pool        *pgxpool.Pool
	photos      Photos
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, photos Photos, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, photos: photos, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathHome, h.get)
		r.Post(pathIntervene, h.intervene)
		h.mountTeacherRecords(r)
	})
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("teacher home", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

// authorizeTeacher allows any account with role "teacher" (independent or school) or an active
// teaching/leader school membership.
func (h *Handler) authorizeTeacher(ctx context.Context, w http.ResponseWriter, r *http.Request) (identity.User, bool, bool) {
	user := identity.UserFrom(r.Context())
	q := dbgen.New(h.pool)
	hasSchool, err := q.TeacherHasActiveSchool(ctx, dbgen.TeacherHasActiveSchoolParams{
		UserID: user.ID, StaffRoles: roles.Staff,
	})
	if err != nil {
		failed(w, fmt.Errorf("check teacher membership: %w", err))
		return identity.User{}, false, false
	}
	if user.Role != "teacher" && !hasSchool {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This home is for teachers.")
		return identity.User{}, false, false
	}
	return user, !hasSchool, true
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, independent, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	now := h.now().In(kampala)
	selected := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, kampala)
	if raw := strings.TrimSpace(r.URL.Query().Get("date")); raw != "" {
		parsed, err := time.ParseInLocation("2006-01-02", raw, kampala)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Use YYYY-MM-DD for date.")
			return
		}
		selected = parsed
	}
	ws, ok := teacherscope.ResolveOrWrite(ctx, dbgen.New(h.pool), w, r, user)
	if !ok {
		return
	}
	switch {
	case ws.Filter == teacherscope.Personal:
		independent = true
	case ws.School() != 0:
		independent = false
	}
	out, err := h.buildHome(ctx, user.ID, ws, independent, now, selected)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) intervene(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	ws, ok := teacherscope.ResolveOrWrite(ctx, dbgen.New(h.pool), w, r, user)
	if !ok {
		return
	}
	var in struct {
		ClassID   int64  `json:"class_id"`
		StudentID int64  `json:"student_id"`
		Note      string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.ClassID <= 0 || in.StudentID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a class and a learner.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if note == "" {
		note = defaultNote
	}
	if len(note) > maxNoteLength {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Keep the note under 2,000 characters.")
		return
	}

	var res InterventionResult
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		inWorkspace, err := ws.HasClass(ctx, q, user.ID, in.ClassID)
		if err != nil {
			return err
		}
		if !inWorkspace {
			return insights.ErrNotFound
		}
		cls, err := q.TeacherClassForIntervention(ctx, dbgen.TeacherClassForInterventionParams{
			ID: in.ClassID, TeacherID: user.ID,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return insights.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load teacher class: %w", err)
		}
		enrolled, err := q.EnrolledInClass(ctx, dbgen.EnrolledInClassParams{
			EnrolledClassID: cls.ID, StudentID: in.StudentID,
		})
		if err != nil {
			return fmt.Errorf("check enrolment: %w", err)
		}
		if !enrolled {
			return insights.ErrNotEnroled
		}
		row, err := q.CreateIntervention(ctx, dbgen.CreateInterventionParams{
			SchoolID: cls.InstitutionID, ClassID: cls.ID, StudentID: in.StudentID,
			StaffID: user.ID, Kind: "remedial_work", Note: note,
		})
		if err != nil {
			return fmt.Errorf("create intervention: %w", err)
		}
		msg := inbox.Note{
			Kind:  "teacher_message",
			Title: "Support pack from " + user.FullName + " (" + cls.Title + ")",
			Body:  note,
			Link:  "/",
		}
		if err := inbox.Notify(ctx, q, in.StudentID, msg); err != nil {
			return err
		}
		if _, err := sms.TeacherMessage(ctx, q, in.StudentID, cls.InstitutionID, user.ID, msg.Title, msg.Body); err != nil {
			return err
		}
		if err := inbox.NotifyParents(ctx, q, in.StudentID, msg); err != nil {
			return err
		}
		res = InterventionResult{ID: row.ID, ClassID: cls.ID, StudentID: in.StudentID, CreatedAt: row.CreatedAt.Time}
		return nil
	})
	switch {
	case errors.Is(err, insights.ErrNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Class not found.")
	case errors.Is(err, insights.ErrNotEnroled):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "That learner isn't enrolled in this class.")
	case err != nil:
		failed(w, err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, res)
	}
}

// buildHome fills the home for one workspace: the teacher's classes, term and learners
// are limited to it.
func (h *Handler) buildHome(ctx context.Context, teacherID int64, ws teacherscope.Workspace, independent bool, now, selected time.Time) (Home, error) {
	q := dbgen.New(h.pool)
	pics, err := loadPictures(ctx, q)
	if err != nil {
		return Home{}, err
	}
	week, weeks, err := termWeek(ctx, q, teacherID, ws, selected)
	if err != nil {
		return Home{}, err
	}
	out := Home{
		Date:        selected.Format("2006-01-02"),
		Week:        week,
		Weeks:       weeks,
		Independent: independent,
		Flagged:     []FlaggedRow{},
		Schedule:    []ScheduleSlot{},
	}

	if cid, err := q.TeacherFirstClassID(ctx, dbgen.TeacherFirstClassIDParams{
		TeacherID: teacherID, WorkspaceSchool: ws.Filter,
	}); err == nil {
		out.FirstClassID = &cid
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return Home{}, fmt.Errorf("read first class: %w", err)
	}

	ungraded, err := q.TeacherUngradedStats(ctx, dbgen.TeacherUngradedStatsParams{
		CreatedByID: pgtype.Int8{Int64: teacherID, Valid: true}, WorkspaceSchool: ws.Filter,
	})
	if err != nil {
		return Home{}, fmt.Errorf("read ungraded stats: %w", err)
	}
	waiting, late, err := activities.ToMark(ctx, q, teacherID, ws.Filter)
	if err != nil {
		return Home{}, err
	}
	out.Ungraded = UngradedStats{Count: int(ungraded.Total) + waiting, Overdue: int(ungraded.Overdue) + late}

	unread, err := q.TeacherUnreadMessages(ctx, teacherID)
	if err != nil {
		return Home{}, fmt.Errorf("read unread messages: %w", err)
	}
	out.UnreadMessages = int(unread)

	pendingTut, err := q.TeacherPendingTutoring(ctx, teacherID)
	if err != nil {
		return Home{}, fmt.Errorf("read pending tutoring: %w", err)
	}
	out.PendingTutoring = int(pendingTut)

	// 1. Selected day's schedule (Kampala midnight to midnight).
	dayRows, err := q.TeacherScheduleRange(ctx, dbgen.TeacherScheduleRangeParams{
		TeacherID: teacherID,
		FromAt:    pgtype.Timestamptz{Time: selected, Valid: true},
		ToAt:      pgtype.Timestamptz{Time: selected.AddDate(0, 0, 1), Valid: true},
	})
	if err != nil {
		return Home{}, fmt.Errorf("read day schedule: %w", err)
	}
	for _, r := range dayRows {
		start := r.StartsAt.Time
		end := start.Add(time.Duration(r.DurationMinutes) * time.Minute)
		isNow := !now.Before(start.Add(-30*time.Minute)) && now.Before(end)
		out.Schedule = append(out.Schedule, ScheduleSlot{
			ID:              fmt.Sprintf("%s:%d", r.Source, r.ItemID),
			Source:          r.Source,
			Title:           r.Title,
			Subject:         r.Subject,
			Kind:            r.Kind,
			StartsAt:        start,
			DurationMinutes: int(r.DurationMinutes),
			Now:             isNow,
		})
	}

	// 2. Next upcoming live class & tomorrow's lesson from one range query.
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, kampala)
	upcomingRows, err := q.TeacherScheduleRange(ctx, dbgen.TeacherScheduleRangeParams{
		TeacherID: teacherID,
		FromAt:    pgtype.Timestamptz{Time: now.Add(-60 * time.Minute), Valid: true},
		ToAt:      pgtype.Timestamptz{Time: now.AddDate(0, 0, upcomingWindowDays), Valid: true},
	})
	if err != nil {
		return Home{}, fmt.Errorf("read upcoming schedule: %w", err)
	}
	tomorrowStart := todayStart.AddDate(0, 0, 1)
	tomorrowEnd := tomorrowStart.AddDate(0, 0, 1)
	for _, r := range upcomingRows {
		start := r.StartsAt.Time
		end := start.Add(time.Duration(r.DurationMinutes) * time.Minute)
		if out.NextClass == nil && now.Before(end) {
			thumb := assetURL(pics.LiveThumb)
			if r.PhotoAsset != "" && site.ValidAssetKey(r.PhotoAsset) {
				k := r.PhotoAsset
				thumb = assetURL(&k)
			}
			subject := r.Subject
			if subject == "" {
				subject = r.Title
			}
			out.NextClass = &NextClass{
				ID:              r.ItemID,
				Source:          r.Source,
				Subject:         subject,
				Topic:           r.Title,
				StartsAt:        start,
				DurationMinutes: int(r.DurationMinutes),
				Enrolled:        int(r.Enrolled),
				MeetingLink:     r.MeetingLink,
				Thumb:           thumb,
			}
		}
		if out.TomorrowLesson == nil && !start.Before(tomorrowStart) && start.Before(tomorrowEnd) {
			out.TomorrowLesson = &LessonPreview{
				Title:    r.Title,
				Subject:  r.Subject,
				StartsAt: start,
			}
		}
	}

	// 3. Struggling / flagged students across all of this teacher's classes.
	signals, err := q.TeacherLearnerSignals(ctx, dbgen.TeacherLearnerSignalsParams{
		Since:           pgtype.Date{Time: now.AddDate(0, 0, -lookbackDays), Valid: true},
		TeacherID:       pgtype.Int8{Int64: teacherID, Valid: true},
		DueBefore:       pgtype.Timestamptz{Time: now, Valid: true},
		WorkspaceSchool: ws.Filter,
	})
	if err != nil {
		return Home{}, fmt.Errorf("read learner signals: %w", err)
	}
	flagged, totalStruggling, err := h.buildFlagged(ctx, signals, pics, todayStart)
	if err != nil {
		return Home{}, err
	}
	out.Flagged = flagged
	out.Struggling = totalStruggling

	// 4. Earnings from wallet_entries (kind = 'earning').
	entries, err := q.TeacherEarningsEntries(ctx, teacherID)
	if err != nil {
		return Home{}, fmt.Errorf("read teacher earnings: %w", err)
	}
	out.Earnings = aggregateEarnings(entries, now)

	return out, nil
}

// flaggedCandidate is one flagged learner in one class, before the list is cut and given photos.
type flaggedCandidate struct {
	row        FlaggedRow
	rank       int
	hasAverage bool
	userID     int64
}

// orderFlagged puts the most urgent first; within a level, the lowest marks come first, and learners
// with no marked work yet (whose score of 0 is no mark at all) come after everyone with marks.
func orderFlagged(all []flaggedCandidate) []flaggedCandidate {
	out := slices.Clone(all)
	slices.SortStableFunc(out, func(a, b flaggedCandidate) int {
		if a.rank != b.rank {
			return a.rank - b.rank
		}
		if a.hasAverage != b.hasAverage {
			if a.hasAverage {
				return -1
			}
			return 1
		}
		if a.row.Score != b.row.Score {
			return a.row.Score - b.row.Score
		}
		return strings.Compare(a.row.Name, b.row.Name)
	})
	return out
}

func (h *Handler) buildFlagged(ctx context.Context, rows []dbgen.TeacherLearnerSignalsRow, pics Pictures, todayStart time.Time) ([]FlaggedRow, int, error) {
	var all []flaggedCandidate
	for _, r := range rows {
		sig := insights.Signals{
			DaysMarked: int(r.DaysMarked), DaysAttended: int(r.DaysAttended),
			WorkSet: int(r.WorkSet), WorkDone: int(r.WorkDone),
		}
		score, hasAverage := 0, r.Average >= 0
		if hasAverage {
			avg := r.Average
			sig.Average = &avg
			score = int(math.Round(avg * 100))
		}
		level, reasons := insights.Assess(sig)
		if level == insights.LevelOK || level == insights.LevelUnknown {
			continue
		}
		reason := "Needs extra support"
		if len(reasons) > 0 {
			reason = reasons[0]
		}
		rank := 1
		if level == insights.LevelHigh {
			rank = 0
		}
		intervenedToday := r.LastInterventionAt.Valid && !r.LastInterventionAt.Time.In(kampala).Before(todayStart)
		all = append(all, flaggedCandidate{
			rank:       rank,
			hasAverage: hasAverage,
			userID:     r.StudentID,
			row: FlaggedRow{
				StudentID:       r.StudentID,
				ClassID:         r.ClassID,
				Name:            r.FullName,
				Course:          r.ClassTitle,
				Score:           score,
				Reason:          reason,
				Level:           level,
				IntervenedToday: intervenedToday,
			},
		})
	}
	all = orderFlagged(all)
	total := len(all)
	if len(all) > maxFlaggedRows {
		all = all[:maxFlaggedRows]
	}

	ids := make([]int64, 0, len(all))
	for _, c := range all {
		ids = append(ids, c.userID)
	}
	var userPhotos map[int64]string
	if h.photos != nil && len(ids) > 0 {
		var err error
		userPhotos, err = h.photos.Links(ctx, ids)
		if err != nil {
			return nil, 0, fmt.Errorf("student photo links: %w", err)
		}
	}

	out := make([]FlaggedRow, 0, len(all))
	for _, c := range all {
		row := c.row
		if link, ok := userPhotos[c.userID]; ok && link != "" {
			u := link
			row.Photo = &u
		} else if key, ok := pics.Students[row.Name]; ok && key != "" {
			k := key
			row.Photo = assetURL(&k)
		}
		out = append(out, row)
	}
	return out, total, nil
}

func termWeek(ctx context.Context, q *dbgen.Queries, teacherID int64, ws teacherscope.Workspace, selected time.Time) (int, int, error) {
	row, err := q.TeacherActiveTerm(ctx, dbgen.TeacherActiveTermParams{
		UserID:          teacherID,
		OnDate:          pgtype.Date{Time: selected, Valid: true},
		WorkspaceSchool: ws.Filter,
	})
	if err == nil && row.StartDate.Valid && row.EndDate.Valid {
		start := row.StartDate.Time
		end := row.EndDate.Time
		totalDays := int(end.Sub(start).Hours()/24) + 1
		weeks := max(1, (totalDays+6)/7)
		daysIn := int(selected.Sub(start).Hours() / 24)
		week := min(weeks, max(1, daysIn/7+1))
		return week, weeks, nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, 0, fmt.Errorf("read active term: %w", err)
	}
	// Independent teacher (no school term): 13-week rolling quarter.
	quarterStartMonth := time.Month(((int(selected.Month())-1)/3)*3 + 1)
	qStart := time.Date(selected.Year(), quarterStartMonth, 1, 0, 0, 0, 0, kampala)
	daysIn := int(selected.Sub(qStart).Hours() / 24)
	week := min(defaultTermWeeks, max(1, daysIn/7+1))
	return week, defaultTermWeeks, nil
}

var weekDayNames = [7]string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}

func aggregateEarnings(entries []dbgen.TeacherEarningsEntriesRow, now time.Time) Earnings {
	// Monday 00:00 in Kampala time.
	offset := (int(now.Weekday()) + 6) % 7 // Mon=0 .. Sun=6
	weekStart := time.Date(now.Year(), now.Month(), now.Day()-offset, 0, 0, 0, 0, kampala)
	weekEnd := weekStart.AddDate(0, 0, 7)
	prevWeekStart := weekStart.AddDate(0, 0, -7)
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, kampala)
	monthEnd := monthStart.AddDate(0, 1, 0)

	days := make([]DayEarning, 7)
	for i, name := range weekDayNames {
		days[i] = DayEarning{Day: name}
	}

	cur := defaultCurrency
	var weekTotal, prevWeekTotal, monthTotal, allTime int64
	for _, e := range entries {
		if strings.TrimSpace(e.Currency) != "" {
			cur = strings.TrimSpace(e.Currency)
		}
		allTime += e.AmountMinor
		t := e.CreatedAt.Time.In(kampala)
		if !t.Before(monthStart) && t.Before(monthEnd) {
			monthTotal += e.AmountMinor
		}
		if !t.Before(weekStart) && t.Before(weekEnd) {
			weekTotal += e.AmountMinor
			dayIdx := (int(t.Weekday()) + 6) % 7
			days[dayIdx].AmountMinor += e.AmountMinor
		} else if !t.Before(prevWeekStart) && t.Before(weekStart) {
			prevWeekTotal += e.AmountMinor
		}
	}

	var changePct *int
	if prevWeekTotal > 0 {
		pct := int(math.Round(float64(weekTotal-prevWeekTotal) / float64(prevWeekTotal) * 100))
		changePct = &pct
	}
	return Earnings{
		Currency:     cur,
		WeekMinor:    weekTotal,
		ChangePct:    changePct,
		MonthMinor:   monthTotal,
		AllTimeMinor: allTime,
		Days:         days,
	}
}

func loadPictures(ctx context.Context, q *dbgen.Queries) (Pictures, error) {
	body, err := q.SiteContent(ctx, PicturesKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return Pictures{Students: map[string]string{}}, nil
	}
	if err != nil {
		return Pictures{}, fmt.Errorf("read teacher home pictures: %w", err)
	}
	var p Pictures
	if err := json.Unmarshal(body, &p); err != nil {
		return Pictures{}, fmt.Errorf("decode teacher home pictures: %w", err)
	}
	if p.Students == nil {
		p.Students = map[string]string{}
	}
	return p, nil
}

func assetURL(key *string) *string {
	if key == nil || !site.ValidAssetKey(*key) {
		return nil
	}
	u := "/api/v1/site/assets/" + *key
	return &u
}
