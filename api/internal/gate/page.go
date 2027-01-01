// Package gate serves Attendance & QR Access (school admin › Attendance): a school day's registers, gate and lesson
// scans, staff leave and attendance notices, with the week before and four weeks of trend. Every figure is the
// school's records plus what was brought forward for that day. Only the school's leaders and registrar see it.
package gate

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pagePath   = "/api/v1/schools/{school}/attendance/"
	trendWeeks = 5
	liveRows   = 3
	// alertRows and staffRows bound the day's lists; the design shows the first alerts until View All.
	alertRows = 50
	staffRows = 300
)

// Photos gives people's profile photo links.
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

type Handler struct {
	pool        *pgxpool.Pool
	badgeKey    []byte
	q           *dbgen.Queries
	photos      Photos
	requireUser func(http.Handler) http.Handler
	zone        *time.Location
}

// NewHandler serves Attendance and the QR Scanner. badgeKey signs and checks QR badges.
func NewHandler(pool *pgxpool.Pool, photos Photos, requireUser func(http.Handler) http.Handler, badgeKey []byte) *Handler {
	zone, err := time.LoadLocation("Africa/Kampala")
	if err != nil {
		zone = time.FixedZone("EAT", 3*60*60)
	}
	return &Handler{pool: pool, badgeKey: badgeKey, q: dbgen.New(pool), photos: photos, requireUser: requireUser, zone: zone}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pagePath, h.page)
		r.Get(scannerPath, h.scanner)
		r.Post(scansPath, h.scan)
		r.Get(peoplePath, h.people)
		r.Get(badgesPath, h.badges)
	})
}

var viewers = append(append([]string{}, roles.Leaders...), "registrar")

func (h *Handler) school(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	held, err := h.q.AttendanceViewerRoles(r.Context(), dbgen.AttendanceViewerRolesParams{InstitutionID: id, UserID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		serverError(w, "viewer roles", err)
		return 0, false
	}
	for _, role := range held {
		if slices.Contains(viewers, role) {
			return id, true
		}
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar see its attendance.")
	return 0, false
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("attendance: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

type rate struct {
	Now    *float64 `json:"now"`
	Before *float64 `json:"before"`
}

type count struct {
	Now    int64 `json:"now"`
	Before int64 `json:"before"`
}

type gradeOut struct {
	Grade    string `json:"grade"`
	Enrolled int64  `json:"enrolled"`
	Present  int64  `json:"present"`
	Late     int64  `json:"late"`
	Absent   int64  `json:"absent"`
}

type scanOut struct {
	Name     string    `json:"name"`
	Role     string    `json:"role"`
	Place    string    `json:"place"`
	Mode     string    `json:"mode"`
	Result   string    `json:"result"`
	At       time.Time `json:"at"`
	PhotoURL *string   `json:"photo_url"`
}

type alertOut struct {
	Kind     string    `json:"kind"`
	Audience string    `json:"audience"`
	Title    string    `json:"title"`
	Body     string    `json:"body"`
	At       time.Time `json:"at"`
}

type trendOut struct {
	Date     string   `json:"date"`
	Students *float64 `json:"students"`
	Teachers *float64 `json:"teachers"`
}

// figures are a day's records with what was brought forward added.
type figures map[string]int64

func (f figures) of(key string) int64 { return f[key] }

func pct(num, den int64) *float64 {
	if den <= 0 {
		return nil
	}
	v := math.Round(1000*float64(num)/float64(den)) / 10
	return &v
}

func (h *Handler) day(r *http.Request) (time.Time, error) {
	raw := r.URL.Query().Get("date")
	if raw == "" {
		now := time.Now().In(h.zone)
		return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC), nil
	}
	return time.Parse(time.DateOnly, raw)
}

// previousSchoolDay is the weekday before day.
func previousSchoolDay(day time.Time) time.Time {
	d := day.AddDate(0, 0, -1)
	for d.Weekday() == time.Saturday || d.Weekday() == time.Sunday {
		d = d.AddDate(0, 0, -1)
	}
	return d
}

func (h *Handler) figuresFor(ctx context.Context, school int64, days []time.Time) ([]figures, error) {
	names := make([]string, len(days))
	for i, d := range days {
		names[i] = d.Format(time.DateOnly)
	}
	held, err := h.q.AttendanceBroughtForward(ctx, dbgen.AttendanceBroughtForwardParams{SchoolID: school, Days: names})
	if err != nil {
		return nil, err
	}
	out := make([]figures, len(days))
	for i, d := range days {
		rec, err := DayRecords(ctx, h.q, school, d)
		if err != nil {
			return nil, err
		}
		out[i] = figures(rec)
	}
	for _, b := range held {
		parts := strings.SplitN(b.Measure, ":", 3)
		if len(parts) != 3 {
			continue
		}
		if i := slices.Index(names, parts[1]); i >= 0 {
			out[i][parts[2]] += b.Amount
		}
	}
	return out, nil
}

func grades(f figures) []gradeOut {
	byGrade := map[string]*gradeOut{}
	for key, n := range f {
		parts := strings.Split(key, ":")
		if len(parts) != 3 || parts[0] != "grade" {
			continue
		}
		g, ok := byGrade[parts[1]]
		if !ok {
			g = &gradeOut{Grade: parts[1]}
			byGrade[parts[1]] = g
		}
		switch parts[2] {
		case "enrolled":
			g.Enrolled += n
		case "present":
			g.Present += n
		case "late":
			g.Late += n
		case "absent":
			g.Absent += n
		}
	}
	out := make([]gradeOut, 0, len(byGrade))
	for _, g := range byGrade {
		if g.Enrolled > 0 {
			out = append(out, *g)
		}
	}
	slices.SortFunc(out, func(a, b gradeOut) int {
		return cmp.Or(cmp.Compare(gradeRank(a.Grade), gradeRank(b.Grade)), cmp.Compare(a.Grade, b.Grade))
	})
	return out
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	day, err := h.day(r)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_date", "Give the day as YYYY-MM-DD.")
		return
	}
	ctx := r.Context()
	days := make([]time.Time, trendWeeks)
	for i := range days {
		days[i] = day.AddDate(0, 0, -7*(trendWeeks-1-i))
	}
	all, err := h.figuresFor(ctx, school, days)
	if err != nil {
		serverError(w, "figures", err)
		return
	}
	now, before := all[trendWeeks-1], all[trendWeeks-2]
	live, err := h.live(ctx, school, day)
	if err != nil {
		serverError(w, "live", err)
		return
	}
	alerts, err := h.alerts(ctx, school, day)
	if err != nil {
		serverError(w, "alerts", err)
		return
	}
	staff, err := h.staff(ctx, school, day)
	if err != nil {
		serverError(w, "staff", err)
		return
	}
	notices, err := h.q.AttendanceNoticeCounts(ctx, dbgen.AttendanceNoticeCountsParams{SchoolID: school, Day: pgDay(day)})
	if err != nil {
		serverError(w, "notices", err)
		return
	}
	trend := make([]trendOut, len(all))
	for i, f := range all {
		trend[i] = trendOut{Date: days[i].Format(time.DateOnly)}
		if f.registersTaken() {
			trend[i].Students = pct(f.of("students_present"), f.of("students_total"))
		}
		if f.teachersSeen() {
			trend[i].Teachers = pct(f.of("teachers_on_time")+f.of("teachers_late"), f.of("teachers_total"))
		}
	}
	var absentTeachers int64
	if now.teachersSeen() {
		absentTeachers = max(0, now.of("teachers_total")-now.of("teachers_on_time")-now.of("teachers_late")-now.of("teachers_leave"))
	}
	both := func(num, den string) rate {
		return rate{Now: pct(now.of(num), now.of(den)), Before: pct(before.of(num), before.of(den))}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"school":   school,
		"date":     day.Format(time.DateOnly),
		"previous": previousSchoolDay(day).Format(time.DateOnly),
		"students": map[string]int64{"total": now.of("students_total"), "present": now.of("students_present"),
			"late": now.of("students_late"), "absent": now.of("students_absent")},
		"teachers": map[string]int64{"total": now.of("teachers_total"), "on_time": now.of("teachers_on_time"),
			"late": now.of("teachers_late"), "absent": absentTeachers, "on_leave": now.of("teachers_leave")},
		"check_ins": now.of("check_ins"),
		"gate_rate": both("students_in", "students_present"),
		"trend":     trend,
		"punctuality": map[string]rate{
			"students": both("students_on_time", "students_in"),
			"teachers": both("teacher_lessons_on_time", "teacher_lessons"),
		},
		"grades": grades(now),
		"gate": map[string]int64{"entries": now.of("gate_in"), "exits": now.of("gate_out"), "on_campus": now.of("on_campus"),
			"bus_arrivals": now.of("bus_in"), "bus_departures": now.of("bus_out")},
		"live":   live,
		"alerts": alerts,
		"staff":  staff,
		"insights": map[string]any{
			"lesson":         both("lesson_ok", "lesson_checks"),
			"commute":        both("commute_on_time", "commute_riders"),
			"clocked_out":    both("students_out", "students_in"),
			"on_leave":       now.of("teachers_leave"),
			"absent":         now.of("students_absent") + absentTeachers,
			"incidents":      count{Now: now.of("incidents"), Before: before.of("incidents")},
			"health_reports": now.of("health_reports"),
		},
		"comms": map[string]any{"parents": now.of("parent_notices"), "teachers": now.of("teacher_notices"),
			"announcement": notices.Announcement},
	})
}

func (h *Handler) live(ctx context.Context, school int64, day time.Time) ([]scanOut, error) {
	rows, err := h.q.AttendanceLatestScans(ctx, dbgen.AttendanceLatestScansParams{SchoolID: school, Day: pgDay(day), N: liveRows})
	if err != nil {
		return nil, err
	}
	ids := make([]int64, len(rows))
	for i, s := range rows {
		ids[i] = s.PersonID
	}
	links, err := h.photos.Links(ctx, ids)
	if err != nil {
		return nil, errors.Join(errors.New("photos"), err)
	}
	out := make([]scanOut, len(rows))
	for i, s := range rows {
		out[i] = scanOut{Name: s.FullName, Role: s.PersonRole, Place: s.Place, Mode: s.Mode, Result: s.Result, At: s.ScannedAt.Time}
		if link, ok := links[s.PersonID]; ok {
			out[i].PhotoURL = &link
		}
	}
	return out, nil
}

type staffOut struct {
	Name    string     `json:"name"`
	Status  string     `json:"status"`
	Arrived *time.Time `json:"arrived"`
}

// staff is each teacher's day: on leave, in on time or late (with when they came through the gate), or not in yet.
func (h *Handler) staff(ctx context.Context, school int64, day time.Time) ([]staffOut, error) {
	rows, err := h.q.AttendanceStaffDay(ctx, dbgen.AttendanceStaffDayParams{SchoolID: school, Day: pgDay(day), TeacherRoles: TeachingStaff, N: staffRows})
	if err != nil {
		return nil, err
	}
	out := make([]staffOut, len(rows))
	for i, r := range rows {
		out[i] = staffOut{Name: r.FullName, Status: "not_in"}
		switch {
		case r.OnLeave:
			out[i].Status = "leave"
		case r.Arrival == "ok":
			out[i].Status = "on_time"
		case r.Arrival == "late":
			out[i].Status = "late"
		}
		if r.Arrived.Valid && !r.OnLeave {
			at := r.Arrived.Time
			out[i].Arrived = &at
		}
	}
	return out, nil
}

func (h *Handler) alerts(ctx context.Context, school int64, day time.Time) ([]alertOut, error) {
	rows, err := h.q.AttendanceNoticesDay(ctx, dbgen.AttendanceNoticesDayParams{SchoolID: school, Day: pgDay(day), N: alertRows})
	if err != nil {
		return nil, err
	}
	out := make([]alertOut, len(rows))
	for i, n := range rows {
		out[i] = alertOut{Kind: n.Kind, Audience: n.Audience, Title: n.Title, Body: n.Body, At: n.SentAt.Time}
	}
	return out, nil
}
