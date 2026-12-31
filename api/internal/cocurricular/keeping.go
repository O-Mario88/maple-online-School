package cocurricular

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/jackc/pgx/v5/pgtype"
)

// What a patron keeps for an activity: its members, meetings, records, roster and field visit.

const (
	maxNote       = 500
	maxComment    = 600
	maxDuty       = 200
	maxSite       = 200
	maxTasks      = 1500
	maxTools      = 1000
	maxSafety     = 1500
	maxReflection = 2000
)

type memberInput struct {
	LearnerID int64 `json:"learner_id"`
}

type consentInput struct {
	Consent bool `json:"consent"`
}

type meetingInput struct {
	Date       string  `json:"date"`
	Note       string  `json:"note"`
	PresentIDs []int64 `json:"present_ids"`
}

type recordInput struct {
	TermID        int64   `json:"term_id"`
	Attendance    string  `json:"attendance"`
	Participation string  `json:"participation"`
	Interest      string  `json:"interest"`
	Teamwork      string  `json:"teamwork"`
	Initiative    string  `json:"initiative"`
	Leadership    *string `json:"leadership"`
	Skills        string  `json:"skills"`
	Conduct       string  `json:"conduct"`
	Comment       string  `json:"comment"`
}

type turnInput struct {
	Date       string  `json:"date"`
	Duty       string  `json:"duty"`
	LearnerIDs []int64 `json:"learner_ids"`
}

type visitInput struct {
	Site        string `json:"site"`
	VisitDate   string `json:"visit_date"`
	Tasks       string `json:"tasks"`
	Tools       string `json:"tools"`
	SafetyRules string `json:"safety_rules"`
	Reflection  string `json:"reflection"`
}

func (h *Handler) addMember(w http.ResponseWriter, r *http.Request) {
	var in memberInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, http.StatusCreated, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		all, err := schoolActivities(ctx, q, a.InstitutionID)
		if err != nil {
			return 0, err
		}
		act := all[slices.IndexFunc(all, func(x Activity) bool { return x.ID == a.ID })]
		open, err := eligible(ctx, q, a.InstitutionID, act)
		if err != nil {
			return 0, err
		}
		if !slices.ContainsFunc(open, func(l dbgen.CoSchoolLearnersRow) bool { return l.ID == in.LearnerID }) {
			return 0, bad("Only the school's learners in the classes it is open to may join.")
		}
		n, err := q.AddCoMember(ctx, dbgen.AddCoMemberParams{ActivityID: a.ID, LearnerID: in.LearnerID, AddedBy: user8(user)})
		if err == nil && n == 0 {
			err = bad("That learner is already a member.")
		}
		if err != nil {
			return 0, err
		}
		return 0, tellLearner(ctx, q, in.LearnerID, "You are in "+a.Name, "Your school placed you in it. Open your portfolio to see it.")
	})
}

func (h *Handler) removeMember(w http.ResponseWriter, r *http.Request) {
	h.changeActivity(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, _ int64) (int64, error) {
		learner, err := urlID(r, "learner", bad("No such member."))
		if err != nil {
			return 0, err
		}
		n, err := q.RemoveCoMember(ctx, dbgen.RemoveCoMemberParams{ActivityID: a.ID, LearnerID: learner})
		if err == nil && n == 0 {
			err = bad("That learner is not a member.")
		}
		return 0, err
	})
}

func (h *Handler) setConsent(w http.ResponseWriter, r *http.Request) {
	var in consentInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		if a.Kind != "field_visit" {
			return 0, bad("A parent's consent is kept for field visits.")
		}
		learner, err := urlID(r, "learner", bad("No such member."))
		if err != nil {
			return 0, err
		}
		n, err := q.SetCoConsent(ctx, dbgen.SetCoConsentParams{Consent: in.Consent, RecordedBy: user, ActivityID: a.ID, LearnerID: learner})
		if err == nil && n == 0 {
			err = bad("That learner is not a member.")
		}
		return 0, err
	})
}

// memberIDs are the activity's members, to check that only they are marked present or given a turn.
func memberIDs(ctx context.Context, q *dbgen.Queries, activity int64) ([]int64, error) {
	rows, err := q.CoMembers(ctx, activity)
	if err != nil {
		return nil, err
	}
	out := make([]int64, 0, len(rows))
	for _, m := range rows {
		out = append(out, m.LearnerID)
	}
	return out, nil
}

func allMembers(ctx context.Context, q *dbgen.Queries, activity int64, ids []int64) error {
	members, err := memberIDs(ctx, q, activity)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if !slices.Contains(members, id) {
			return bad("Only the activity's members can be marked.")
		}
	}
	return nil
}

func (h *Handler) createMeeting(w http.ResponseWriter, r *http.Request) {
	h.saveMeeting(w, r, http.StatusCreated, 0)
}

func (h *Handler) updateMeeting(w http.ResponseWriter, r *http.Request) {
	id, err := urlID(r, "meeting", bad("No such meeting."))
	if err != nil {
		writeError(w, err)
		return
	}
	h.saveMeeting(w, r, http.StatusOK, id)
}

func (h *Handler) saveMeeting(w http.ResponseWriter, r *http.Request, status int, id int64) {
	var in meetingInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, status, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		date, err := parseDate(in.Date, true)
		if err != nil {
			return 0, err
		}
		if schoolday.DaysSince(date.Time, time.Now()) < 0 {
			return 0, bad("That meeting hasn't happened yet. Take attendance on the day, or after it.")
		}
		note := strings.TrimSpace(in.Note)
		if utf8.RuneCountInString(note) > maxNote {
			return 0, bad("Keep the note to %d characters.", maxNote)
		}
		present := uniq(in.PresentIDs)
		if err := allMembers(ctx, q, a.ID, present); err != nil {
			return 0, err
		}
		taken, err := q.CoMeetingOnDate(ctx, dbgen.CoMeetingOnDateParams{ActivityID: a.ID, MeetingDate: date, ExceptID: id})
		if err != nil {
			return 0, err
		}
		if taken {
			return 0, bad("A meeting on that day is already recorded; open it to change who came.")
		}
		if id == 0 {
			id, err = q.CreateCoMeeting(ctx, dbgen.CreateCoMeetingParams{ActivityID: a.ID, MeetingDate: date, Note: note, RecordedBy: user8(user)})
		} else {
			var n int64
			n, err = q.UpdateCoMeeting(ctx, dbgen.UpdateCoMeetingParams{MeetingDate: date, Note: note, RecordedBy: user8(user), ID: id, ActivityID: a.ID})
			if err == nil && n == 0 {
				err = bad("No such meeting.")
			}
		}
		if err != nil {
			return 0, err
		}
		if err := q.ClearCoAttendance(ctx, id); err != nil {
			return 0, err
		}
		return 0, q.AddCoAttendance(ctx, dbgen.AddCoAttendanceParams{MeetingID: id, LearnerIds: present})
	})
}

func (h *Handler) saveRecord(w http.ResponseWriter, r *http.Request) {
	var in recordInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		learner, err := urlID(r, "learner", bad("No such member."))
		if err != nil {
			return 0, err
		}
		if err := validRecord(in); err != nil {
			return 0, err
		}
		members, err := memberIDs(ctx, q, a.ID)
		if err != nil {
			return 0, err
		}
		if !slices.Contains(members, learner) {
			return 0, bad("A record is kept for the activity's members.")
		}
		schoolTerms, err := q.CoTerms(ctx, a.InstitutionID)
		if err != nil {
			return 0, err
		}
		if !slices.ContainsFunc(schoolTerms, func(t dbgen.CoTermsRow) bool { return t.ID == in.TermID }) {
			return 0, bad("Choose one of the school's terms.")
		}
		if err := schoolterm.Open(ctx, q, in.TermID); err != nil {
			return 0, err
		}
		var leadership pgtype.Text
		if in.Leadership != nil && *in.Leadership != "" {
			leadership = pgtype.Text{String: *in.Leadership, Valid: true}
		}
		written, err := q.HasCoRecord(ctx, dbgen.HasCoRecordParams{ActivityID: a.ID, LearnerID: learner, TermID: in.TermID})
		if err != nil {
			return 0, err
		}
		if err := q.SaveCoRecord(ctx, dbgen.SaveCoRecordParams{ActivityID: a.ID, LearnerID: learner, TermID: in.TermID,
			Attendance: in.Attendance, Participation: in.Participation, Interest: in.Interest, Teamwork: in.Teamwork,
			Initiative: in.Initiative, Leadership: leadership, Skills: in.Skills, Conduct: in.Conduct,
			Comment: strings.TrimSpace(in.Comment), AssessedBy: user8(user)}); err != nil || written {
			return in.TermID, err
		}
		return in.TermID, tellLearner(ctx, q, learner, "Your record in "+a.Name+" is written", "Open your portfolio to read how you did this term.")
	})
}

// validRecord checks each area is described in its own words; leadership may be left out where it does not apply.
func validRecord(in recordInput) error {
	given := map[string]string{"attendance": in.Attendance, "participation": in.Participation, "interest": in.Interest,
		"teamwork": in.Teamwork, "initiative": in.Initiative, "skills": in.Skills, "conduct": in.Conduct}
	if in.Leadership != nil {
		given["leadership"] = *in.Leadership
	}
	for _, area := range areas {
		v := given[area.Key]
		if v == "" && area.Optional {
			continue
		}
		if !hasOption(areaOptions(area.Key), v) {
			return bad("Describe %s in one of its own words.", strings.ToLower(area.Label))
		}
	}
	if utf8.RuneCountInString(strings.TrimSpace(in.Comment)) > maxComment {
		return bad("Keep the comment to %d characters.", maxComment)
	}
	return nil
}

func (h *Handler) createTurn(w http.ResponseWriter, r *http.Request) {
	var in turnInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, http.StatusCreated, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		if !rosterKinds[a.Kind] {
			return 0, bad("Rosters are kept for community work and field visits.")
		}
		date, err := parseDate(in.Date, true)
		if err != nil {
			return 0, err
		}
		duty := strings.TrimSpace(in.Duty)
		if duty == "" || utf8.RuneCountInString(duty) > maxDuty {
			return 0, bad("Say what the duty is, in up to %d characters.", maxDuty)
		}
		learners := uniq(in.LearnerIDs)
		if len(learners) == 0 {
			return 0, bad("Choose whose turn it is.")
		}
		if err := allMembers(ctx, q, a.ID, learners); err != nil {
			return 0, err
		}
		id, err := q.CreateCoTurn(ctx, dbgen.CreateCoTurnParams{ActivityID: a.ID, TurnDate: date, Duty: duty, CreatedBy: user8(user)})
		if err != nil {
			return 0, err
		}
		return 0, q.AddCoTurnLearners(ctx, dbgen.AddCoTurnLearnersParams{TurnID: id, LearnerIds: learners})
	})
}

func (h *Handler) deleteTurn(w http.ResponseWriter, r *http.Request) {
	h.changeActivity(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, _ int64) (int64, error) {
		turn, err := urlID(r, "turn", bad("No such turn."))
		if err != nil {
			return 0, err
		}
		n, err := q.DeleteCoTurn(ctx, dbgen.DeleteCoTurnParams{ID: turn, ActivityID: a.ID})
		if err == nil && n == 0 {
			err = bad("No such turn.")
		}
		return 0, err
	})
}

func (h *Handler) saveVisit(w http.ResponseWriter, r *http.Request) {
	var in visitInput
	if err := decode(r, &in); err != nil {
		writeError(w, err)
		return
	}
	h.changeActivity(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries, a dbgen.CoActivityRow, user int64) (int64, error) {
		if a.Kind != "field_visit" {
			return 0, bad("Only a field visit is prepared as one.")
		}
		date, err := parseDate(in.VisitDate, false)
		if err != nil {
			return 0, err
		}
		fields := []struct {
			text, name string
			max        int
		}{
			{in.Site, "the site", maxSite}, {in.Tasks, "the tasks", maxTasks}, {in.Tools, "the tools", maxTools},
			{in.SafetyRules, "the safety rules", maxSafety}, {in.Reflection, "the reflection", maxReflection},
		}
		for _, f := range fields {
			if utf8.RuneCountInString(strings.TrimSpace(f.text)) > f.max {
				return 0, bad("Keep %s to %d characters.", f.name, f.max)
			}
		}
		return 0, q.SaveCoVisit(ctx, dbgen.SaveCoVisitParams{ActivityID: a.ID, Site: strings.TrimSpace(in.Site), VisitDate: date,
			Tasks: strings.TrimSpace(in.Tasks), Tools: strings.TrimSpace(in.Tools), SafetyRules: strings.TrimSpace(in.SafetyRules),
			Reflection: strings.TrimSpace(in.Reflection), UpdatedBy: user8(user)})
	})
}
