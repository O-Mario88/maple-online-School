package counselling

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// The limits the database keeps, said in words before it refuses.
const (
	maxNotes    = 4000
	maxPlan     = 1000
	maxReferral = 500
)

// Areas are the guideline's three (Guidelines on the Utilisation of School Time, 2024, p. 12).
var areas = []string{"academic", "career", "psychosocial"}

// Named is a person by id and name.
type Named struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// School is a school where the user counsels, with its learners to choose from.
type School struct {
	ID       int64   `json:"id"`
	Name     string  `json:"name"`
	Learners []Named `json:"learners"`
}

// Session is one session as its author, and only its author, reads it.
type Session struct {
	ID          int64      `json:"id"`
	SchoolID    int64      `json:"school_id"`
	SchoolName  string     `json:"school_name"`
	HeldOn      string     `json:"held_on"`
	Style       string     `json:"style"`
	Area        string     `json:"area"`
	Learners    []Named    `json:"learners"`
	NotesAgreed bool       `json:"notes_agreed"`
	Notes       string     `json:"notes"`
	Plan        string     `json:"plan"`
	Referral    string     `json:"referral"`
	FollowUpOn  *string    `json:"follow_up_on"`
	ClosedAt    *time.Time `json:"closed_at"`
}

// Mine is GET /api/v1/counselling/: the schools where the user counsels and their own sessions, newest first.
type Mine struct {
	Schools  []School  `json:"schools"`
	Sessions []Session `json:"sessions"`
}

// SessionInput records a session.
type SessionInput struct {
	SchoolID    int64   `json:"school_id"`
	HeldOn      *string `json:"held_on"`
	Style       string  `json:"style"`
	Area        string  `json:"area"`
	LearnerIDs  []int64 `json:"learner_ids"`
	NotesAgreed bool    `json:"notes_agreed"`
	Notes       string  `json:"notes"`
	Plan        string  `json:"plan"`
	Referral    string  `json:"referral"`
	FollowUpOn  *string `json:"follow_up_on"`
}

// SessionChange is what the author changes afterwards: the plan, a referral, the follow-up, or closing it.
type SessionChange struct {
	Plan       string  `json:"plan"`
	Referral   string  `json:"referral"`
	FollowUpOn *string `json:"follow_up_on"`
	Closed     bool    `json:"closed"`
}

// forStaff refuses learners and parents, who never reach the record or the guide.
func forStaff(user identity.User) error {
	if user.Role == "student" || user.Role == "parent" {
		return errLearnerOrKin
	}
	return nil
}

func (h *Handler) getMine(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if err := forStaff(user); err != nil {
		writeError(w, err)
		return
	}
	mine, err := h.mine(r.Context(), dbgen.New(h.pool), user.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, mine)
}

func (h *Handler) mine(ctx context.Context, q *dbgen.Queries, user int64) (Mine, error) {
	out := Mine{Schools: []School{}, Sessions: []Session{}}
	schools, err := q.CounselSchools(ctx, dbgen.CounselSchoolsParams{UserID: user, StaffRoles: roles.Staff})
	if err != nil {
		return out, err
	}
	for _, s := range schools {
		learners, err := q.CounselLearners(ctx, s.ID)
		if err != nil {
			return out, err
		}
		school := School{ID: s.ID, Name: s.Name, Learners: make([]Named, 0, len(learners))}
		for _, l := range learners {
			school.Learners = append(school.Learners, Named{ID: l.ID, Name: l.Name})
		}
		out.Schools = append(out.Schools, school)
	}
	rows, err := q.MyCounselSessions(ctx, user)
	if err != nil {
		return out, err
	}
	with, err := q.MyCounselSessionLearners(ctx, user)
	if err != nil {
		return out, err
	}
	for _, s := range rows {
		session := Session{ID: s.ID, SchoolID: s.InstitutionID, SchoolName: s.SchoolName, HeldOn: *dateString(s.HeldOn),
			Style: s.Style, Area: s.Area, Learners: []Named{}, NotesAgreed: s.NotesAgreed, Notes: s.Notes, Plan: s.Plan,
			Referral: s.Referral, FollowUpOn: dateString(s.FollowUpOn)}
		if s.ClosedAt.Valid {
			session.ClosedAt = &s.ClosedAt.Time
		}
		for _, l := range with {
			if l.SessionID == s.ID {
				session.Learners = append(session.Learners, Named{ID: l.ID, Name: l.Name})
			}
		}
		out.Sessions = append(out.Sessions, session)
	}
	return out, nil
}

func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in SessionInput
	err := forStaff(user)
	if err == nil {
		err = decode(r, &in)
	}
	q := dbgen.New(h.pool)
	if err == nil {
		err = h.record(r.Context(), q, user.ID, in)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	mine, err := h.mine(r.Context(), q, user.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, mine)
}

// record checks a session against the guideline and the book, then keeps it with its learners in one transaction.
func (h *Handler) record(ctx context.Context, q *dbgen.Queries, author int64, in SessionInput) error {
	schools, err := q.CounselSchools(ctx, dbgen.CounselSchoolsParams{UserID: author, StaffRoles: roles.Staff})
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(schools, func(s dbgen.CounselSchoolsRow) bool { return s.ID == in.SchoolID }) {
		return errNotCounsel
	}
	params, err := sessionParams(author, in)
	if err != nil {
		return err
	}
	learners := slices.Compact(slices.Sorted(slices.Values(in.LearnerIDs)))
	if err := checkLearners(in.Style, learners); err != nil {
		return err
	}
	theirs, err := q.CounselLearnersIn(ctx, dbgen.CounselLearnersInParams{School: in.SchoolID, LearnerIds: learners})
	if err != nil {
		return err
	}
	if len(theirs) != len(learners) {
		return bad("A session is with the school's own learners.")
	}
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qt := q.WithTx(tx)
	id, err := qt.CreateCounselSession(ctx, params)
	if err != nil {
		return err
	}
	for _, l := range learners {
		if err := qt.AddCounselLearner(ctx, dbgen.AddCounselLearnerParams{SessionID: id, LearnerID: l}); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// sessionParams checks the session's own fields: its date, style, area, notes, plan, referral and follow-up.
func sessionParams(author int64, in SessionInput) (dbgen.CreateCounselSessionParams, error) {
	held, err := parseDate(in.HeldOn, true)
	if err != nil {
		return dbgen.CreateCounselSessionParams{}, err
	}
	follow, err := parseDate(in.FollowUpOn, false)
	if err != nil {
		return dbgen.CreateCounselSessionParams{}, err
	}
	notes := strings.TrimSpace(in.Notes)
	switch {
	case in.Style != "individual" && in.Style != "group":
		return dbgen.CreateCounselSessionParams{}, bad("A session is individual or with a group.")
	case !slices.Contains(areas, in.Area):
		return dbgen.CreateCounselSessionParams{}, bad("Choose the area: academic, career or psychosocial.")
	case notes != "" && !in.NotesAgreed:
		return dbgen.CreateCounselSessionParams{}, bad("Keep notes only when the learner has agreed to them.")
	case follow.Valid && follow.Time.Before(held.Time):
		return dbgen.CreateCounselSessionParams{}, bad("The follow-up can't be before the session.")
	}
	plan, referral, err := planAndReferral(in.Plan, in.Referral)
	if err != nil {
		return dbgen.CreateCounselSessionParams{}, err
	}
	if len([]rune(notes)) > maxNotes {
		return dbgen.CreateCounselSessionParams{}, bad("Keep the notes under %d characters.", maxNotes)
	}
	return dbgen.CreateCounselSessionParams{School: in.SchoolID, AuthorID: author, HeldOn: held, Style: in.Style,
		Area: in.Area, NotesAgreed: in.NotesAgreed, Notes: notes, Plan: plan, Referral: referral, FollowUpOn: follow}, nil
}

func planAndReferral(plan, referral string) (string, string, error) {
	plan, referral = strings.TrimSpace(plan), strings.TrimSpace(referral)
	if len([]rune(plan)) > maxPlan {
		return "", "", bad("Keep the plan under %d characters.", maxPlan)
	}
	if len([]rune(referral)) > maxReferral {
		return "", "", bad("Keep the referral under %d characters.", maxReferral)
	}
	return plan, referral, nil
}

// checkLearners: an individual session is with one learner, a group session with two or more.
func checkLearners(style string, learners []int64) error {
	switch {
	case len(learners) == 0:
		return bad("Choose who the session was with.")
	case style == "individual" && len(learners) != 1:
		return bad("An individual session is with one learner; choose a group session for more.")
	case style == "group" && len(learners) < 2:
		return bad("A group session is with two learners or more.")
	}
	return nil
}

func (h *Handler) updateSession(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, err := urlID(r, "session", errNoSession)
	var in SessionChange
	if err == nil {
		err = forStaff(user)
	}
	if err == nil {
		err = decode(r, &in)
	}
	q := dbgen.New(h.pool)
	if err == nil {
		err = change(r.Context(), q, user.ID, id, in)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	mine, err := h.mine(r.Context(), q, user.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, mine)
}

// change applies the author's change; a session of anyone else's is not found, as if it did not exist.
func change(ctx context.Context, q *dbgen.Queries, author, id int64, in SessionChange) error {
	follow, err := parseDate(in.FollowUpOn, false)
	if err != nil {
		return err
	}
	plan, referral, err := planAndReferral(in.Plan, in.Referral)
	if err != nil {
		return err
	}
	_, err = q.UpdateCounselSession(ctx, dbgen.UpdateCounselSessionParams{Plan: plan, Referral: referral,
		FollowUpOn: follow, Closed: in.Closed, ID: id, AuthorID: author})
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return errNoSession
	case errors.As(err, &pgErr) && pgErr.Code == "23514":
		return bad("The follow-up can't be before the session.")
	}
	return err
}
