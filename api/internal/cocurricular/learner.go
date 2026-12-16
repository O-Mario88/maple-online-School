package cocurricular

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The learner's side of the programme (docs/curriculum-ncdc.md section 14, N8b): what their patrons wrote each term,
// in the guideline's words, and the activities open to their class that they may join. Their approved parents read
// the same record. A record holds words only; nothing here is a score, a grade or a mark.

var (
	errNotLearner = errors.New("only a learner joins an activity")
	errNotOpen    = errors.New("the activity is not open to the learner")
)

// AreaWord is one area of a record and the patron's word for it.
type AreaWord struct {
	Area  string `json:"area"`
	Label string `json:"label"`
	Word  string `json:"word"`
}

// TermRecord is what a patron wrote about a learner in one activity for one term.
type TermRecord struct {
	ActivityID   int64      `json:"activity_id"`
	ActivityName string     `json:"activity_name"`
	Kind         string     `json:"kind"`
	TermID       int64      `json:"term_id"`
	TermName     string     `json:"term_name"`
	Words        []AreaWord `json:"words"`
	Comment      string     `json:"comment"`
	AssessedBy   string     `json:"assessed_by"`
	AssessedAt   time.Time  `json:"assessed_at"`
}

// LearnerActivity is an activity as a learner or parent sees it: when it meets, its patrons and the learner's records.
type LearnerActivity struct {
	ID         int64        `json:"id"`
	SchoolName string       `json:"school_name"`
	Kind       string       `json:"kind"`
	ClubArea   *string      `json:"club_area"`
	Name       string       `json:"name"`
	MeetingDay *int16       `json:"meeting_day"`
	StartTime  string       `json:"start_time"`
	EndTime    string       `json:"end_time"`
	Patrons    []Named      `json:"patrons"`
	Member     bool         `json:"member"`
	Records    []TermRecord `json:"records"`
}

// LearnerRecord is one learner's co-curricular life: the activities they are or were in, and those they may join.
type LearnerRecord struct {
	ID         int64             `json:"id"`
	Name       string            `json:"name"`
	Activities []LearnerActivity `json:"activities"`
	Open       []LearnerActivity `json:"open"`
}

// LearnerView is GET /api/v1/learner/co-curricular/: the signed-in learner's record, or each approved child's for a
// parent. Only a learner may join (can_join), and only for themselves.
type LearnerView struct {
	CanJoin  bool            `json:"can_join"`
	Learners []LearnerRecord `json:"learners"`
}

// Describe turns a stored record into the guideline's words, area by area, leaving out an area the patron left out.
func Describe(attendance, participation, interest, teamwork, initiative string, leadership pgtype.Text, skills, conduct string) []AreaWord {
	values := map[string]string{"attendance": attendance, "participation": participation, "interest": interest,
		"teamwork": teamwork, "initiative": initiative, "skills": skills, "conduct": conduct}
	if leadership.Valid {
		values["leadership"] = leadership.String
	}
	out := make([]AreaWord, 0, len(areas))
	for _, a := range areas {
		v, ok := values[a.Key]
		if !ok || v == "" {
			continue
		}
		word := v
		for _, o := range a.Options {
			if o.Value == v {
				word = o.Label
			}
		}
		out = append(out, AreaWord{Area: a.Key, Label: a.Label, Word: word})
	}
	return out
}

// LearnerTermRecords is a learner's records, every term's or one term's (for the term report, N8b).
func LearnerTermRecords(ctx context.Context, q *dbgen.Queries, learner int64, term *int64) ([]TermRecord, error) {
	rows, err := q.CoLearnerRecords(ctx, dbgen.CoLearnerRecordsParams{LearnerID: learner, TermID: optInt(term)})
	if err != nil {
		return nil, fmt.Errorf("learner co-curricular records: %w", err)
	}
	out := make([]TermRecord, 0, len(rows))
	for _, r := range rows {
		out = append(out, TermRecord{ActivityID: r.ActivityID, ActivityName: r.ActivityName, Kind: r.Kind, TermID: r.TermID,
			TermName: r.TermName, Words: Describe(r.Attendance, r.Participation, r.Interest, r.Teamwork, r.Initiative, r.Leadership, r.Skills, r.Conduct),
			Comment: r.Comment, AssessedBy: r.AssessedByName, AssessedAt: r.AssessedAt.Time})
	}
	return out, nil
}

func optInt(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}

func (h *Handler) learnerView(w http.ResponseWriter, r *http.Request) {
	view, err := h.viewFor(r.Context(), identity.UserFrom(r.Context()))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, view)
}

// viewFor is a learner's own view, a parent's view of each approved child, and nothing for anyone else.
func (h *Handler) viewFor(ctx context.Context, user identity.User) (LearnerView, error) {
	q := dbgen.New(h.pool)
	view := LearnerView{CanJoin: user.Role == "student", Learners: []LearnerRecord{}}
	var who []dbgen.ApprovedChildrenRow
	switch user.Role {
	case "student":
		who = []dbgen.ApprovedChildrenRow{{UserID: user.ID, FullName: user.FullName}}
	case "parent":
		kids, err := q.ApprovedChildren(ctx, user.ID)
		if err != nil {
			return view, err
		}
		who = kids
	}
	for _, k := range who {
		rec, err := learnerRecord(ctx, q, k.UserID, k.FullName, view.CanJoin)
		if err != nil {
			return view, err
		}
		view.Learners = append(view.Learners, rec)
	}
	return view, nil
}

func learnerRecord(ctx context.Context, q *dbgen.Queries, learner int64, name string, withOpen bool) (LearnerRecord, error) {
	out := LearnerRecord{ID: learner, Name: name, Activities: []LearnerActivity{}, Open: []LearnerActivity{}}
	rows, err := q.CoLearnerActivities(ctx, learner)
	if err != nil {
		return out, err
	}
	records, err := LearnerTermRecords(ctx, q, learner, nil)
	if err != nil {
		return out, err
	}
	patrons := map[int64][]Named{}
	for _, school := range schoolsOf(rows) {
		if err := addPatrons(ctx, q, school, patrons); err != nil {
			return out, err
		}
	}
	for _, a := range rows {
		la := LearnerActivity{ID: a.ID, SchoolName: a.SchoolName, Kind: a.Kind, ClubArea: optText(a.ClubArea), Name: a.Name,
			StartTime: clock(a.StartTime), EndTime: clock(a.EndTime), Patrons: orEmpty(patrons[a.ID]), Member: a.Member, Records: []TermRecord{}}
		if a.MeetingDay.Valid {
			la.MeetingDay = &a.MeetingDay.Int16
		}
		for _, rec := range records {
			if rec.ActivityID == a.ID {
				la.Records = append(la.Records, rec)
			}
		}
		out.Activities = append(out.Activities, la)
	}
	if withOpen {
		if out.Open, err = openTo(ctx, q, learner, rows); err != nil {
			return out, err
		}
	}
	return out, nil
}

func schoolsOf(rows []dbgen.CoLearnerActivitiesRow) []int64 {
	var out []int64
	for _, a := range rows {
		if !slices.Contains(out, a.InstitutionID) {
			out = append(out, a.InstitutionID)
		}
	}
	return out
}

func addPatrons(ctx context.Context, q *dbgen.Queries, school int64, into map[int64][]Named) error {
	rows, err := q.CoActivityPatrons(ctx, school)
	if err != nil {
		return err
	}
	for _, p := range rows {
		into[p.ActivityID] = append(into[p.ActivityID], Named{ID: p.ID, Name: p.Name})
	}
	return nil
}

func orEmpty(n []Named) []Named {
	if n == nil {
		return []Named{}
	}
	return n
}

// openTo is every current activity at the learner's schools that is open to their class and that they are not in,
// in the order the week runs.
func openTo(ctx context.Context, q *dbgen.Queries, learner int64, mine []dbgen.CoLearnerActivitiesRow) ([]LearnerActivity, error) {
	places, err := q.CoLearnerPlaces(ctx, learner)
	if err != nil {
		return nil, err
	}
	out := []LearnerActivity{}
	for _, p := range places {
		school, err := q.CoSchoolName(ctx, p.InstitutionID)
		if err != nil {
			return nil, err
		}
		acts, err := schoolActivities(ctx, q, p.InstitutionID)
		if err != nil {
			return nil, err
		}
		for _, a := range acts {
			joined := slices.ContainsFunc(mine, func(m dbgen.CoLearnerActivitiesRow) bool { return m.ID == a.ID && m.Member })
			if joined || !openToClass(a.Classes, p.ClassLevelID) {
				continue
			}
			out = append(out, LearnerActivity{ID: a.ID, SchoolName: school, Kind: a.Kind, ClubArea: a.ClubArea, Name: a.Name,
				MeetingDay: a.MeetingDay, StartTime: a.StartTime, EndTime: a.EndTime, Patrons: a.Patrons, Records: []TermRecord{}})
		}
	}
	return out, nil
}

// openToClass: an activity that names no class is open to every class.
func openToClass(classes []Named, class int64) bool {
	return len(classes) == 0 || slices.ContainsFunc(classes, func(c Named) bool { return c.ID == class })
}

// join is POST /api/v1/learner/co-curricular/{activity}/join/: a learner joins an activity open to their class at
// their school, and reads their record again.
func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, err := urlID(r, "activity", errNoActivity)
	if err == nil {
		err = h.joinActivity(r.Context(), user, id)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	h.learnerView(w, r)
}

func (h *Handler) joinActivity(ctx context.Context, user identity.User, id int64) error {
	if user.Role != "student" {
		return errNotLearner
	}
	q := dbgen.New(h.pool)
	a, err := q.CoActivityForJoin(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoActivity
	}
	if err != nil {
		return err
	}
	places, err := q.CoLearnerPlaces(ctx, user.ID)
	if err != nil {
		return err
	}
	at := slices.IndexFunc(places, func(p dbgen.CoLearnerPlacesRow) bool { return p.InstitutionID == a.InstitutionID })
	if at < 0 {
		return errNoActivity
	}
	classes, err := q.CoJoinClasses(ctx, id)
	if err != nil {
		return err
	}
	if len(classes) > 0 && !slices.Contains(classes, places[at].ClassLevelID) {
		return errNotOpen
	}
	_, err = q.AddCoMember(ctx, dbgen.AddCoMemberParams{ActivityID: id, LearnerID: user.ID, AddedBy: user8(user.ID)})
	return err
}

// Unrecorded is GET /api/v1/schools/{school}/co-curricular/unrecorded/?term=: before a term's report cards are
// published, the learners with a card who have no co-curricular record that term, and whether they are in any activity.
type Unrecorded struct {
	TermID   *int64          `json:"term_id"`
	Learners []UnrecordedOne `json:"learners"`
}

// UnrecordedOne is a learner with no record this term; placed is whether they belong to any current activity.
type UnrecordedOne struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Placed bool   `json:"placed"`
}

func (h *Handler) unrecorded(w http.ResponseWriter, r *http.Request) {
	school, err := urlID(r, "school", errNoSchool)
	q := dbgen.New(h.pool)
	if err == nil {
		_, err = leadSchool(r.Context(), q, identity.UserFrom(r.Context()).ID, school)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	out := Unrecorded{Learners: []UnrecordedOne{}}
	term := requestedTerm(r)
	if term == 0 {
		httpx.WriteJSON(w, http.StatusOK, out)
		return
	}
	out.TermID = &term
	rows, err := q.CoUnrecorded(r.Context(), dbgen.CoUnrecordedParams{School: school, TermID: term})
	if err != nil {
		writeError(w, err)
		return
	}
	for _, l := range rows {
		out.Learners = append(out.Learners, UnrecordedOne{ID: l.StudentID, Name: l.Name, Placed: l.Placed})
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}
