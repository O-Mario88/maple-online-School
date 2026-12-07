package cocurricular

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// PatronActivity is one activity on a patron's list in Teach › Class spaces.
type PatronActivity struct {
	ID           int64   `json:"id"`
	SchoolID     int64   `json:"school_id"`
	SchoolName   string  `json:"school_name"`
	Kind         string  `json:"kind"`
	ClubArea     *string `json:"club_area"`
	Name         string  `json:"name"`
	MeetingDay   *int16  `json:"meeting_day"`
	StartTime    string  `json:"start_time"`
	EndTime      string  `json:"end_time"`
	MembersCount int32   `json:"members_count"`
}

// Term is one of the school's terms, for the record.
type Term struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Active bool   `json:"active"`
}

// Record is a member's record for a term, in the guideline's words. It holds no score, grade or mark.
type Record struct {
	Attendance    string    `json:"attendance"`
	Participation string    `json:"participation"`
	Interest      string    `json:"interest"`
	Teamwork      string    `json:"teamwork"`
	Initiative    string    `json:"initiative"`
	Leadership    *string   `json:"leadership"`
	Skills        string    `json:"skills"`
	Conduct       string    `json:"conduct"`
	Comment       string    `json:"comment"`
	AssessedBy    string    `json:"assessed_by"`
	AssessedAt    time.Time `json:"assessed_at"`
}

// Member is one of an activity's members.
type Member struct {
	ID               int64   `json:"id"`
	Name             string  `json:"name"`
	ClassName        string  `json:"class_name"`
	Consent          bool    `json:"consent"`
	MeetingsAttended int32   `json:"meetings_attended"`
	Record           *Record `json:"record"`
}

// Meeting is one meeting and who came.
type Meeting struct {
	ID         int64   `json:"id"`
	Date       string  `json:"date"`
	Note       string  `json:"note"`
	PresentIDs []int64 `json:"present_ids"`
}

// Turn is one turn of a roster.
type Turn struct {
	ID       int64   `json:"id"`
	Date     string  `json:"date"`
	Duty     string  `json:"duty"`
	Learners []Named `json:"learners"`
}

// Visit is a field visit's preparation and reflection.
type Visit struct {
	Site        string     `json:"site"`
	VisitDate   string     `json:"visit_date"`
	Tasks       string     `json:"tasks"`
	Tools       string     `json:"tools"`
	SafetyRules string     `json:"safety_rules"`
	Reflection  string     `json:"reflection"`
	UpdatedBy   string     `json:"updated_by"`
	UpdatedAt   *time.Time `json:"updated_at"`
}

// Detail is GET /api/v1/co-curricular/{activity}/: everything its patron keeps.
type Detail struct {
	Activity   Activity  `json:"activity"`
	SchoolID   int64     `json:"school_id"`
	SchoolName string    `json:"school_name"`
	Leads      bool      `json:"leads"`
	Terms      []Term    `json:"terms"`
	TermID     *int64    `json:"term_id"`
	Areas      []Area    `json:"areas"`
	Members    []Member  `json:"members"`
	Candidates []Learner `json:"candidates"`
	Meetings   []Meeting `json:"meetings"`
	Turns      []Turn    `json:"turns"`
	Visit      *Visit    `json:"visit"`
}

func (h *Handler) patronActivities(w http.ResponseWriter, r *http.Request) {
	rows, err := dbgen.New(h.pool).PatronActivities(r.Context(), dbgen.PatronActivitiesParams{
		UserID: identity.UserFrom(r.Context()).ID, StaffRoles: roles.Staff})
	if err != nil {
		writeError(w, err)
		return
	}
	out := make([]PatronActivity, 0, len(rows))
	for _, a := range rows {
		p := PatronActivity{ID: a.ID, SchoolID: a.InstitutionID, SchoolName: a.SchoolName, Kind: a.Kind, ClubArea: optText(a.ClubArea),
			Name: a.Name, StartTime: clock(a.StartTime), EndTime: clock(a.EndTime), MembersCount: a.MembersCount}
		if a.MeetingDay.Valid {
			p.MeetingDay = &a.MeetingDay.Int16
		}
		out = append(out, p)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"activities": out})
}

// keptActivity loads an activity the user keeps: as its patron or as a lead of its school's programme.
func keptActivity(ctx context.Context, q *dbgen.Queries, user, id int64) (dbgen.CoActivityRow, error) {
	a, err := q.CoActivity(ctx, dbgen.CoActivityParams{UserID: user, StaffRoles: roles.Staff, LeadRoles: roles.CoCurricularLeads, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return a, errNoActivity
	}
	if err != nil {
		return a, err
	}
	if !a.IsPatron && !a.Leads {
		return a, errNotPatron
	}
	return a, nil
}

func (h *Handler) getActivity(w http.ResponseWriter, r *http.Request) {
	id, err := urlID(r, "activity", errNoActivity)
	if err != nil {
		writeError(w, err)
		return
	}
	q := dbgen.New(h.pool)
	a, err := keptActivity(r.Context(), q, identity.UserFrom(r.Context()).ID, id)
	if err != nil {
		writeError(w, err)
		return
	}
	d, err := detail(r.Context(), q, a, requestedTerm(r))
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, d)
}

func requestedTerm(r *http.Request) int64 {
	t, _ := strconv.ParseInt(r.URL.Query().Get("term"), 10, 64)
	return t
}

// changeActivity runs a change to an activity its keeper makes and answers with the activity, for the term asked.
func (h *Handler) changeActivity(w http.ResponseWriter, r *http.Request, status int, change func(context.Context, *dbgen.Queries, dbgen.CoActivityRow, int64) (int64, error)) {
	id, err := urlID(r, "activity", errNoActivity)
	if err != nil {
		writeError(w, err)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	var d Detail
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		a, err := keptActivity(r.Context(), q, user, id)
		if err != nil {
			return err
		}
		term, err := change(r.Context(), q, a, user)
		if err != nil {
			return err
		}
		if term == 0 {
			term = requestedTerm(r)
		}
		d, err = detail(r.Context(), q, a, term)
		return err
	})
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, status, d)
}

func detail(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, term int64) (Detail, error) {
	d := Detail{SchoolID: a.InstitutionID, SchoolName: a.SchoolName, Leads: a.Leads, Areas: areas,
		Activity: toActivity(a.ID, a.Kind, a.ClubArea, a.Name, a.Description, a.MeetingDay, a.StartTime, a.EndTime, 0)}
	all, err := schoolActivities(ctx, q, a.InstitutionID)
	if err != nil {
		return d, err
	}
	if i := slices.IndexFunc(all, func(x Activity) bool { return x.ID == a.ID }); i >= 0 {
		d.Activity = all[i]
	}
	if d.Terms, d.TermID, err = terms(ctx, q, a.InstitutionID, term); err != nil {
		return d, err
	}
	if d.Members, d.Candidates, err = members(ctx, q, a, d.Activity, d.TermID); err != nil {
		return d, err
	}
	if d.Meetings, err = meetings(ctx, q, a.ID); err != nil {
		return d, err
	}
	if d.Turns, err = turns(ctx, q, a.ID); err != nil {
		return d, err
	}
	if a.Kind == "field_visit" {
		d.Visit, err = visit(ctx, q, a.ID)
	}
	return d, err
}

// terms lists the school's terms and picks the one asked for, else the active one, else the latest.
func terms(ctx context.Context, q *dbgen.Queries, school, asked int64) ([]Term, *int64, error) {
	rows, err := q.CoTerms(ctx, school)
	if err != nil {
		return nil, nil, err
	}
	out := make([]Term, 0, len(rows))
	var chosen *int64
	for _, t := range rows {
		out = append(out, Term{ID: t.ID, Name: t.Name, Active: t.IsActive})
	}
	for _, pick := range []func(Term) bool{
		func(t Term) bool { return t.ID == asked },
		func(t Term) bool { return t.Active },
		func(Term) bool { return true },
	} {
		if i := slices.IndexFunc(out, pick); i >= 0 && chosen == nil {
			chosen = &out[i].ID
		}
	}
	return out, chosen, nil
}

// eligible are the school's learners in the classes the activity is open to (every class when it names none).
func eligible(ctx context.Context, q *dbgen.Queries, school int64, act Activity) ([]dbgen.CoSchoolLearnersRow, error) {
	all, err := q.CoSchoolLearners(ctx, school)
	if err != nil {
		return nil, err
	}
	if len(act.Classes) == 0 {
		return all, nil
	}
	out := []dbgen.CoSchoolLearnersRow{}
	for _, l := range all {
		if slices.ContainsFunc(act.Classes, func(c Named) bool { return c.ID == l.ClassLevelID }) {
			out = append(out, l)
		}
	}
	return out, nil
}

func members(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, act Activity, term *int64) ([]Member, []Learner, error) {
	rows, err := q.CoMembers(ctx, a.ID)
	if err != nil {
		return nil, nil, err
	}
	learners, err := q.CoSchoolLearners(ctx, a.InstitutionID)
	if err != nil {
		return nil, nil, err
	}
	var records []dbgen.CoRecordsRow
	if term != nil {
		if records, err = q.CoRecords(ctx, dbgen.CoRecordsParams{ActivityID: a.ID, TermID: *term}); err != nil {
			return nil, nil, err
		}
	}
	out := make([]Member, 0, len(rows))
	for _, m := range rows {
		mem := Member{ID: m.LearnerID, Name: m.Name, Consent: m.Consent, MeetingsAttended: m.MeetingsAttended}
		if i := slices.IndexFunc(learners, func(l dbgen.CoSchoolLearnersRow) bool { return l.ID == m.LearnerID }); i >= 0 {
			mem.ClassName = learners[i].ClassName
		}
		if i := slices.IndexFunc(records, func(r dbgen.CoRecordsRow) bool { return r.LearnerID == m.LearnerID }); i >= 0 {
			mem.Record = toRecord(records[i])
		}
		out = append(out, mem)
	}
	open, err := eligible(ctx, q, a.InstitutionID, act)
	if err != nil {
		return nil, nil, err
	}
	candidates := []Learner{}
	for _, l := range open {
		if !slices.ContainsFunc(out, func(m Member) bool { return m.ID == l.ID }) {
			candidates = append(candidates, Learner{ID: l.ID, Name: l.Name, ClassName: l.ClassName})
		}
	}
	return out, candidates, nil
}

func toRecord(r dbgen.CoRecordsRow) *Record {
	return &Record{Attendance: r.Attendance, Participation: r.Participation, Interest: r.Interest, Teamwork: r.Teamwork,
		Initiative: r.Initiative, Leadership: optText(r.Leadership), Skills: r.Skills, Conduct: r.Conduct,
		Comment: r.Comment, AssessedBy: r.AssessedByName, AssessedAt: r.AssessedAt.Time}
}

func meetings(ctx context.Context, q *dbgen.Queries, activity int64) ([]Meeting, error) {
	rows, err := q.CoMeetings(ctx, activity)
	if err != nil {
		return nil, err
	}
	out := make([]Meeting, 0, len(rows))
	for _, m := range rows {
		out = append(out, Meeting{ID: m.ID, Date: dateString(m.MeetingDate), Note: m.Note, PresentIDs: m.PresentIds})
	}
	return out, nil
}

func turns(ctx context.Context, q *dbgen.Queries, activity int64) ([]Turn, error) {
	rows, err := q.CoTurns(ctx, activity)
	if err != nil {
		return nil, err
	}
	learners, err := q.CoTurnLearners(ctx, activity)
	if err != nil {
		return nil, err
	}
	out := make([]Turn, 0, len(rows))
	for _, t := range rows {
		turn := Turn{ID: t.ID, Date: dateString(t.TurnDate), Duty: t.Duty, Learners: []Named{}}
		for _, l := range learners {
			if l.TurnID == t.ID {
				turn.Learners = append(turn.Learners, Named{ID: l.ID, Name: l.Name})
			}
		}
		out = append(out, turn)
	}
	return out, nil
}

func visit(ctx context.Context, q *dbgen.Queries, activity int64) (*Visit, error) {
	v, err := q.CoVisit(ctx, activity)
	if errors.Is(err, pgx.ErrNoRows) {
		return &Visit{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := &Visit{Site: v.Site, VisitDate: dateString(v.VisitDate), Tasks: v.Tasks, Tools: v.Tools,
		SafetyRules: v.SafetyRules, Reflection: v.Reflection, UpdatedBy: v.UpdatedByName}
	if v.UpdatedAt.Valid {
		out.UpdatedAt = &v.UpdatedAt.Time
	}
	return out, nil
}
