package gate

// The QR Scanner (school admin › Scan): a scanner at the gate or in a lesson reads a person's signed badge, or a
// member of staff checks someone in by hand with a reason. Each scan is judged against the school's day, recorded
// once (an offline scanner may send it again), marks a learner's register from the gate, and tells the family.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	scannerPath = "/api/v1/schools/{school}/scanner/"
	scansPath   = "/api/v1/schools/{school}/scanner/scans/"
	peoplePath  = "/api/v1/schools/{school}/scanner/people/"
	badgesPath  = "/api/v1/schools/{school}/badges/"
	recentRows  = 5
	peopleRows  = 8
	badgeRows   = 2000
	// An offline scanner may send scans up to three days old; a clock a little ahead is forgiven.
	oldestScan  = 72 * time.Hour
	clockAhead  = 2 * time.Minute
	minReason   = 3
	maxReason   = 300
	minQuery    = 2
	notifyKind  = "attendance"
	familyLink  = "/family/attendance"
	notABadge   = "Not a Maple badge • Check the badge or check in by hand"
	otherSchool = "Badge from another school • Send to the front office"
)

// scanners are the staff who may run the scanner: the school's leaders, teachers and registrar.
var scanners = roles.Staff

var modeName = map[string]string{"entry": "gate entry", "exit": "gate exit", "lesson": "lesson check"}

type personOut struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Detail string `json:"detail"`
	Role   string `json:"role"`
	Photo  string `json:"photo"`
}

type scanOutcome struct {
	Result    string     `json:"result"`
	Message   string     `json:"message"`
	Duplicate bool       `json:"duplicate"`
	Mode      string     `json:"mode"`
	ScannedAt time.Time  `json:"scanned_at"`
	Person    *personOut `json:"person"`
}

type scanRequest struct {
	Code      string     `json:"code"`
	Person    int64      `json:"person"`
	Reason    string     `json:"reason"`
	Mode      string     `json:"mode"`
	ClientKey string     `json:"client_key"`
	ScannedAt *time.Time `json:"scanned_at"`
}

// member checks the signed-in person holds one of the roles at the school.
func (h *Handler) member(w http.ResponseWriter, r *http.Request, allowed []string, refusal string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || id <= 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return 0, false
	}
	held, err := h.q.AttendanceViewerRoles(r.Context(), dbgen.AttendanceViewerRolesParams{InstitutionID: id, UserID: identity.UserFrom(r.Context()).ID})
	if err != nil {
		serverError(w, "scanner roles", err)
		return 0, false
	}
	if slices.ContainsFunc(held, func(role string) bool { return slices.Contains(allowed, role) }) {
		return id, true
	}
	httpx.WriteError(w, http.StatusForbidden, "permission_denied", refusal)
	return 0, false
}

func pgTime(at time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: at, Valid: true} }

func detail(p dbgen.ScanPersonRow) string {
	switch {
	case p.Role == "student" && p.HomeClass != "":
		return p.HomeClass + " • Student"
	case p.Role == "student":
		return "Student"
	case p.Subject != "":
		return p.Subject + " Teacher"
	default:
		return "Teacher"
	}
}

func (r scanRequest) check(now time.Time) (time.Time, string) {
	if _, ok := modeName[r.Mode]; !ok {
		return time.Time{}, "Choose Gate Entry, Gate Exit or Lesson Check."
	}
	if n := len(r.ClientKey); n < 8 || n > 80 {
		return time.Time{}, "Each scan needs a key of 8 to 80 characters."
	}
	if (r.Code == "") == (r.Person == 0) {
		return time.Time{}, "Scan a badge, or choose a person to check in by hand."
	}
	if r.Person != 0 {
		if n := len([]rune(strings.TrimSpace(r.Reason))); n < minReason || n > maxReason {
			return time.Time{}, "Give a reason for checking someone in by hand."
		}
	}
	at := now
	if r.ScannedAt != nil {
		at = *r.ScannedAt
	}
	if at.Before(now.Add(-oldestScan)) || at.After(now.Add(clockAhead)) {
		return time.Time{}, "That scan is too old to record, or its time is in the future."
	}
	return at, ""
}

func (h *Handler) scan(w http.ResponseWriter, r *http.Request) {
	school, ok := h.member(w, r, scanners, "Only the school's staff can run the scanner.")
	if !ok {
		return
	}
	var req scanRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the scan as JSON.")
		return
	}
	at, problem := req.check(time.Now())
	if problem != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", problem)
		return
	}
	at = at.In(h.zone)
	person := req.Person
	var badge *Badge
	if req.Code != "" {
		b, err := DecodeBadge(h.badgeKey, req.Code)
		if err != nil || b.School != school {
			msg := notABadge
			if err == nil {
				msg = otherSchool
			}
			httpx.WriteJSON(w, http.StatusOK, scanOutcome{Result: "denied", Message: msg, Mode: req.Mode, ScannedAt: at})
			return
		}
		badge, person = &b, b.Person
	}
	var out scanOutcome
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		out, err = h.record(r.Context(), dbgen.New(tx), school, person, badge, req, at)
		return err
	})
	if err != nil {
		serverError(w, "record scan", err)
		return
	}
	if out.Person != nil {
		links, err := h.photos.Links(r.Context(), []int64{out.Person.ID})
		if err == nil {
			out.Person.Photo = links[out.Person.ID]
		}
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// record judges and records one scan inside the caller's transaction.
func (h *Handler) record(ctx context.Context, q *dbgen.Queries, school, personID int64, badge *Badge, req scanRequest, at time.Time) (scanOutcome, error) {
	out := scanOutcome{Mode: req.Mode, ScannedAt: at}
	p, err := q.ScanPerson(ctx, dbgen.ScanPersonParams{TeacherRoles: TeachingStaff, SchoolID: school, PersonID: personID})
	if errors.Is(err, pgx.ErrNoRows) {
		out.Result, out.Message = "denied", notABadge
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("person: %w", err)
	}
	out.Person = &personOut{ID: p.ID, Name: p.FullName, Detail: detail(p), Role: p.Role}
	s := Scan{Role: p.Role, Mode: req.Mode, At: at, Manual: badge == nil}
	if p.Role == "" {
		out.Person = nil
	}
	if badge != nil {
		state, err := q.BadgeState(ctx, dbgen.BadgeStateParams{SchoolID: school, PersonID: personID})
		if err != nil {
			return out, fmt.Errorf("badge: %w", err)
		}
		if state.RevokedAt.Valid {
			revoked := state.RevokedAt.Time.In(h.zone)
			s.Revoked = &revoked
		}
		s.Replaced = badge.Version != state.Version
	}
	day := time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, h.zone)
	if p.Role != "" && req.Mode == "lesson" {
		l, err := q.LessonFor(ctx, dbgen.LessonForParams{
			SchoolID: school, DayOfWeek: int32((int(at.Weekday()) + 6) % 7), OnDate: pgDay(day),
			AtTime: pgtype.Time{Microseconds: int64(at.Hour()*3600+at.Minute()*60+at.Second()) * 1e6, Valid: true}, PersonID: personID,
		})
		if err == nil {
			s.Lesson = &Lesson{SlotID: l.ID, ClassID: l.AssignedClassID, Class: l.ClassTitle, Subject: l.Subject, Room: l.Room, Teacher: l.Teacher, Start: int(l.StartMinute)}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return out, fmt.Errorf("lesson: %w", err)
		}
	}
	if earlier, done, err := h.earlier(ctx, q, school, personID, s, day); err != nil || done {
		if done {
			out.Result, out.Message, out.Duplicate = earlier.Result, earlier.Message, true
		}
		return out, err
	}
	hours, err := q.GateHours(ctx, school)
	if err != nil {
		return out, fmt.Errorf("hours: %w", err)
	}
	if p.Role == "student" && req.Mode == "entry" && at.Hour()*60+at.Minute() > int(hours.StudentsDue) {
		monday := day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
		if s.LateThisWeek, err = q.LateEntriesThisWeek(ctx, dbgen.LateEntriesThisWeekParams{SchoolID: school, PersonID: personID, WeekStart: pgDay(monday), Before: pgTime(at)}); err != nil {
			return out, fmt.Errorf("late this week: %w", err)
		}
	}
	v := Judge(s, Hours{StudentsDue: int(hours.StudentsDue), StaffDue: int(hours.StaffDue), Dismissal: int(hours.Dismissal), Grace: int(hours.GraceMinutes)})
	out.Result, out.Message = v.Result, v.Message
	if p.Role == "" {
		// Someone not on the roll has nothing here to record against.
		return out, nil
	}
	return h.store(ctx, q, school, p, s, v, req, day, out)
}

// earlier answers a scan already counted: the same scan sent again, or the same person scanned twice for one thing.
func (h *Handler) earlier(ctx context.Context, q *dbgen.Queries, school, person int64, s Scan, day time.Time) (Verdict, bool, error) {
	if s.Revoked != nil || s.Replaced || s.Role == "" || (s.Mode == "lesson" && s.Lesson == nil) {
		return Verdict{}, false, nil
	}
	class := pgtype.Int8{}
	if s.Lesson != nil {
		class = pgtype.Int8{Int64: s.Lesson.ClassID, Valid: true}
	}
	e, err := q.EarlierScan(ctx, dbgen.EarlierScanParams{SchoolID: school, PersonID: person, Mode: s.Mode, Day: pgDay(day), ClassID: class})
	if errors.Is(err, pgx.ErrNoRows) {
		return Verdict{}, false, nil
	}
	if err != nil {
		return Verdict{}, false, fmt.Errorf("earlier scan: %w", err)
	}
	when := e.ScannedAt.Time.In(h.zone).Format("3:04 PM")
	return Verdict{Result: e.Result, Message: "Already scanned for " + modeName[s.Mode] + " at " + when + " • Not counted twice"}, true, nil
}

// store records the scan, marks the register from the gate, raises the day's notice and tells the family.
func (h *Handler) store(ctx context.Context, q *dbgen.Queries, school int64, p dbgen.ScanPersonRow, s Scan, v Verdict, req scanRequest, day time.Time, out scanOutcome) (scanOutcome, error) {
	scanner := pgtype.Int8{Int64: identity.UserFrom(ctx).ID, Valid: true}
	class := pgtype.Int8{}
	if s.Lesson != nil {
		class = pgtype.Int8{Int64: s.Lesson.ClassID, Valid: true}
	}
	reason := pgtype.Text{}
	if s.Manual {
		reason = pgtype.Text{String: strings.TrimSpace(req.Reason), Valid: true}
	}
	_, err := q.RecordScan(ctx, dbgen.RecordScanParams{
		SchoolID: school, PersonID: p.ID, PersonRole: p.Role, Mode: req.Mode, Result: v.Result, ClassID: class,
		ManualReason: reason, ScannedAt: pgTime(s.At), ScannedBy: scanner, ClientKey: req.ClientKey,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// Sent before: the first answer stands and nothing is told twice.
		out.Duplicate = true
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("record: %w", err)
	}
	if p.Role == "student" && req.Mode == "entry" && v.Result != "denied" {
		if err := h.markRegister(ctx, q, school, p.ID, day, v.Result, scanner); err != nil {
			return out, err
		}
	}
	if err := h.notice(ctx, q, school, p, s, v); err != nil {
		return out, err
	}
	if p.Role == "student" && req.Mode != "lesson" && v.Result != "denied" {
		verb := map[string]string{"entry": "arrived at school", "exit": "left school"}[req.Mode]
		note := inbox.Note{Kind: notifyKind, Title: p.FullName + " " + verb, Body: s.At.Format("3:04 PM") + " • " + strings.TrimPrefix(v.Message, "Manual check-in • "), Link: familyLink}
		if err := inbox.NotifyParents(ctx, q, p.ID, note); err != nil {
			return out, err
		}
	}
	return out, nil
}

func (h *Handler) markRegister(ctx context.Context, q *dbgen.Queries, school, student int64, day time.Time, result string, by pgtype.Int8) error {
	term, err := q.ActiveTerm(ctx, dbgen.ActiveTermParams{InstitutionID: school, OnDate: pgDay(day)})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("term: %w", err)
	}
	var closed schoolterm.Closed
	if err := schoolterm.Open(ctx, q, term); errors.As(err, &closed) {
		return nil // the scan is kept; the closed term's register isn't touched
	} else if err != nil {
		return err
	}
	status := map[string]string{"ok": "present", "late": "late"}[result]
	if err := q.RegisterFromGate(ctx, dbgen.RegisterFromGateParams{SchoolID: school, TermID: term, StudentID: student, Day: pgDay(day), Status: status, RecordedBy: by}); err != nil {
		return fmt.Errorf("register: %w", err)
	}
	return nil
}

// notice adds the day's alert a scan raises: a learner late or leaving early (to the parent), a lesson started late
// (to the teacher), or a refused badge (to the office).
func (h *Handler) notice(ctx context.Context, q *dbgen.Queries, school int64, p dbgen.ScanPersonRow, s Scan, v Verdict) error {
	var audience, title, body string
	switch v.Alert {
	case "late":
		audience, title, body = "parent", p.FullName+" – Late", "Auto alert sent to parent"
	case "early_exit":
		audience, title, body = "parent", p.FullName+" – Left early", "Auto alert sent to parent"
	case "lesson":
		audience, title, body = "teacher", p.FullName+" – Lesson started late", v.Message
	case "denied":
		audience, title, body = "office", p.FullName+" – Badge refused", strings.Split(v.Message, " • ")[0]
	default:
		return nil
	}
	err := q.AddAttendanceNotice(ctx, dbgen.AddAttendanceNoticeParams{
		SchoolID: school, Audience: audience, Kind: v.Alert, Title: title, Body: body,
		PersonID: pgtype.Int8{Int64: p.ID, Valid: true}, SentAt: pgTime(s.At),
	})
	if err != nil {
		return fmt.Errorf("notice: %w", err)
	}
	return nil
}
