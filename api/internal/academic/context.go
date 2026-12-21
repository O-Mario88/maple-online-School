// Package academic works out, on the server, the academic context every academic request is for
// (docs/global-curriculum-spec.md §5, plan step G3 in docs/global-curriculum.md): the curriculum, its version, the
// education level and class, the school and its current term, and whether the learner studies there or on their own.
// Identity comes from the session and everything else from the account's own records. A curriculum the client names
// is only a selection request, honoured when it is one of the account's own; with nothing to work from, the account is
// asked to choose a curriculum and is shown nothing academic.
package academic

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// SelectionHeader names the curriculum a request is for, by code or an old name; the query parameter
// SelectionParam does the same where a header can't be sent, such as a link.
const (
	SelectionHeader = "X-Maple-Curriculum"
	SelectionParam  = "curriculum"
)

// Learning contexts: at a school, or on the learner's own.
const (
	AtSchool    = "school"
	Independent = "independent"
)

var (
	// ErrChooseCurriculum means the account studies no curriculum yet, or several with none chosen.
	ErrChooseCurriculum = errors.New("academic: choose a curriculum")
	// ErrNotYours means the curriculum requested is not one the account studies.
	ErrNotYours = errors.New("academic: not one of the account's curricula")
)

// Enrolment is one curriculum an account studies, as the spec's academic_context names it.
type Enrolment struct {
	CurriculumID        int64  `json:"curriculum_id"`
	CurriculumCode      string `json:"curriculum_code"`
	CurriculumName      string `json:"curriculum_name"`
	CurriculumVersionID *int64 `json:"curriculum_version_id"`
	EducationLevelID    int64  `json:"education_level_id"`
	GradeID             int64  `json:"grade_id"`
	GradeCode           string `json:"grade_code"`
	AcademicTermID      *int64 `json:"academic_term_id"`
	InstitutionID       *int64 `json:"institution_id"`
	LearningContext     string `json:"learning_context"`
}

// Curriculum is one of the account's curricula, for switching between them.
type Curriculum struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// Context is the account and the academic context a request is for.
type Context struct {
	UserID           int64        `json:"user_id"`
	ResidenceCountry string       `json:"residence_country"`
	TimeZone         string       `json:"timezone"`
	Academic         *Enrolment   `json:"academic_context"`
	Curricula        []Curriculum `json:"curricula"`
}

// Resolve works out the context for account. requested, when not empty, is the curriculum the client asked for, by
// code or an old name. It returns ErrChooseCurriculum or ErrNotYours, with the account's curricula filled in, when no
// single context can be given.
func Resolve(ctx context.Context, q *dbgen.Queries, account int64, requested string) (Context, error) {
	out := Context{UserID: account, Curricula: []Curriculum{}}
	who, err := q.AcademicAccount(ctx, account)
	if err != nil {
		return out, fmt.Errorf("academic: the account: %w", err)
	}
	out.ResidenceCountry, out.TimeZone = who.Residence, who.TimeZone
	rows, err := q.AcademicEnrolments(ctx, account)
	if err != nil {
		return out, fmt.Errorf("academic: the enrolments: %w", err)
	}
	out.Curricula = curriculaOf(rows)
	track, err := chosenTrack(ctx, q, rows, strings.TrimSpace(requested))
	if err != nil {
		return out, err
	}
	e := enrolmentFor(rows, track)
	out.Academic = &e
	return out, nil
}

// chosenTrack is the curriculum the request is for: the one asked for when it is the account's, else their own
// set-up's, else their only one.
func chosenTrack(ctx context.Context, q *dbgen.Queries, rows []dbgen.AcademicEnrolmentsRow, requested string) (int64, error) {
	if requested != "" {
		named, err := q.CurriculumByCode(ctx, requested)
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, ErrNotYours
		}
		if err != nil {
			return 0, fmt.Errorf("academic: the curriculum asked for: %w", err)
		}
		for _, r := range rows {
			if r.TrackID == named.ID {
				return named.ID, nil
			}
		}
		return 0, ErrNotYours
	}
	for _, r := range rows {
		if r.Own {
			return r.TrackID, nil
		}
	}
	if len(curriculaOf(rows)) == 1 {
		return rows[0].TrackID, nil
	}
	return 0, ErrChooseCurriculum
}

// enrolmentFor is the account's enrolment in track: at a school where it has one, since the school's class is
// authoritative, else its own set-up. rows must hold one for track.
func enrolmentFor(rows []dbgen.AcademicEnrolmentsRow, track int64) Enrolment {
	var pick *dbgen.AcademicEnrolmentsRow
	for i := range rows {
		r := &rows[i]
		if r.TrackID != track {
			continue
		}
		if pick == nil || (!r.Own && r.InstitutionID.Valid && (pick.Own || !pick.InstitutionID.Valid)) {
			pick = r
		}
	}
	e := Enrolment{CurriculumID: pick.TrackID, CurriculumCode: pick.Code, CurriculumName: pick.Curriculum,
		CurriculumVersionID: positive(pick.VersionID), EducationLevelID: pick.EducationLevelID, GradeID: pick.ClassLevelID,
		GradeCode: pick.GradeCode, LearningContext: Independent}
	if pick.InstitutionID.Valid {
		school := pick.InstitutionID.Int64
		e.InstitutionID, e.AcademicTermID, e.LearningContext = &school, positive(pick.TermID), AtSchool
	}
	return e
}

// curriculaOf lists the account's curricula once each, its own set-up's first.
func curriculaOf(rows []dbgen.AcademicEnrolmentsRow) []Curriculum {
	out := []Curriculum{}
	seen := map[int64]bool{}
	for _, r := range rows {
		if !seen[r.TrackID] {
			seen[r.TrackID] = true
			out = append(out, Curriculum{Code: r.Code, Name: r.Curriculum})
		}
	}
	return out
}

func positive(id int64) *int64 {
	if id <= 0 {
		return nil
	}
	return &id
}

// Requested is the curriculum a request names, by header or query parameter; empty when it names none.
func Requested(r *http.Request) string {
	if v := r.Header.Get(SelectionHeader); v != "" {
		return v
	}
	return r.URL.Query().Get(SelectionParam)
}

type selectionKey struct{}

// Selected keeps the curriculum each request names on its context, for handlers that resolve the academic context
// further down, where the request itself isn't to hand.
func Selected(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r.WithContext(WithSelection(r.Context(), Requested(r))))
	})
}

// WithSelection is ctx naming the curriculum code as the one asked for.
func WithSelection(ctx context.Context, code string) context.Context {
	return context.WithValue(ctx, selectionKey{}, code)
}

// SelectionFrom is the curriculum Selected found on the request, empty when it named none.
func SelectionFrom(ctx context.Context) string {
	s, _ := ctx.Value(selectionKey{}).(string)
	return s
}

// WriteError answers a request whose context could not be resolved: a choice to make, a curriculum that isn't the
// account's, or a server error.
func WriteError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrChooseCurriculum):
		httpx.WriteError(w, http.StatusConflict, "choose_curriculum", "Choose the curriculum you are studying to see this.")
	case errors.Is(err, ErrNotYours):
		httpx.WriteError(w, http.StatusForbidden, "not_your_curriculum", "That isn't a curriculum you are studying.")
	default:
		slog.Error("academic context", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}

// Handler serves the signed-in account's academic context.
type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.With(h.requireUser).Get("/api/v1/academic-context/", h.get)
}

// LearnerParam names, on GET, the learner whose context a parent's page reads: one of their approved children.
const LearnerParam = "learner"

// OptionalParam, when "true", says the page works without a context (it only names the timetable from it), so having
// no curriculum yet is an empty answer, not a refusal.
const OptionalParam = "optional"

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	q := dbgen.New(h.pool)
	account := user.ID
	if v := r.URL.Query().Get(LearnerParam); v != "" {
		learner, err := strconv.ParseInt(v, 10, 64)
		if err != nil || learner <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_learner", "learner must be a learner's id.")
			return
		}
		ok, err := mayRead(r.Context(), q, user.ID, learner)
		if err != nil {
			WriteError(w, err)
			return
		}
		if !ok {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "No such learner.")
			return
		}
		account = learner
	}
	out, err := Resolve(r.Context(), q, account, Requested(r))
	if errors.Is(err, ErrChooseCurriculum) && r.URL.Query().Get(OptionalParam) == "true" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if err != nil {
		WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// mayRead reports whether account may read learner's academic context: their own, or an approved child's. Only approved
// guardian links count.
func mayRead(ctx context.Context, q *dbgen.Queries, account, learner int64) (bool, error) {
	if account == learner {
		return true, nil
	}
	kids, err := q.ApprovedChildren(ctx, account)
	if err != nil {
		return false, fmt.Errorf("academic: the parent's children: %w", err)
	}
	for _, k := range kids {
		if k.UserID == learner {
			return true, nil
		}
	}
	return false, nil
}
