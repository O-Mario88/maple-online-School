package counselling

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// dueWithin is how far ahead a leader sees follow-ups coming due, besides those already past.
const dueWithin = 7 * 24 * time.Hour

// nameableRoles are the teachers a school may name to counsel; its counsellors counsel by their role already.
var nameableRoles = []string{"class_teacher", "subject_teacher", "librarian"}

// Term is the term the counts cover.
type Term struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Start string `json:"start"`
	End   string `json:"end"`
}

// FollowUp is a counsellor's follow-ups due on a day: how many, never with whom or why.
type FollowUp struct {
	Counsellor string `json:"counsellor"`
	DueOn      string `json:"due_on"`
	Sessions   int32  `json:"sessions"`
	Overdue    bool   `json:"overdue"`
}

// Counsellor is one of the school's counsellors: by the counselor role, or named by the school.
type Counsellor struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	ByRole bool   `json:"by_role"`
}

// Summary is GET /api/v1/schools/{school}/counselling/: what a school's headteacher, deputy and director of studies
// see. Counts and due follow-ups only; nothing a counsellor wrote and no learner's name is ever in it.
type Summary struct {
	SchoolID     int64        `json:"school_id"`
	SchoolName   string       `json:"school_name"`
	Term         *Term        `json:"term"`
	Sessions     int32        `json:"sessions"`
	Individual   int32        `json:"individual"`
	Group        int32        `json:"group"`
	Academic     int32        `json:"academic"`
	Career       int32        `json:"career"`
	Psychosocial int32        `json:"psychosocial"`
	Referred     int32        `json:"referred"`
	FollowUps    []FollowUp   `json:"follow_ups"`
	Counsellors  []Counsellor `json:"counsellors"`
	Nameable     []Named      `json:"nameable"`
}

// leadSchool is the school when the user is its headteacher, deputy or director of studies.
func leadSchool(ctx context.Context, q *dbgen.Queries, user, school int64) (dbgen.CounselLeadSchoolRow, error) {
	s, err := q.CounselLeadSchool(ctx, dbgen.CounselLeadSchoolParams{UserID: user, LeadRoles: roles.CoCurricularLeads, School: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return s, errNoSchool
	}
	if err != nil {
		return s, err
	}
	if !s.Leads {
		return s, errNotLead
	}
	return s, nil
}

func (h *Handler) getSchool(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	school, err := urlID(r, "school", errNoSchool)
	var s dbgen.CounselLeadSchoolRow
	if err == nil {
		s, err = leadSchool(r.Context(), q, identity.UserFrom(r.Context()).ID, school)
	}
	var out Summary
	if err == nil {
		out, err = summary(r.Context(), q, s, requestedTerm(r))
	}
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func requestedTerm(r *http.Request) pgtype.Int8 {
	id, err := strconv.ParseInt(r.URL.Query().Get("term"), 10, 64)
	if err != nil || id <= 0 {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: id, Valid: true}
}

func summary(ctx context.Context, q *dbgen.Queries, s dbgen.CounselLeadSchoolRow, term pgtype.Int8) (Summary, error) {
	out := Summary{SchoolID: s.ID, SchoolName: s.Name, FollowUps: []FollowUp{}, Counsellors: []Counsellor{}, Nameable: []Named{}}
	// With no term, the counts cover every session the school's counsellors have kept.
	from := pgtype.Date{Time: time.Date(1900, 1, 1, 0, 0, 0, 0, time.UTC), Valid: true}
	to := pgtype.Date{Time: time.Date(2999, 12, 31, 0, 0, 0, 0, time.UTC), Valid: true}
	t, err := q.CounselTerm(ctx, dbgen.CounselTermParams{School: s.ID, TermID: term})
	switch {
	case err == nil:
		out.Term = &Term{ID: t.ID, Name: t.Name, Start: *dateString(t.StartDate), End: *dateString(t.EndDate)}
		from, to = t.StartDate, t.EndDate
	case !errors.Is(err, pgx.ErrNoRows):
		return out, err
	}
	counts, err := q.CounselCounts(ctx, dbgen.CounselCountsParams{School: s.ID, FromDate: from, ToDate: to})
	if err != nil {
		return out, err
	}
	out.Sessions, out.Individual, out.Group = counts.Sessions, counts.Individual, counts.Grouped
	out.Academic, out.Career, out.Psychosocial, out.Referred = counts.Academic, counts.Career, counts.Psychosocial, counts.Referred
	if out.FollowUps, err = followUps(ctx, q, s.ID, schoolday.Now()); err != nil {
		return out, err
	}
	if out.Counsellors, out.Nameable, err = counsellors(ctx, q, s.ID); err != nil {
		return out, err
	}
	return out, nil
}

func followUps(ctx context.Context, q *dbgen.Queries, school int64, now time.Time) ([]FollowUp, error) {
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	rows, err := q.CounselDue(ctx, dbgen.CounselDueParams{School: school, ByDate: pgtype.Date{Time: today.Add(dueWithin), Valid: true}})
	if err != nil {
		return nil, err
	}
	out := make([]FollowUp, 0, len(rows))
	for _, d := range rows {
		out = append(out, FollowUp{Counsellor: d.Counsellor, DueOn: *dateString(d.DueOn), Sessions: d.Sessions, Overdue: d.DueOn.Time.Before(today)})
	}
	return out, nil
}

// counsellors are the school's counsellors, and the teachers it may still name.
func counsellors(ctx context.Context, q *dbgen.Queries, school int64) ([]Counsellor, []Named, error) {
	rows, err := q.CounselCounsellors(ctx, dbgen.CounselCounsellorsParams{School: school, StaffRoles: roles.Staff})
	if err != nil {
		return nil, nil, err
	}
	out := make([]Counsellor, 0, len(rows))
	for _, c := range rows {
		out = append(out, Counsellor{ID: c.ID, Name: c.Name, ByRole: c.ByRole})
	}
	staff, err := q.CounselNameable(ctx, dbgen.CounselNameableParams{School: school, StaffRoles: nameableRoles})
	if err != nil {
		return nil, nil, err
	}
	nameable := []Named{}
	for _, s := range staff {
		if !slices.ContainsFunc(out, func(c Counsellor) bool { return c.ID == s.ID }) {
			nameable = append(nameable, Named{ID: s.ID, Name: s.Name})
		}
	}
	return out, nameable, nil
}

func (h *Handler) nameCounsellor(w http.ResponseWriter, r *http.Request) {
	var in struct {
		UserID int64 `json:"user_id"`
	}
	h.changeCounsellors(w, r, func(ctx context.Context, q *dbgen.Queries, lead, school int64) error {
		if err := decode(r, &in); err != nil {
			return err
		}
		staff, err := q.CounselNameable(ctx, dbgen.CounselNameableParams{School: school, StaffRoles: nameableRoles})
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(staff, func(s dbgen.CounselNameableRow) bool { return s.ID == in.UserID }) {
			return bad("Name one of the school's teachers to counsel.")
		}
		return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
			q := dbgen.New(tx)
			n, err := q.NameCounsellor(ctx, dbgen.NameCounsellorParams{InstitutionID: school, UserID: in.UserID, NamedBy: pgtype.Int8{Int64: lead, Valid: true}})
			if err != nil || n == 0 {
				return err
			}
			return inbox.Notify(ctx, q, in.UserID, inbox.Note{Kind: "counselling", Title: "Your school named you as a counsellor",
				Body: "You can now keep counselling sessions with its learners. What you write is yours alone to read.", Link: "/admin/counselling"})
		})
	})
}

// unnameCounsellor takes a teacher off the school's counsellors. Their sessions stay theirs alone to read.
func (h *Handler) unnameCounsellor(w http.ResponseWriter, r *http.Request) {
	h.changeCounsellors(w, r, func(ctx context.Context, q *dbgen.Queries, _, school int64) error {
		user, err := urlID(r, "user", bad("No such teacher."))
		if err != nil {
			return err
		}
		_, err = q.UnnameCounsellor(ctx, dbgen.UnnameCounsellorParams{InstitutionID: school, UserID: user})
		return err
	})
}

// changeCounsellors runs a leader's change to the school's counsellors and answers with the summary.
func (h *Handler) changeCounsellors(w http.ResponseWriter, r *http.Request, apply func(ctx context.Context, q *dbgen.Queries, lead, school int64) error) {
	q := dbgen.New(h.pool)
	lead := identity.UserFrom(r.Context()).ID
	school, err := urlID(r, "school", errNoSchool)
	var s dbgen.CounselLeadSchoolRow
	if err == nil {
		s, err = leadSchool(r.Context(), q, lead, school)
	}
	if err == nil {
		err = apply(r.Context(), q, lead, school)
	}
	var out Summary
	if err == nil {
		out, err = summary(r.Context(), q, s, requestedTerm(r))
	}
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
