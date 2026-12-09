package gate

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type lessonOut struct {
	Class   string    `json:"class"`
	Subject string    `json:"subject"`
	Teacher string    `json:"teacher"`
	Room    string    `json:"room"`
	Due     time.Time `json:"due"`
}

type recentOut struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Mode      string    `json:"mode"`
	Result    string    `json:"result"`
	ScannedAt time.Time `json:"scanned_at"`
}

type scannerOut struct {
	School string        `json:"school"`
	Lesson *lessonOut    `json:"lesson"`
	Today  scannerCounts `json:"today"`
	Recent []recentOut   `json:"recent"`
}

type scannerCounts struct {
	Ok     int64 `json:"ok"`
	Late   int64 `json:"late"`
	Denied int64 `json:"denied"`
}

func clockOf(at time.Time) pgtype.Time {
	return pgtype.Time{Microseconds: int64(at.Hour()*3600+at.Minute()*60+at.Second()) * 1e6, Valid: true}
}

func weekday(at time.Time) int32 { return int32((int(at.Weekday()) + 6) % 7) }

// scanner is the scanner's screen: the school, the lesson a Lesson Check is for, and what this scanner did today.
func (h *Handler) scanner(w http.ResponseWriter, r *http.Request) {
	school, ok := h.member(w, r, scanners, "Only the school's staff can run the scanner.")
	if !ok {
		return
	}
	ctx := r.Context()
	now := time.Now().In(h.zone)
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, h.zone)
	me := identity.UserFrom(ctx).ID
	name, err := h.q.SchoolName(ctx, school)
	if err != nil {
		serverError(w, "school name", err)
		return
	}
	out := scannerOut{School: name, Recent: []recentOut{}}
	l, err := h.q.SchoolLessonNow(ctx, dbgen.SchoolLessonNowParams{SchoolID: school, DayOfWeek: weekday(now), OnDate: pgDay(day), AtTime: clockOf(now), ViewerID: me})
	switch {
	case err == nil:
		due := day.Add(time.Duration(l.StartMinute) * time.Minute)
		out.Lesson = &lessonOut{Class: l.ClassTitle, Subject: l.Subject, Teacher: l.Teacher, Room: l.Room, Due: due}
	case !errors.Is(err, pgx.ErrNoRows):
		serverError(w, "lesson now", err)
		return
	}
	by := pgtype.Int8{Int64: me, Valid: true}
	counts, err := h.q.ScannerToday(ctx, dbgen.ScannerTodayParams{SchoolID: school, ScannerID: by, Day: pgDay(day)})
	if err != nil {
		serverError(w, "scanner today", err)
		return
	}
	out.Today = scannerCounts{Ok: counts.Ok, Late: counts.Late, Denied: counts.Denied}
	recent, err := h.q.ScannerRecent(ctx, dbgen.ScannerRecentParams{SchoolID: school, ScannerID: by, Day: pgDay(day), N: recentRows})
	if err != nil {
		serverError(w, "scanner recent", err)
		return
	}
	for _, x := range recent {
		out.Recent = append(out.Recent, recentOut{ID: x.ID, Name: x.FullName, Mode: x.Mode, Result: x.Result, ScannedAt: x.ScannedAt.Time})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// rowPerson is a listed learner or teacher in the shape a scan names them.
func rowPerson(id int64, name string, student bool, homeClass, subject string) dbgen.ScanPersonRow {
	role := "teacher"
	if student {
		role = "student"
	}
	return dbgen.ScanPersonRow{ID: id, FullName: name, Role: role, HomeClass: homeClass, Subject: subject}
}

type personRow struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Role   string `json:"role"`
	Detail string `json:"detail"`
}

// people finds the learners and teachers a manual check-in may be for.
func (h *Handler) people(w http.ResponseWriter, r *http.Request) {
	school, ok := h.member(w, r, scanners, "Only the school's staff can run the scanner.")
	if !ok {
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	out := []personRow{}
	if len([]rune(q)) >= minQuery {
		rows, err := h.q.ScanSearch(r.Context(), dbgen.ScanSearchParams{SchoolID: school, TeacherRoles: TeachingStaff, Q: likeSafe(q), N: peopleRows})
		if err != nil {
			serverError(w, "scan search", err)
			return
		}
		for _, x := range rows {
			p := rowPerson(x.ID, x.FullName, x.Student, x.HomeClass, x.Subject)
			out = append(out, personRow{ID: p.ID, Name: p.FullName, Role: p.Role, Detail: detail(p)})
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

// likeSafe stops a search's own % and _ from acting as wildcards.
func likeSafe(q string) string {
	return strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(q)
}

type badgeOut struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Role   string `json:"role"`
	Detail string `json:"detail"`
	Code   string `json:"code"`
}

// badges are the QR badges to print: every learner and teacher on the roll whose badge is in use. Only the school's
// leaders and registrar print them.
func (h *Handler) badges(w http.ResponseWriter, r *http.Request) {
	school, ok := h.member(w, r, viewers, "Only the school's leaders and registrar print QR badges.")
	if !ok {
		return
	}
	rows, err := h.q.BadgeRoll(r.Context(), dbgen.BadgeRollParams{SchoolID: school, TeacherRoles: TeachingStaff, N: badgeRows})
	if err != nil {
		serverError(w, "badge roll", err)
		return
	}
	out := make([]badgeOut, 0, len(rows))
	for _, x := range rows {
		p := rowPerson(x.ID, x.FullName, x.Student, x.HomeClass, x.Subject)
		code := EncodeBadge(h.badgeKey, Badge{School: school, Person: x.ID, Version: x.Version})
		out = append(out, badgeOut{ID: x.ID, Name: x.FullName, Role: p.Role, Detail: detail(p), Code: code})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}
