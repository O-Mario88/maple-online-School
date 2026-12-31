// Package teachercalendar serves the teacher's Unified Zero-Collision Calendar (/teach/calendar):
// weekly/daily/monthly events across live classes, open classes, bootcamps, 1-on-1 tutoring and
// custom teacher blocks; Instant Help & working-hours settings; collision-checked event creation;
// recurring rules and meeting links. Works for both independent and school teachers.
package teachercalendar

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schooltimetable"
)

const (
	pathCalendar = "/api/v1/teacher/calendar/"
	pathSettings = pathCalendar + "settings/"
	pathEvents   = pathCalendar + "events/"
	pathEventID  = pathEvents + "{id}/"

	defaultTimezone    = "Africa/Kampala (EAT)"
	defaultSessionMins = 15
	defaultDailyHours  = "8:00 AM – 8:00 PM"
	defaultBufferMins  = 5
	maxUpcoming        = 5

	// sourceTimetable marks a lesson of the school's timetable, which its leaders keep.
	sourceTimetable = "timetable"
)

var (
	kampala = func() *time.Location {
		if loc, err := time.LoadLocation("Africa/Kampala"); err == nil {
			return loc
		}
		return time.FixedZone("EAT", 3*3600)
	}()
	validCategories = map[string]bool{
		"school": true, "tutoring": true, "instant": true,
		"tasks": true, "content": true, "external": true,
	}
	// sessionCategories are the events with people that Upcoming Sessions lists, but for the lessons of the school's
	// timetable: a full week of them would leave no room for the sessions to join.
	sessionCategories = map[string]bool{"school": true, "tutoring": true, "external": true}
	// validIcon is an icon's name, or none for the category's own.
	validIcon = regexp.MustCompile(`^[A-Za-z]{0,30}$`)
	dayNames  = [7]string{"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}
)

// CalendarResponse is GET /api/v1/teacher/calendar/.
type CalendarResponse struct {
	WeekStart      string          `json:"week_start"`
	Today          string          `json:"today"`
	Settings       Settings        `json:"settings"`
	Events         []Event         `json:"events"`
	Upcoming       []UpcomingEvent `json:"upcoming"`
	MeetingLinks   []MeetingLink   `json:"meeting_links"`
	RecurringRules []RecurringRule `json:"recurring_rules"`
	// Classes are the teacher's own, for which a live class can be planned.
	Classes []Class `json:"classes"`
}

type Settings struct {
	AvailableNow   bool   `json:"available_now"`
	Timezone       string `json:"timezone"`
	SessionMinutes int    `json:"session_minutes"`
	DailyHours     string `json:"daily_hours"`
	BufferMinutes  int    `json:"buffer_minutes"`
}

type Event struct {
	ID              string    `json:"id"`
	EventID         *int64    `json:"event_id"`
	Source          string    `json:"source"`
	Editable        bool      `json:"editable"`
	Title           string    `json:"title"`
	Subtitle        string    `json:"subtitle"`
	Category        string    `json:"category"`
	StartsAt        time.Time `json:"starts_at"`
	DurationMinutes int       `json:"duration_minutes"`
	Weekly          bool      `json:"weekly"`
	MeetingLink     string    `json:"meeting_link"`
	// Icon is the one the event was saved with; empty means its category's.
	Icon string `json:"icon"`
	// Live is the live class the event is; nil for any other.
	Live *LiveClass `json:"live"`
}

type UpcomingEvent struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	Subtitle        string    `json:"subtitle"`
	Category        string    `json:"category"`
	StartsAt        time.Time `json:"starts_at"`
	DurationMinutes int       `json:"duration_minutes"`
	MeetingLink     string    `json:"meeting_link"`
}

type MeetingLink struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	URL    string `json:"url"`
	Active bool   `json:"active"`
}

type RecurringRule struct {
	ID              int64  `json:"id"`
	Title           string `json:"title"`
	Schedule        string `json:"schedule"`
	Category        string `json:"category"`
	DayOfWeek       int    `json:"day_of_week"`
	DurationMinutes int    `json:"duration_minutes"`
}

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
	now         func() time.Time
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser, now: time.Now}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathCalendar, h.get)
		r.Put(pathSettings, h.putSettings)
		r.Post(pathEvents, h.createEvent)
		r.Delete(pathEventID, h.deleteEvent)
	})
}

func failed(w http.ResponseWriter, err error) {
	if !errors.Is(err, context.Canceled) {
		slog.Error("teacher calendar", "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func (h *Handler) authorizeTeacher(ctx context.Context, w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	hasSchool, err := dbgen.New(h.pool).TeacherHasActiveSchool(ctx, dbgen.TeacherHasActiveSchoolParams{
		UserID: user.ID, StaffRoles: roles.Staff,
	})
	if err != nil {
		failed(w, fmt.Errorf("check teacher membership: %w", err))
		return identity.User{}, false
	}
	if user.Role != "teacher" && !hasSchool {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "This calendar is for teachers.")
		return identity.User{}, false
	}
	return user, true
}

func mondayOf(t time.Time) time.Time {
	t = t.In(kampala)
	offset := (int(t.Weekday()) + 6) % 7 // Mon=0 .. Sun=6
	return time.Date(t.Year(), t.Month(), t.Day()-offset, 0, 0, 0, 0, kampala)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	now := h.now().In(kampala)
	weekStart := mondayOf(now)
	if raw := strings.TrimSpace(r.URL.Query().Get("week")); raw != "" {
		parsed, err := time.ParseInLocation("2006-01-02", raw, kampala)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Use YYYY-MM-DD for week.")
			return
		}
		weekStart = mondayOf(parsed)
	}
	out, err := h.buildCalendar(ctx, user.ID, now, weekStart)
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) putSettings(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in Settings
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid calendar settings.")
		return
	}
	in.Timezone = strings.TrimSpace(in.Timezone)
	if in.Timezone == "" {
		in.Timezone = defaultTimezone
	}
	in.DailyHours = strings.TrimSpace(in.DailyHours)
	if in.DailyHours == "" {
		in.DailyHours = defaultDailyHours
	}
	if len(in.Timezone) > 80 || len(in.DailyHours) > 60 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Time zone or working hours is too long.")
		return
	}
	if in.SessionMinutes < 5 || in.SessionMinutes > 120 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a session duration between 5 and 120 minutes.")
		return
	}
	if in.BufferMinutes < 0 || in.BufferMinutes > 60 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a buffer between 0 and 60 minutes.")
		return
	}

	var saved Settings
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		row, err := q.UpsertTeacherCalendarSettings(ctx, dbgen.UpsertTeacherCalendarSettingsParams{
			UserID:         user.ID,
			AvailableNow:   in.AvailableNow,
			Timezone:       in.Timezone,
			SessionMinutes: int32(in.SessionMinutes),
			DailyHours:     in.DailyHours,
			BufferMinutes:  int32(in.BufferMinutes),
		})
		if err != nil {
			return fmt.Errorf("upsert settings: %w", err)
		}
		if err := q.SyncTutorAvailability(ctx, dbgen.SyncTutorAvailabilityParams{
			UserID:    user.ID,
			Available: in.AvailableNow,
		}); err != nil {
			return fmt.Errorf("sync tutor availability: %w", err)
		}
		saved = Settings{
			AvailableNow:   row.AvailableNow,
			Timezone:       row.Timezone,
			SessionMinutes: int(row.SessionMinutes),
			DailyHours:     row.DailyHours,
			BufferMinutes:  int(row.BufferMinutes),
		}
		return nil
	})
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, saved)
}

func (h *Handler) createEvent(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in struct {
		Title           string `json:"title"`
		Subtitle        string `json:"subtitle"`
		Category        string `json:"category"`
		StartsAt        string `json:"starts_at"`
		DurationMinutes int    `json:"duration_minutes"`
		Weekly          bool   `json:"weekly"`
		MeetingLink     string `json:"meeting_link"`
		Icon            string `json:"icon"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid event details.")
		return
	}
	title := strings.TrimSpace(in.Title)
	if title == "" || len(title) > 160 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Enter a title up to 160 characters.")
		return
	}
	if !validCategories[in.Category] {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose a valid calendar category.")
		return
	}
	startsAt, err := time.Parse(time.RFC3339, strings.TrimSpace(in.StartsAt))
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Use an ISO-8601 start time.")
		return
	}
	if in.DurationMinutes < 15 || in.DurationMinutes > 480 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Duration must be between 15 and 480 minutes.")
		return
	}
	subtitle := strings.TrimSpace(in.Subtitle)
	if len(subtitle) > 160 {
		subtitle = subtitle[:160]
	}
	link := strings.TrimSpace(in.MeetingLink)
	if len(link) > 300 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Meeting link is too long.")
		return
	}
	if !validIcon.MatchString(in.Icon) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose an icon by its name.")
		return
	}

	// Zero-collision check against every event in the same Kampala week.
	weekStart := mondayOf(startsAt)
	existing, err := h.weekEvents(ctx, dbgen.New(h.pool), user.ID, weekStart)
	if err != nil {
		failed(w, err)
		return
	}
	endAt := startsAt.Add(time.Duration(in.DurationMinutes) * time.Minute)
	for _, ev := range existing {
		evEnd := ev.StartsAt.Add(time.Duration(ev.DurationMinutes) * time.Minute)
		if startsAt.Before(evEnd) && endAt.After(ev.StartsAt) {
			httpx.WriteError(w, http.StatusConflict, "collision", fmt.Sprintf("Time collision with %q. Pick a free slot.", ev.Title))
			return
		}
	}

	row, err := dbgen.New(h.pool).CreateTeacherCalendarEvent(ctx, dbgen.CreateTeacherCalendarEventParams{
		UserID:          user.ID,
		Title:           title,
		Subtitle:        subtitle,
		Category:        in.Category,
		StartsAt:        pgtype.Timestamptz{Time: startsAt, Valid: true},
		DurationMinutes: int32(in.DurationMinutes),
		Weekly:          in.Weekly,
		MeetingLink:     link,
		Icon:            in.Icon,
	})
	if err != nil {
		failed(w, fmt.Errorf("create calendar event: %w", err))
		return
	}
	id := row.ID
	httpx.WriteJSON(w, http.StatusCreated, Event{
		ID:              fmt.Sprintf("cal:%d", row.ID),
		EventID:         &id,
		Source:          "calendar",
		Editable:        true,
		Title:           row.Title,
		Subtitle:        row.Subtitle,
		Category:        row.Category,
		StartsAt:        row.StartsAt.Time,
		DurationMinutes: int(row.DurationMinutes),
		Weekly:          row.Weekly,
		MeetingLink:     row.MeetingLink,
		Icon:            row.Icon,
	})
}

func (h *Handler) deleteEvent(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid event id.")
		return
	}
	n, err := dbgen.New(h.pool).DeleteTeacherCalendarEvent(ctx, dbgen.DeleteTeacherCalendarEventParams{
		ID: id, UserID: user.ID,
	})
	if err != nil {
		failed(w, fmt.Errorf("delete calendar event: %w", err))
		return
	}
	if n == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Event not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) buildCalendar(ctx context.Context, teacherID int64, now, weekStart time.Time) (CalendarResponse, error) {
	q := dbgen.New(h.pool)
	settings := Settings{
		AvailableNow:   true,
		Timezone:       defaultTimezone,
		SessionMinutes: defaultSessionMins,
		DailyHours:     defaultDailyHours,
		BufferMinutes:  defaultBufferMins,
	}
	if row, err := q.GetTeacherCalendarSettings(ctx, teacherID); err == nil {
		settings = Settings{
			AvailableNow:   row.AvailableNow,
			Timezone:       row.Timezone,
			SessionMinutes: int(row.SessionMinutes),
			DailyHours:     row.DailyHours,
			BufferMinutes:  int(row.BufferMinutes),
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return CalendarResponse{}, fmt.Errorf("read settings: %w", err)
	}

	events, err := h.weekEvents(ctx, q, teacherID, weekStart)
	if err != nil {
		return CalendarResponse{}, err
	}

	// Upcoming events (from now over the next 7 days, combining current week + next week if needed).
	upcoming := []UpcomingEvent{}
	currWeek := mondayOf(now)
	upEvents := events
	if !currWeek.Equal(weekStart) {
		upEvents, err = h.weekEvents(ctx, q, teacherID, currWeek)
		if err != nil {
			return CalendarResponse{}, err
		}
	}
	for _, ev := range upEvents {
		if !ev.StartsAt.Before(now) && sessionCategories[ev.Category] && ev.Source != sourceTimetable {
			upcoming = append(upcoming, UpcomingEvent{
				ID:              ev.ID,
				Title:           ev.Title,
				Subtitle:        ev.Subtitle,
				Category:        ev.Category,
				StartsAt:        ev.StartsAt,
				DurationMinutes: ev.DurationMinutes,
				MeetingLink:     ev.MeetingLink,
			})
			if len(upcoming) >= maxUpcoming {
				break
			}
		}
	}

	// Recurring rules.
	recRows, err := q.ListTeacherRecurringEvents(ctx, teacherID)
	if err != nil {
		return CalendarResponse{}, fmt.Errorf("list recurring events: %w", err)
	}
	rules := make([]RecurringRule, 0, len(recRows))
	for _, rr := range recRows {
		t := rr.StartsAt.Time.In(kampala)
		dayIdx := (int(t.Weekday()) + 6) % 7
		end := t.Add(time.Duration(rr.DurationMinutes) * time.Minute)
		rules = append(rules, RecurringRule{
			ID:              rr.ID,
			Title:           rr.Title,
			Schedule:        fmt.Sprintf("%s · %s – %s", dayNames[dayIdx], t.Format("3:04 PM"), end.Format("3:04 PM")),
			Category:        rr.Category,
			DayOfWeek:       dayIdx,
			DurationMinutes: int(rr.DurationMinutes),
		})
	}

	// Meeting links (tutor profile + unique event links).
	links := []MeetingLink{}
	seenLinks := map[string]bool{}
	if tutorLink, err := q.TeacherTutorMeetingLink(ctx, teacherID); err == nil && strings.TrimSpace(tutorLink) != "" {
		seenLinks[tutorLink] = true
		links = append(links, MeetingLink{
			ID:     "tutor-room",
			Label:  "1-on-1 Private Tutoring & Instant Help Room",
			URL:    tutorLink,
			Active: settings.AvailableNow,
		})
	} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return CalendarResponse{}, fmt.Errorf("read tutor meeting link: %w", err)
	}
	for _, ev := range events {
		if ev.MeetingLink == "" || seenLinks[ev.MeetingLink] {
			continue
		}
		seenLinks[ev.MeetingLink] = true
		links = append(links, MeetingLink{
			ID:     "link-" + ev.ID,
			Label:  ev.Title,
			URL:    ev.MeetingLink,
			Active: true,
		})
		if len(links) >= 6 {
			break
		}
	}

	classes, err := h.classes(ctx, teacherID)
	if err != nil {
		return CalendarResponse{}, err
	}
	if err := h.describeLive(ctx, events); err != nil {
		return CalendarResponse{}, err
	}

	return CalendarResponse{
		Classes:        classes,
		WeekStart:      weekStart.Format("2006-01-02"),
		Today:          now.Format("2006-01-02"),
		Settings:       settings,
		Events:         events,
		Upcoming:       upcoming,
		MeetingLinks:   links,
		RecurringRules: rules,
	}, nil
}

// Taken is what the teacher's own calendar has between from and to, or "" when it is free. The lessons of the school's
// timetable are left out, since a live class may be one of them; except is the event being moved.
func Taken(ctx context.Context, pool *pgxpool.Pool, teacher int64, from, to time.Time, except string) (string, error) {
	h := &Handler{pool: pool}
	events, err := h.weekEvents(ctx, dbgen.New(pool), teacher, mondayOf(from))
	if err != nil {
		return "", err
	}
	for _, e := range events {
		if e.Source != sourceTimetable && e.ID != except && from.Before(e.StartsAt.Add(time.Duration(e.DurationMinutes)*time.Minute)) && to.After(e.StartsAt) {
			return e.Title, nil
		}
	}
	return "", nil
}

func (h *Handler) weekEvents(ctx context.Context, q *dbgen.Queries, teacherID int64, weekStart time.Time) ([]Event, error) {
	weekEnd := weekStart.AddDate(0, 0, 7)
	out := []Event{}

	// 1. Custom teacher calendar events (projecting weekly recurring items into this week).
	calRows, err := q.ListTeacherCalendarEvents(ctx, dbgen.ListTeacherCalendarEventsParams{
		UserID: teacherID,
		FromAt: pgtype.Timestamptz{Time: weekStart, Valid: true},
		ToAt:   pgtype.Timestamptz{Time: weekEnd, Valid: true},
	})
	if err != nil {
		return nil, fmt.Errorf("list calendar events: %w", err)
	}
	for _, r := range calRows {
		start := r.StartsAt.Time.In(kampala)
		if r.Weekly {
			dayIdx := (int(start.Weekday()) + 6) % 7
			start = time.Date(weekStart.Year(), weekStart.Month(), weekStart.Day()+dayIdx, start.Hour(), start.Minute(), 0, 0, kampala)
		}
		id := r.ID
		out = append(out, Event{
			ID:              fmt.Sprintf("cal:%d", r.ID),
			EventID:         &id,
			Source:          "calendar",
			Editable:        true,
			Title:           r.Title,
			Subtitle:        r.Subtitle,
			Category:        r.Category,
			StartsAt:        start,
			DurationMinutes: int(r.DurationMinutes),
			Weekly:          r.Weekly,
			MeetingLink:     r.MeetingLink,
			Icon:            r.Icon,
		})
	}

	// 2. Live sessions, open classes, bootcamps and 1-on-1 tutoring bookings in this week.
	schedRows, err := q.TeacherScheduleRange(ctx, dbgen.TeacherScheduleRangeParams{
		TeacherID: teacherID,
		FromAt:    pgtype.Timestamptz{Time: weekStart, Valid: true},
		ToAt:      pgtype.Timestamptz{Time: weekEnd, Valid: true},
	})
	if err != nil {
		return nil, fmt.Errorf("list scheduled classes: %w", err)
	}
	for _, r := range schedRows {
		cat := "school"
		switch r.Source {
		case "tutoring", "tutoring_session":
			cat = "tutoring"
		case "open_class":
			if strings.Contains(strings.ToLower(r.Kind), "group") {
				cat = "instant"
			}
		}
		title := r.Subject
		if title == "" {
			title = r.Title
		}
		subtitle := r.Kind
		if r.Title != "" && r.Title != title {
			subtitle = r.Title
		}
		out = append(out, Event{
			ID:              fmt.Sprintf("%s:%d", r.Source, r.ItemID),
			Source:          r.Source,
			Editable:        false,
			Title:           title,
			Subtitle:        subtitle,
			Category:        cat,
			StartsAt:        r.StartsAt.Time.In(kampala),
			DurationMinutes: int(r.DurationMinutes),
			MeetingLink:     r.MeetingLink,
		})
	}

	// 3. The lessons on the timetable of the teacher's school, with those they cover that week.
	lessons, err := schooltimetable.TeacherWeek(ctx, h.pool, teacherID, weekStart)
	if err != nil {
		return nil, err
	}
	for _, l := range lessons {
		out = append(out, timetableEvent(l))
	}

	slices.SortStableFunc(out, func(a, b Event) int {
		if !a.StartsAt.Equal(b.StartsAt) {
			if a.StartsAt.Before(b.StartsAt) {
				return -1
			}
			return 1
		}
		return strings.Compare(a.ID, b.ID)
	})
	return out, nil
}

// timetableEvent is a lesson of the school's timetable on the calendar: where and for whom under its name.
func timetableEvent(l schooltimetable.DatedLesson) Event {
	under := []string{}
	if l.Class != l.Name {
		under = append(under, l.Class)
	}
	if l.Room != "" {
		under = append(under, l.Room)
	}
	if l.Cover {
		under = append(under, "Cover")
	}
	return Event{
		ID:              fmt.Sprintf("%s:%d:%s", sourceTimetable, l.ID, l.Date.Format(time.DateOnly)),
		Source:          sourceTimetable,
		Title:           l.Name,
		Subtitle:        strings.Join(under, " · "),
		Category:        "school",
		StartsAt:        time.Date(l.Date.Year(), l.Date.Month(), l.Date.Day(), l.Start/60, l.Start%60, 0, 0, kampala),
		DurationMinutes: l.End - l.Start,
		Weekly:          !l.Cover,
	}
}
