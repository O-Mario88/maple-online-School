package livesessions

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/msteams"
	"github.com/O-Mario88/maple-online-School/api/internal/recordingfile"
)

const (
	prefix          = "/api/v1/live-sessions/"
	sessionsPrefix  = prefix + "live-session/"
	remindersPrefix = prefix + "session-reminder/"
	recoveryPrefix  = prefix + "missed-recovery/"
)

// Store is what the handler needs from the database.
type Store interface {
	Viewer(ctx context.Context, userID int64, role string) (Viewer, error)
	ListSessions(ctx context.Context, v Viewer, status *string, page httpx.Page) ([]Session, int64, error)
	Session(ctx context.Context, v Viewer, id int64) (Session, error)
	MeetingLink(ctx context.Context, sessionID int64) (string, error)
	// RecordJoin puts a learner on the session's register the first time they join its room.
	RecordJoin(ctx context.Context, sessionID, studentID int64) error
	// KeepAttendance writes down who came to the live classes that have ended.
	KeepAttendance(ctx context.Context, now time.Time) (int, error)
	// RecordHost keeps when the class's teacher first opened the session's room.
	RecordHost(ctx context.Context, sessionID, teacherID int64) error
	Lesson(ctx context.Context, v Viewer, lessonID int64) (LessonRef, error)
	CreateSession(ctx context.Context, lesson LessonRef, d Draft) (int64, error)
	UpdateSession(ctx context.Context, sess Session, d Draft) error
	ClassToPlan(ctx context.Context, id int64) (LessonRef, error)
	// PlanSession adds a lesson to a class with its live class.
	PlanSession(ctx context.Context, class LessonRef, title string, d Draft) (int64, error)
	// EndSession keeps when the class ended and frees its time.
	EndSession(ctx context.Context, sessionID int64) error
	Reminders(ctx context.Context, sessionID int64) ([]Reminder, error)
	CreateReminder(ctx context.Context, sessionID int64, at time.Time) (Reminder, error)
	Reminder(ctx context.Context, id int64) (Reminder, error)
	DeleteReminder(ctx context.Context, id int64) error
	Recoveries(ctx context.Context, sess Session, everyone bool, learners []int64) ([]Recovery, error)
	AllRecoveries(ctx context.Context, v Viewer) ([]Recovery, error)
	Recovery(ctx context.Context, id int64) (Recovery, error)
	// Attended says whether a session has been held and whether a learner came to enough of it to need no catch-up.
	Attended(ctx context.Context, sessionID, studentID int64, now time.Time) (held, came bool, err error)
	Enrolled(ctx context.Context, classID, studentID int64) (bool, error)
	CreateRecovery(ctx context.Context, sess Session, studentID int64, summary string, recording *string) (Recovery, error)
	UpdateRecovery(ctx context.Context, rec Recovery, sess Session) (Recovery, error)
	// HostConsole loads what the host console shows for a session the viewer runs.
	HostConsole(ctx context.Context, sess Session) (HostConsole, error)
	// SetMeeting stores a meeting Maple made (its join link, provider and the provider's id) as the room link.
	SetMeeting(ctx context.Context, sessionID int64, link, provider, eventID string) error
	// TeamsToSync lists Teams classes that have ended and whose register hasn't been filled from Teams yet.
	TeamsToSync(ctx context.Context, now time.Time) ([]TeamsClass, error)
	// RecordTeamsAttendance fills the class's register from its attendance and marks it done.
	RecordTeamsAttendance(ctx context.Context, class TeamsClass, people []msteams.Attendee) error
	// GiveUpTeamsAttendance marks a class done without a report.
	GiveUpTeamsAttendance(ctx context.Context, sessionID int64) error
	// TeamsRecordingsToSync lists Teams classes that have ended and whose recordings haven't been saved yet.
	TeamsRecordingsToSync(ctx context.Context, now time.Time) ([]TeamsClass, error)
	// SaveTeamsRecordings saves stored recordings as the lesson's recorded lessons and marks the class done.
	SaveTeamsRecordings(ctx context.Context, c TeamsClass, saved []SavedRecording) error
	// ClassQuestions reads a session's questions as its teacher sees them.
	ClassQuestions(ctx context.Context, sess Session) (ClassQuestions, error)
	// AskClass writes a question for the class; its learners see it once it is opened.
	AskClass(ctx context.Context, sess Session, writer int64, in questionIn) error
	// ChangeClassQuestion holds the session's questions while one of them changes.
	ChangeClassQuestion(ctx context.Context, sess Session, id int64, change func(pgx.Tx, lockedQuestion) error) error
	// AttendanceSummary counts the live classes the viewer may see by day, week or month.
	AttendanceSummary(ctx context.Context, v Viewer, period string, n int, now time.Time) (AttendanceSummary, error)
}

// Handler serves live sessions, reminders and missed-session recovery.
type Handler struct {
	store       Store
	allowance   Allowance
	requireUser func(http.Handler) http.Handler
	teams       Meetings
	recordings  string // the folder Teams classes' recordings are kept in
	photos      Photos
}

// Photos signs links to the profile photos people uploaded (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// WithPhotos shows each learner's own profile photo on the host console.
func WithPhotos(p Photos) Option { return func(h *Handler) { h.photos = p } }

// Meetings makes a live session's online meeting (msteams.Client for Microsoft Teams).
type Meetings interface {
	Enabled() bool
	CreateMeeting(ctx context.Context, subject string, start, end time.Time) (msteams.Meeting, error)
	Attendance(ctx context.Context, meetingID string) ([]msteams.Attendee, error)
	Recordings(ctx context.Context, meetingID string) ([]msteams.Recording, error)
	DownloadRecording(ctx context.Context, meetingID, recordingID string, w io.Writer, max int64) (int64, error)
}

// Option configures a Handler.
type Option func(*Handler)

// WithTeams lets teachers have Maple make each session's Microsoft Teams meeting.
func WithTeams(m Meetings) Option { return func(h *Handler) { h.teams = m } }

// Allowance decides whether a learner may join one more live class (access.LiveAllowance: after the
// free month, two a week unless their plan or their school's has live classes).
type Allowance interface {
	AdmitLive(ctx context.Context, learner int64, class access.LiveClass) (bool, error)
}

func NewHandler(store Store, allowance Allowance, requireUser func(http.Handler) http.Handler, opts ...Option) *Handler {
	h := &Handler{store: store, allowance: allowance, requireUser: requireUser}
	for _, opt := range opts {
		opt(h)
	}
	return h
}

// Mount registers the routes. Other methods under /api/v1/live-sessions/
// get 405.
func (h *Handler) Mount(r chi.Router) {
	// A stored recording's link is its own key, so players without Maple's sign-in can stream it.
	r.Get(recordingfile.Path+"{file}", h.playRecording)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(sessionsPrefix, h.listSessions)
		r.Post(sessionsPrefix, h.createSession)
		r.Post(sessionsPrefix+"plan/", h.planSession)
		r.Post(sessionsPrefix+"provision-webinar/", h.provisionWebinar)
		r.Get(sessionsPrefix+"attendance-summary/", h.attendanceSummary)
		r.Post(prefix+"provision-webinar/", h.provisionWebinar)
		r.Get(sessionsPrefix+"{id}/", h.getSession)
		r.Patch(sessionsPrefix+"{id}/", h.updateSession)
		r.Post(sessionsPrefix+"{id}/join/", h.joinSession)
		r.Post(sessionsPrefix+"{id}/end/", h.endSession)
		r.Get(sessionsPrefix+"{id}/host/", h.hostConsole)
		r.Post(sessionsPrefix+"{id}/teams-meeting/", h.teamsMeeting)
		h.mountQuestions(r)
		r.Get(remindersPrefix, h.listReminders)
		r.Post(remindersPrefix, h.createReminder)
		r.Delete(remindersPrefix+"{id}/", h.deleteReminder)
		r.Get(recoveryPrefix, h.listRecoveries)
		r.Post(recoveryPrefix, h.createRecovery)
		r.Patch(recoveryPrefix+"{id}/", h.updateRecovery)
	})
	r.HandleFunc(prefix+"*", func(w http.ResponseWriter, _ *http.Request) {
		httpx.WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This action isn't available.")
	})
}

func (h *Handler) viewer(w http.ResponseWriter, r *http.Request) (Viewer, bool) {
	user := identity.UserFrom(r.Context())
	v, err := h.store.Viewer(r.Context(), user.ID, user.Role)
	if err != nil {
		serverError(w, "load viewer", err)
		return Viewer{}, false
	}
	return v, true
}

// visibleSession loads a session the viewer can see, writing 404 otherwise.
func (h *Handler) visibleSession(w http.ResponseWriter, r *http.Request, v Viewer, sessionID int64) (Session, bool) {
	s, err := h.store.Session(r.Context(), v, sessionID)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return Session{}, false
	}
	if err != nil {
		serverError(w, "get session", err)
		return Session{}, false
	}
	return s, true
}

// runSession loads a session the viewer runs, writing 404 or 403 otherwise.
func (h *Handler) runSession(w http.ResponseWriter, r *http.Request, v Viewer, sessionID int64) (Session, bool) {
	s, ok := h.visibleSession(w, r, v, sessionID)
	if ok && !v.runs(s.school, s.teacher) {
		forbidden(w, "Only the class's teacher or the school's leaders can do this.")
		return Session{}, false
	}
	return s, ok
}

// ---- sessions -----------------------------------------------------------------

func (h *Handler) listSessions(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var status *string
	if s := r.URL.Query().Get("status"); slices.Contains(sessionStatuses, s) {
		status = &s
	}
	page := httpx.ParsePage(r)
	items, count, err := h.store.ListSessions(r.Context(), v, status, page)
	if err != nil {
		serverError(w, "list sessions", err)
		return
	}
	httpx.WritePage(w, r, page, count, items)
}

func (h *Handler) getSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if s, ok := h.visibleSession(w, r, v, pathID(r)); ok {
		httpx.WriteJSON(w, http.StatusOK, s)
	}
}

func (h *Handler) joinSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	s, ok := h.visibleSession(w, r, v, pathID(r))
	if !ok {
		return
	}
	if !v.canJoin(s.school, s.teacher) {
		forbidden(w, "Only enrolled learners and the class's teachers can join the live room.")
		return
	}
	now := time.Now()
	if v.UserID == s.teacher && hostCame(s, now) {
		if err := h.store.RecordHost(r.Context(), s.ID, v.UserID); err != nil {
			serverError(w, "record the teacher coming", err)
			return
		}
	}
	link, err := h.store.MeetingLink(r.Context(), s.ID)
	if err != nil {
		serverError(w, "load meeting link", err)
		return
	}
	problem := joinProblem(s, now)
	if problem == "" && link == "" {
		problem = "This session has no room link yet."
	}
	if problem != "" {
		httpx.WriteError(w, http.StatusConflict, "not_open", problem)
		return
	}
	if v.Role == "student" {
		admitted, err := h.allowance.AdmitLive(r.Context(), v.UserID, access.SessionClass(s.ID))
		if err != nil {
			serverError(w, "check live allowance", err)
			return
		}
		if !admitted {
			httpx.WriteError(w, http.StatusForbidden, "live_limit", access.LiveLimitMessage)
			return
		}
		if err := h.store.RecordJoin(r.Context(), s.ID, v.UserID); err != nil {
			serverError(w, "record the join", err)
			return
		}
	}
	slog.Info("livesessions: join", "session", s.ID, "user", v.UserID, "role", v.Role)
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"meeting_link": link})
}

func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in SessionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	lesson, err := h.store.Lesson(r.Context(), v, in.Lesson)
	if errors.Is(err, ErrNotFound) {
		badRequest(w, "That lesson doesn't exist.")
		return
	}
	if err != nil {
		serverError(w, "get lesson", err)
		return
	}
	if !v.runs(lesson.School, lesson.Teacher) {
		forbidden(w, "Only the class's teacher or the school's leaders can run its live sessions.")
		return
	}
	d, msg := in.merge(newDraft(lesson.ScheduledAt))
	if msg != "" {
		badRequest(w, msg)
		return
	}
	newID, err := h.store.CreateSession(r.Context(), lesson, d)
	if errors.Is(err, ErrDuplicate) {
		badRequest(w, "This lesson already has a live session. Change that one instead.")
		return
	}
	if errors.Is(err, ErrClash) {
		clash(w)
		return
	}
	if err != nil {
		serverError(w, "create session", err)
		return
	}
	h.respondSession(w, r, v, newID, http.StatusCreated)
}

func (h *Handler) updateSession(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	s, ok := h.runSession(w, r, v, pathID(r))
	if !ok {
		return
	}
	var in SessionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "The request body must be JSON.")
		return
	}
	d, msg := in.merge(draftOf(s))
	if msg != "" {
		badRequest(w, msg)
		return
	}
	if problem := changeProblem(s, d, v.leads(s.school, s.teacher), time.Now()); problem != "" {
		httpx.WriteError(w, http.StatusConflict, "not_allowed_now", problem)
		return
	}
	d.By = identity.UserFrom(r.Context()).FullName
	err := h.store.UpdateSession(r.Context(), s, d)
	if refusedTime(w, err) {
		return
	}
	if err != nil {
		serverError(w, "update session", err)
		return
	}
	h.respondSession(w, r, v, s.ID, http.StatusOK)
}

// provisionWebinar used to hand out made-up Meet links. Until Google
// Workspace is connected, teachers paste their own link instead.
func (h *Handler) provisionWebinar(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteError(w, http.StatusServiceUnavailable, "not_configured",
		"Automatic meeting links aren't set up yet. Create a Google Meet or Zoom meeting and paste its link.")
}

func (h *Handler) respondSession(w http.ResponseWriter, r *http.Request, v Viewer, sessionID int64, status int) {
	s, err := h.store.Session(r.Context(), v, sessionID)
	if err != nil {
		serverError(w, "reload session", err)
		return
	}
	httpx.WriteJSON(w, status, s)
}

// ---- helpers ------------------------------------------------------------------

// writeAll writes a short, complete list in DRF's page envelope.
func writeAll(w http.ResponseWriter, results any, n int) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": n, "next": nil, "previous": nil, "results": results})
}

func pathID(r *http.Request) int64 {
	n, _ := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return n
}

func queryID(s string) *int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || n <= 0 {
		return nil
	}
	return &n
}

// clash explains a double-booking refused by the database.
func clash(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusConflict, "clash",
		"That time overlaps another live session for this teacher or class. Pick another time.")
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}

func forbidden(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusForbidden, "forbidden", msg)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("livesessions: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
