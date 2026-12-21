package examreg

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pathExams        = "/api/v1/national-exams/"
	pathRequirements = pathExams + "requirements/"
	pathCentres      = pathExams + "centres/"
	pathApps         = pathExams + "applications/"
	pathApp          = pathApps + "{app}/"
	pathSchool       = "/api/v1/schools/{school}/"
	pathSchoolApps   = pathSchool + "exam-applications/"
	pathSchoolApp    = pathSchoolApps + "{app}/"
)

var (
	errNotFound = errors.New("examreg: not found")
	errConflict = errors.New("examreg: conflict")
)

// problem is a request the person can put right; its text is shown to them.
type problem struct {
	status int
	text   string
}

func (p problem) Error() string { return p.text }

func bad(text string) error      { return problem{http.StatusBadRequest, text} }
func conflict(text string) error { return problem{http.StatusConflict, text} }

// Handler serves national examination registration.
type Handler struct {
	pool        *pgxpool.Pool
	blobs       media.Blobs
	requireUser func(http.Handler) http.Handler
}

// NewHandler serves registration from pool, keeping learners' documents in blobs.
func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler, blobs media.Blobs) *Handler {
	return &Handler{pool: pool, blobs: blobs, requireUser: requireUser}
}

// Mount adds the routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(pathExams, h.exams)
		r.Get(pathExams+"home/", h.home)
		r.Put(pathRequirements, h.setRequirement)
		r.Put(pathExams+"timetable/", h.setTimetable)
		r.Get(pathCentres, h.centres)
		r.Get(pathExams+"directory/", h.directory)
		r.Get(pathApps, h.mine)
		r.Post(pathApps, h.create)
		r.Get(pathApp, h.get)
		r.Patch(pathApp, h.patch)
		r.Post(pathApp+"submit/", h.submit)
		r.Post(pathApp+"withdraw/", h.withdraw)
		r.Post(pathApp+"documents/", h.upload)
		r.Get(pathApp+"documents/{doc}/file/", h.learnerFile)
		r.Get(pathApp+"appointments/", h.times)
		r.Post(pathApp+"appointments/", h.book)
		r.Get(pathApp+"appointment-pass/", h.pass)
		r.Get(pathApp+"timetable/", h.timetable)
		r.Get(pathApp+"confirmation/", h.confirmation)
		r.Get(pathApp+"timeline/", h.timeline)
		r.Get(pathApp+"centre/", h.applicationCentre)
		r.Get(pathApp+"subjects/", h.applicationSubjects)
		r.Post(pathApp+"guardian-consent/", h.askConsent)
		r.Get(pathConsents, h.consents)
		r.Post(pathConsents+"{app}/", h.decideConsent)
		r.Put(pathSchool+"exam-centre/offers/", h.setOffer)
		r.Get(pathSchool+"exam-centre/", h.centre)
		r.Get(pathSchool+"exam-centre/setup/", h.setup)
		r.Post(pathSchool+"exam-centre/venues/", h.addVenue)
		r.Put(pathSchool+"exam-centre/venues/{venue}/", h.setVenue)
		r.Post(pathSchool+"exam-centre/documents/", h.addCentreDocument)
		r.Get(pathSchool+"exam-centre/documents/{doc}/file/", h.centreFile)
		r.Put(pathSchool+"exam-centre/visits/", h.setVisit)
		r.Post(pathSchool+"exam-centre/submissions/", h.submitSetup)
		r.Post(pathSchool+"exam-centre/slots/", h.addSlots)
		r.Get(pathSchool+"exam-visits/", h.visits)
		r.Get(pathSchoolApps, h.schoolApps)
		r.Get(pathSchoolApp, h.schoolApp)
		r.Get(pathSchoolApp+"documents/{doc}/file/", h.schoolFile)
		r.Post(pathSchoolApp+"documents/{doc}/review/", h.reviewDoc)
		r.Get(pathSchoolApp+"visit/", h.visit)
		r.Put(pathSchoolApp+"visit/", h.setVisitChecks)
		r.Get(pathSchoolApp+"visit/slip/", h.slip)
		r.Post(pathSchoolApp+"evidence/", h.addEvidence)
		r.Post(pathSchoolApp+"{action}/", h.decide)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// fail writes the answer for err.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	var p problem
	switch {
	case errors.As(err, &p):
		httpx.WriteError(w, p.status, "invalid", p.text)
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That application wasn't found.")
	case errors.Is(err, errConflict):
		httpx.WriteError(w, http.StatusConflict, "conflict", "That can't be done at this stage.")
	default:
		slog.ErrorContext(r.Context(), "examreg", "path", r.URL.Path, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

func decode(w http.ResponseWriter, r *http.Request, dst any) bool {
	if err := httpx.DecodeJSON(r, dst); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
		return false
	}
	return true
}

func pathID(r *http.Request, name string) int64 {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

// learner is the signed-in learner; registration is theirs to make.
func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	u := identity.UserFrom(r.Context())
	if u.Role != "student" {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Examination registration is for learners.")
		return identity.User{}, false
	}
	return u, true
}

// staff is the school in the path when the signed-in person is one of its leaders or its registrar.
func (h *Handler) staff(w http.ResponseWriter, r *http.Request) (identity.User, int64, bool) {
	u := identity.UserFrom(r.Context())
	school := pathID(r, "school")
	if school == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That school wasn't found.")
		return identity.User{}, 0, false
	}
	var ok bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`, school, u.ID, roles.Admissions).Scan(&ok); err != nil {
		fail(w, r, err)
		return identity.User{}, 0, false
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders and registrar manage its examination centre.")
		return identity.User{}, 0, false
	}
	return u, school, true
}
