package teacherlearners

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/support"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	kindPack   = "intervention_pack"
	kindParent = "parent_update"
	kindGroup  = "small_group"

	maxStudents = 100
	maxSummary  = 500
	maxLabel    = 100
	maxGroup    = 80
)

// NewSupport is what a teacher does for learners of a cohort.
type NewSupport struct {
	CohortID         int64   `json:"cohort_id"`
	StudentIDs       []int64 `json:"student_ids"`
	Kind             string  `json:"kind"`
	Summary          string  `json:"summary"`
	CompetencyLabel  string  `json:"competency_label"`
	TopicID          int64   `json:"topic_id"`
	GroupName        string  `json:"group_name"`
	IncludeVideo     bool    `json:"include_video"`
	IncludeQuestions bool    `json:"include_questions"`
	AutoAssign       bool    `json:"auto_assign"`
}

// NotSent is a learner the support didn't reach, and why.
type NotSent struct {
	StudentID int64  `json:"student_id"`
	Reason    string `json:"reason"`
}

// Pack is what Maple would send a learner on their gap.
type Pack struct {
	TopicID      int64  `json:"topic_id"`
	Topic        string `json:"topic"`
	Video        string `json:"video"`
	VideoMinutes int    `json:"video_minutes"`
	Exercise     string `json:"exercise"`
	Questions    int    `json:"questions"`
}

// done is one learner's line in the teacher's record of what was really done.
type done struct {
	student        int64
	summary, label string
}

func (in NewSupport) trimmed() NewSupport {
	in.Summary, in.CompetencyLabel, in.GroupName = strings.TrimSpace(in.Summary), cut(in.CompetencyLabel, maxLabel), cut(in.GroupName, maxGroup)
	unique := make([]int64, 0, len(in.StudentIDs))
	for _, id := range in.StudentIDs {
		if id > 0 && !slices.Contains(unique, id) {
			unique = append(unique, id)
		}
	}
	in.StudentIDs = unique
	return in
}

// problem is the first thing wrong with the request, or "".
func (in NewSupport) problem() string {
	switch {
	case in.CohortID <= 0:
		return "Choose a class cohort."
	case !validKinds[in.Kind]:
		return "Choose a valid intervention type."
	case len(in.StudentIDs) == 0 || len(in.StudentIDs) > maxStudents:
		return "Select at least one student."
	case in.Summary == "" || len([]rune(in.Summary)) > maxSummary:
		return "Enter a summary up to 500 characters."
	case in.Kind == kindPack && !in.IncludeVideo && !in.IncludeQuestions:
		return "Choose the video, the questions or both."
	case in.Kind == kindGroup && in.GroupName == "":
		return "Enter a name for the group."
	}
	return ""
}

func cut(text string, most int) string {
	r := []rune(strings.TrimSpace(text))
	return strings.TrimSpace(string(r[:min(len(r), most)]))
}

// createInterventions does what the teacher asks for each learner and records it: study in their plan, a message to
// their parents, or a place in a squad of the class. What reached nobody is not recorded as done.
func (h *Handler) createInterventions(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	var in NewSupport
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Invalid intervention details.")
		return
	}
	in = in.trimmed()
	if why := in.problem(); why != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", why)
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	if _, err := q.GetTeacherCohortByID(ctx, dbgen.GetTeacherCohortByIDParams{
		ID: in.CohortID, TeacherID: user.ID, WorkspaceSchool: ws.Filter, ShowUnsorted: ws.ShowsUnsorted(),
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "Cohort not found.")
			return
		}
		failed(w, err)
		return
	}
	for _, student := range in.StudentIDs {
		enrolled, err := q.CohortHasStudent(ctx, dbgen.CohortHasStudentParams{CohortID: in.CohortID, StudentID: student})
		if err != nil {
			failed(w, err)
			return
		}
		if !enrolled {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "One or more students are not in this cohort.")
			return
		}
	}

	created, missed := []Intervention{}, []NotSent{}
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		lines, left, err := reach(ctx, tx, user, in)
		if err != nil {
			return err
		}
		if missed = append(missed, left...); len(lines) == 0 {
			return refusal{http.StatusConflict, left[0].Reason}
		}
		created, err = record(ctx, dbgen.New(tx), user.ID, in, lines)
		return err
	})
	var no refusal
	if errors.As(err, &no) {
		httpx.WriteError(w, no.status, map[int]string{http.StatusConflict: "conflict", http.StatusNotFound: "not_found"}[no.status], no.why)
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"interventions": created, "not_sent": missed})
}

// refusal is support that couldn't be given, with the words the teacher reads.
type refusal struct {
	status int
	why    string
}

func (r refusal) Error() string { return r.why }

// reach does the support, and answers who it reached and who it didn't.
func reach(ctx context.Context, tx pgx.Tx, user identity.User, in NewSupport) ([]done, []NotSent, error) {
	switch in.Kind {
	case kindPack:
		return sendPack(ctx, tx, user, in)
	case kindParent:
		return writeHome(ctx, tx, user, in)
	case kindGroup:
		return startGroup(ctx, tx, user, in)
	}
	return everyone(in, in.Summary, in.CompetencyLabel), nil, nil
}

func everyone(in NewSupport, summary, label string) []done {
	out := make([]done, 0, len(in.StudentIDs))
	for _, student := range in.StudentIDs {
		out = append(out, done{student: student, summary: summary, label: label})
	}
	return out
}

// classOf is the class a cohort's heatmap is drawn from, 0 for a cohort the teacher keeps by hand.
func classOf(ctx context.Context, db dbgen.DBTX, cohort int64) (int64, error) {
	var class int64
	err := db.QueryRow(ctx, `SELECT class_id FROM teacher_cohort_sources WHERE cohort_id = $1 AND recorded`, cohort).Scan(&class)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("the cohort's class: %w", err)
	}
	return class, nil
}

func sendPack(ctx context.Context, tx pgx.Tx, user identity.User, in NewSupport) ([]done, []NotSent, error) {
	class, err := classOf(ctx, tx, in.CohortID)
	if err != nil {
		return nil, nil, err
	}
	if class == 0 {
		return nil, nil, refusal{http.StatusConflict, "This class has no school subject, so Maple can't choose study for it. Set the work from Assignments."}
	}
	sent, err := support.SetPack(ctx, tx, support.Pack{Teacher: user, Class: class, Topic: in.TopicID, Video: in.IncludeVideo,
		Questions: in.IncludeQuestions, Required: in.AutoAssign}, in.StudentIDs)
	if err != nil {
		return nil, nil, err
	}
	lines, left := []done{}, []NotSent{}
	for _, s := range sent {
		if len(s.Titles) == 0 {
			left = append(left, NotSent{s.Learner, s.Reason})
			continue
		}
		lines = append(lines, done{student: s.Learner, summary: s.Summary(), label: cut(s.Topic, maxLabel)})
	}
	return lines, left, nil
}

func writeHome(ctx context.Context, tx pgx.Tx, user identity.User, in NewSupport) ([]done, []NotSent, error) {
	subject := "Progress update"
	if in.CompetencyLabel != "" {
		subject += ": " + in.CompetencyLabel
	}
	lines, left := []done{}, []NotSent{}
	for _, student := range in.StudentIDs {
		switch err := messages.WriteHome(ctx, tx, user, student, subject, in.Summary); {
		case errors.Is(err, messages.ErrNoParent):
			left = append(left, NotSent{student, "No parent is linked to them on Maple yet."})
		case errors.Is(err, messages.ErrNotFound):
			left = append(left, NotSent{student, "They aren't at a school with you, so Maple has no parent to write to here."})
		case err != nil:
			return nil, nil, err
		default:
			lines = append(lines, done{student: student, summary: in.Summary, label: in.CompetencyLabel})
		}
	}
	return lines, left, nil
}

// startGroup puts the learners in a squad of the class. A cohort the teacher keeps by hand has no class to hold one, so
// its group stays a list in the teacher's own record.
func startGroup(ctx context.Context, tx pgx.Tx, user identity.User, in NewSupport) ([]done, []NotSent, error) {
	class, err := classOf(ctx, tx, in.CohortID)
	if err != nil {
		return nil, nil, err
	}
	if class == 0 {
		return everyone(in, in.Summary, in.CompetencyLabel), nil, nil
	}
	var topic string
	if err := tx.QueryRow(ctx, `SELECT COALESCE((SELECT name FROM curriculum_topic WHERE id = $1), '')`, in.TopicID).Scan(&topic); err != nil {
		return nil, nil, fmt.Errorf("the group's topic: %w", err)
	}
	joined, err := classsquads.Group(ctx, tx, user.ID, class, in.TopicID, in.GroupName, in.StudentIDs)
	if err != nil {
		if status, why, ok := classsquads.Refused(err); ok {
			return nil, nil, refusal{status, why}
		}
		return nil, nil, err
	}
	lines, left := []done{}, []NotSent{}
	for _, student := range in.StudentIDs {
		if !slices.Contains(joined, student) {
			left = append(left, NotSent{student, "They are already in " + in.GroupName + "."})
			continue
		}
		lines = append(lines, done{student: student, summary: "Put in the squad " + in.GroupName + ", on " + topic + ".", label: cut(topic, maxLabel)})
	}
	return lines, left, nil
}

// record keeps what was done for each learner in the teacher's history.
func record(ctx context.Context, q *dbgen.Queries, teacher int64, in NewSupport, lines []done) ([]Intervention, error) {
	out := make([]Intervention, 0, len(lines))
	for _, l := range lines {
		row, err := q.CreateTeacherLearnerIntervention(ctx, dbgen.CreateTeacherLearnerInterventionParams{
			TeacherID: teacher, CohortID: in.CohortID, StudentID: l.student, Kind: in.Kind, Summary: l.summary, CompetencyLabel: l.label,
			GroupName: in.GroupName, IncludeVideo: in.IncludeVideo, IncludeQuestions: in.IncludeQuestions, AutoAssign: in.AutoAssign,
		})
		if err != nil {
			return nil, fmt.Errorf("create intervention: %w", err)
		}
		out = append(out, Intervention{
			ID: row.ID, CohortID: row.CohortID, StudentID: row.StudentID, Kind: row.Kind, Summary: row.Summary, CompetencyLabel: row.CompetencyLabel,
			GroupName: row.GroupName, IncludeVideo: row.IncludeVideo, IncludeQuestions: row.IncludeQuestions, AutoAssign: row.AutoAssign,
			CreatedAt: row.CreatedAt.Time,
		})
	}
	return out, nil
}

// packs puts on each learner's line what Maple would send them, for a cohort drawn from a class.
func packs(ctx context.Context, db dbgen.DBTX, user identity.User, class int64, rows []StudentRow) error {
	if class == 0 || len(rows) == 0 {
		return nil
	}
	learners := make([]int64, 0, len(rows))
	for _, r := range rows {
		learners = append(learners, r.ID)
	}
	offers, err := support.Offers(ctx, db, support.Pack{Teacher: user, Class: class, Video: true, Questions: true}, learners)
	if err != nil {
		return err
	}
	for i := range rows {
		if o, ok := offers[rows[i].ID]; ok {
			rows[i].Pack = &Pack{TopicID: o.TopicID, Topic: o.Topic, Video: o.Video, VideoMinutes: o.VideoMinutes, Exercise: o.Exercise, Questions: o.Questions}
		}
	}
	return nil
}

// running keeps the groups that are squads of the class today, with who is in them now.
func running(ctx context.Context, db dbgen.DBTX, class int64, groups []InterventionGroup) ([]InterventionGroup, error) {
	if class == 0 || len(groups) == 0 {
		return groups, nil
	}
	out := make([]InterventionGroup, 0, len(groups))
	for _, g := range groups {
		err := db.QueryRow(ctx, `SELECT s.id, COALESCE(array_agg(u.id ORDER BY u.full_name) FILTER (WHERE u.id IS NOT NULL), '{}')::bigint[],
			       COALESCE(array_agg(u.full_name ORDER BY u.full_name) FILTER (WHERE u.id IS NOT NULL), '{}')::text[]
			FROM study_squads s
			LEFT JOIN study_squad_standing_members m ON m.squad_id = s.id
			LEFT JOIN accounts_user u ON u.id = m.user_id
			WHERE s.class_id = $1 AND s.ended_at IS NULL AND lower(s.name) = lower($2)
			GROUP BY s.id`, class, g.Name).Scan(&g.Squad, &g.StudentIDs, &g.StudentNames)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("the class's groups: %w", err)
		}
		out = append(out, g)
	}
	return out, nil
}
