package cocurricular

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Named is anything shown by id and name: a class, a patron, a learner.
type Named struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// StaffMember is one of the school's staff who may be a patron.
type StaffMember struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

// Learner is one of the school's learners with their class.
type Learner struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	ClassName string `json:"class_name"`
}

// Activity is one activity of a school's programme.
type Activity struct {
	ID           int64   `json:"id"`
	Kind         string  `json:"kind"`
	ClubArea     *string `json:"club_area"`
	Name         string  `json:"name"`
	Description  string  `json:"description"`
	MeetingDay   *int16  `json:"meeting_day"`
	StartTime    string  `json:"start_time"`
	EndTime      string  `json:"end_time"`
	Classes      []Named `json:"classes"`
	Patrons      []Named `json:"patrons"`
	MembersCount int32   `json:"members_count"`
}

// Block is the timetable's co-curricular time.
type Block struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

// Programme is GET /api/v1/schools/{school}/co-curricular/.
type Programme struct {
	SchoolID      int64         `json:"school_id"`
	SchoolName    string        `json:"school_name"`
	SchoolLevel   string        `json:"school_level"`
	Block         *Block        `json:"block"`
	Kinds         []Option      `json:"kinds"`
	ClubAreas     []Option      `json:"club_areas"`
	Classes       []Named       `json:"classes"`
	Staff         []StaffMember `json:"staff"`
	Activities    []Activity    `json:"activities"`
	LearnersCount int           `json:"learners_count"`
	Unplaced      []Learner     `json:"unplaced"`
}

// ActivityInput is an activity as a school leader sets it up.
type ActivityInput struct {
	Kind          string  `json:"kind"`
	ClubArea      string  `json:"club_area"`
	Name          string  `json:"name"`
	Description   string  `json:"description"`
	MeetingDay    *int16  `json:"meeting_day"`
	StartTime     string  `json:"start_time"`
	EndTime       string  `json:"end_time"`
	ClassLevelIDs []int64 `json:"class_level_ids"`
	PatronIDs     []int64 `json:"patron_ids"`
}

// leadSchool loads a school whose programme the user leads.
func leadSchool(ctx context.Context, q *dbgen.Queries, user, school int64) (dbgen.CoSchoolRow, error) {
	s, err := q.CoSchool(ctx, dbgen.CoSchoolParams{UserID: user, LeadRoles: roles.CoCurricularLeads, School: school})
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

func schoolClasses(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow) ([]Named, error) {
	rows, err := q.CoSchoolClasses(ctx, dbgen.CoSchoolClassesParams{Country: s.CountryCode, SchoolLevel: strings.ToLower(s.SchoolLevel)})
	if err != nil {
		return nil, err
	}
	out := make([]Named, 0, len(rows))
	for _, r := range rows {
		out = append(out, Named{ID: r.ID, Name: r.Name})
	}
	return out, nil
}

func (h *Handler) programme(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow) (Programme, error) {
	p := Programme{SchoolID: s.ID, SchoolName: s.Name, SchoolLevel: s.SchoolLevel, Kinds: kinds, ClubAreas: clubAreas}
	if strings.EqualFold(s.SchoolLevel, "secondary") {
		p.Block = &Block{Start: blockStart, End: blockEnd}
	}
	var err error
	if p.Classes, err = schoolClasses(ctx, q, s); err != nil {
		return p, err
	}
	staff, err := q.CoSchoolStaff(ctx, dbgen.CoSchoolStaffParams{School: s.ID, StaffRoles: roles.Staff})
	if err != nil {
		return p, err
	}
	p.Staff = make([]StaffMember, 0, len(staff))
	for _, m := range staff {
		p.Staff = append(p.Staff, StaffMember{ID: m.ID, Name: m.Name, Role: m.Role})
	}
	slices.SortFunc(p.Staff, func(a, b StaffMember) int { return strings.Compare(a.Name, b.Name) })
	if p.Activities, err = schoolActivities(ctx, q, s.ID); err != nil {
		return p, err
	}
	learners, err := q.CoSchoolLearners(ctx, s.ID)
	if err != nil {
		return p, err
	}
	placed, err := q.CoPlacedLearners(ctx, s.ID)
	if err != nil {
		return p, err
	}
	p.LearnersCount = len(learners)
	p.Unplaced = []Learner{}
	for _, l := range learners {
		if !slices.Contains(placed, l.ID) {
			p.Unplaced = append(p.Unplaced, Learner{ID: l.ID, Name: l.Name, ClassName: l.ClassName})
		}
	}
	return p, nil
}

func schoolActivities(ctx context.Context, q *dbgen.Queries, school int64) ([]Activity, error) {
	rows, err := q.CoActivities(ctx, school)
	if err != nil {
		return nil, err
	}
	classes, err := q.CoActivityClasses(ctx, school)
	if err != nil {
		return nil, err
	}
	patrons, err := q.CoActivityPatrons(ctx, school)
	if err != nil {
		return nil, err
	}
	out := make([]Activity, 0, len(rows))
	for _, r := range rows {
		a := toActivity(r.ID, r.Kind, r.ClubArea, r.Name, r.Description, r.MeetingDay, r.StartTime, r.EndTime, r.MembersCount)
		for _, c := range classes {
			if c.ActivityID == r.ID {
				a.Classes = append(a.Classes, Named{ID: c.ID, Name: c.Name})
			}
		}
		for _, p := range patrons {
			if p.ActivityID == r.ID {
				a.Patrons = append(a.Patrons, Named{ID: p.ID, Name: p.Name})
			}
		}
		out = append(out, a)
	}
	return out, nil
}

func toActivity(id int64, kind string, area pgtype.Text, name, desc string, day pgtype.Int2, start, end pgtype.Time, members int32) Activity {
	a := Activity{ID: id, Kind: kind, ClubArea: optText(area), Name: name, Description: desc,
		StartTime: clock(start), EndTime: clock(end), Classes: []Named{}, Patrons: []Named{}, MembersCount: members}
	if day.Valid {
		a.MeetingDay = &day.Int16
	}
	return a
}

func (h *Handler) getProgramme(w http.ResponseWriter, r *http.Request) {
	school, err := urlID(r, "school", errNoSchool)
	if err != nil {
		writeError(w, err)
		return
	}
	q := dbgen.New(h.pool)
	s, err := leadSchool(r.Context(), q, identity.UserFrom(r.Context()).ID, school)
	if err != nil {
		writeError(w, err)
		return
	}
	p, err := h.programme(r.Context(), q, s)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// changeProgramme runs a change to a school's programme as one of its leads and answers with the programme.
func (h *Handler) changeProgramme(w http.ResponseWriter, r *http.Request, status int, change func(context.Context, *dbgen.Queries, dbgen.CoSchoolRow, int64) error) {
	school, err := urlID(r, "school", errNoSchool)
	if err != nil {
		writeError(w, err)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	var p Programme
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		s, err := leadSchool(r.Context(), q, user, school)
		if err != nil {
			return err
		}
		if err := change(r.Context(), q, s, user); err != nil {
			return err
		}
		p, err = h.programme(r.Context(), q, s)
		return err
	})
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, status, p)
}

func (h *Handler) createActivity(w http.ResponseWriter, r *http.Request) {
	var in ActivityInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeProgramme(w, r, http.StatusCreated, func(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow, user int64) error {
		v, err := validActivity(ctx, q, s, in)
		if err != nil {
			return err
		}
		id, err := q.CreateCoActivity(ctx, dbgen.CreateCoActivityParams{InstitutionID: s.ID, Kind: in.Kind, ClubArea: v.area,
			Name: v.name, Description: v.desc, MeetingDay: v.day, StartTime: v.start, EndTime: v.end, CreatedBy: user8(user)})
		if err != nil {
			return err
		}
		if err := setLinks(ctx, q, id, v); err != nil {
			return err
		}
		return tellPatrons(ctx, q, v, nil)
	})
}

func (h *Handler) updateActivity(w http.ResponseWriter, r *http.Request) {
	var in ActivityInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeProgramme(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow, _ int64) error {
		id, err := urlID(r, "activity", errNoActivity)
		if err != nil {
			return err
		}
		v, err := validActivity(ctx, q, s, in)
		if err != nil {
			return err
		}
		n, err := q.UpdateCoActivity(ctx, dbgen.UpdateCoActivityParams{Kind: in.Kind, ClubArea: v.area, Name: v.name,
			Description: v.desc, MeetingDay: v.day, StartTime: v.start, EndTime: v.end, ID: id, InstitutionID: s.ID})
		if err != nil {
			return err
		}
		if n == 0 {
			return errNoActivity
		}
		before, err := q.CoPatronIDs(ctx, id)
		if err != nil {
			return err
		}
		if err := q.ClearCoActivityClasses(ctx, id); err != nil {
			return err
		}
		if err := q.ClearCoPatrons(ctx, id); err != nil {
			return err
		}
		if err := setLinks(ctx, q, id, v); err != nil {
			return err
		}
		return tellPatrons(ctx, q, v, before)
	})
}

func (h *Handler) archiveActivity(w http.ResponseWriter, r *http.Request) {
	h.changeProgramme(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow, _ int64) error {
		id, err := urlID(r, "activity", errNoActivity)
		if err != nil {
			return err
		}
		n, err := q.ArchiveCoActivity(ctx, dbgen.ArchiveCoActivityParams{ID: id, InstitutionID: s.ID})
		if err == nil && n == 0 {
			err = errNoActivity
		}
		return err
	})
}

// validatedActivity is an ActivityInput the rules accept, ready to store.
type validatedActivity struct {
	area       pgtype.Text
	name, desc string
	day        pgtype.Int2
	start, end pgtype.Time
	classes    []int64
	patrons    []int64
}

const (
	maxName        = 120
	maxDescription = 1000
)

func validActivity(ctx context.Context, q *dbgen.Queries, s dbgen.CoSchoolRow, in ActivityInput) (validatedActivity, error) {
	v := validatedActivity{name: strings.TrimSpace(in.Name), desc: strings.TrimSpace(in.Description)}
	if !hasOption(kinds, in.Kind) {
		return v, bad("Choose one of the guideline's eight kinds of activity.")
	}
	switch {
	case in.Kind == "club" && !hasOption(clubAreas, in.ClubArea):
		return v, bad("Choose the club's area.")
	case in.Kind != "club" && in.ClubArea != "":
		return v, bad("Only a club has an area.")
	case in.Kind == "club":
		v.area = pgtype.Text{String: in.ClubArea, Valid: true}
	}
	if v.name == "" || utf8.RuneCountInString(v.name) > maxName {
		return v, bad("Give the activity a name of up to %d characters.", maxName)
	}
	if utf8.RuneCountInString(v.desc) > maxDescription {
		return v, bad("Keep the description to %d characters.", maxDescription)
	}
	if err := validTime(&v, in); err != nil {
		return v, err
	}
	classes, err := schoolClasses(ctx, q, s)
	if err != nil {
		return v, err
	}
	for _, id := range in.ClassLevelIDs {
		if !slices.ContainsFunc(classes, func(c Named) bool { return c.ID == id }) {
			return v, bad("The school does not teach one of those classes.")
		}
	}
	v.classes = uniq(in.ClassLevelIDs)
	v.patrons = uniq(in.PatronIDs)
	if len(v.patrons) == 0 {
		return v, bad("Choose at least one patron.")
	}
	staff, err := q.CoSchoolStaff(ctx, dbgen.CoSchoolStaffParams{School: s.ID, StaffRoles: roles.Staff})
	if err != nil {
		return v, err
	}
	for _, id := range v.patrons {
		if !slices.ContainsFunc(staff, func(m dbgen.CoSchoolStaffRow) bool { return m.ID == id }) {
			return v, bad("A patron must be one of the school's staff.")
		}
	}
	return v, nil
}

func validTime(v *validatedActivity, in ActivityInput) error {
	var err error
	if v.start, err = parseClock(in.StartTime); err != nil {
		return err
	}
	if v.end, err = parseClock(in.EndTime); err != nil {
		return err
	}
	if v.start.Valid != v.end.Valid || (v.start.Valid && v.start.Microseconds >= v.end.Microseconds) {
		return bad("Give a start and an end time, the end after the start.")
	}
	if in.MeetingDay != nil {
		if *in.MeetingDay < 1 || *in.MeetingDay > 7 {
			return bad("Choose a day from Monday to Sunday.")
		}
		if !v.start.Valid {
			return bad("Give the time it meets on that day.")
		}
		v.day = pgtype.Int2{Int16: *in.MeetingDay, Valid: true}
	}
	return nil
}

func setLinks(ctx context.Context, q *dbgen.Queries, id int64, v validatedActivity) error {
	if err := q.AddCoActivityClasses(ctx, dbgen.AddCoActivityClassesParams{ActivityID: id, ClassLevelIds: v.classes}); err != nil {
		return err
	}
	return q.AddCoPatrons(ctx, dbgen.AddCoPatronsParams{ActivityID: id, UserIds: v.patrons})
}

func uniq(ids []int64) []int64 {
	out := []int64{}
	for _, id := range ids {
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}
