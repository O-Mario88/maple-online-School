package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What the teacher's activity form says of an activity beyond its content (Edwin's specification of 24 December
// 2026): whom it is given to and when it opens, what the teacher marks against, what each task asks for and
// carries, and the form as it was left. An edit that leaves one out keeps what is stored, so nothing that doesn't
// know of an audience can widen it.

// Whom an activity is given to.
const (
	ToLevel    = "level"    // everyone at its class level in the school (or, for Maple's own, everywhere)
	ToClass    = "class"    // everyone in one class
	ToSquads   = "squads"   // chosen study squads of a class
	ToLearners = "learners" // chosen learners of a class
)

const (
	maxGuideText      = 1000
	maxGuideResults   = 12
	maxMisconceptions = 12
	maxRecipients     = 500
	maxForm           = 200_000
)

var (
	purposes       = []string{"regular", "diagnostic", "practice", "follow_up", "reassessment", "retention", "extension", "examination"}
	difficulties   = []string{"", "foundation", "intermediate", "advanced"}
	participations = []string{"individual", "group"}
	// formats are the kinds of written work worked and marked as an Activity of Integration.
	formats  = []string{"", "research", "case_study", "book_report", "video", "past_paper", "group_assignment"}
	uuidText = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
)

// Audience is whom an activity is given to. ClassID is the class for anything but a whole level.
type Audience struct {
	To         string  `json:"to"`
	ClassID    *int64  `json:"class_id"`
	SquadIDs   []int64 `json:"squad_ids"`
	LearnerIDs []int64 `json:"learner_ids"`
}

// Settings is an activity's assignment settings.
type Settings struct {
	Purpose       string     `json:"purpose"`
	Difficulty    string     `json:"difficulty"`
	Participation string     `json:"participation"`
	OpensAt       *time.Time `json:"opens_at"`
	Audience      Audience   `json:"audience"`
}

// GuideResult is one figure the teacher expects from the second part.
type GuideResult struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

// TeacherGuide is what the teacher marks against. Only staff read it.
type TeacherGuide struct {
	// Expected is the response the teacher looks for at each step, by the step's key.
	Expected       map[string]string `json:"expected"`
	Results        []GuideResult     `json:"results"`
	Conclusions    string            `json:"conclusions"`
	Misconceptions []string          `json:"misconceptions"`
	OtherMethods   bool              `json:"other_methods"`
	PartMarks      bool              `json:"part_marks"`
}

// TaskDetailInput is what a task asks for and carries: an outcome of the activity and an item of the library.
type TaskDetailInput struct {
	CompetencyID *int64 `json:"competency_id"`
	ResourceID   string `json:"resource_id"`
}

// TaskDetail is a task's detail as it is read. Resource is null where it carries none, or once the item has left
// the library.
type TaskDetail struct {
	CompetencyID *int64        `json:"competency_id"`
	Resource     *TaskResource `json:"resource"`
}

// TaskResource is a library item a learner may open while doing a task.
type TaskResource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
}

func checkSettings(in ActivityInput) (*Settings, error) {
	if in.Settings == nil {
		return nil, nil
	}
	s := *in.Settings
	a := s.Audience
	if s.Purpose == "" {
		s.Purpose = "regular"
	}
	if s.Participation == "" {
		s.Participation = "individual"
	}
	if a.To == "" {
		a.To = ToLevel
	}
	a.SquadIDs, a.LearnerIDs = append([]int64{}, uniqueIDs(a.SquadIDs)...), append([]int64{}, uniqueIDs(a.LearnerIDs)...)
	if a.To != ToSquads {
		a.SquadIDs = []int64{}
	}
	if a.To != ToLearners {
		a.LearnerIDs = []int64{}
	}
	switch {
	case !slices.Contains(purposes, s.Purpose):
		return nil, bad("Choose what the activity is for.")
	case !slices.Contains(difficulties, s.Difficulty):
		return nil, bad("Choose foundation, intermediate or advanced for the difficulty.")
	case !slices.Contains(participations, s.Participation):
		return nil, bad("Choose whether learners work individually or in a group.")
	case s.OpensAt != nil && in.DueAt != nil && !s.OpensAt.Before(*in.DueAt):
		return nil, bad("Open the activity before the day it is due.")
	case !slices.Contains([]string{ToLevel, ToClass, ToSquads, ToLearners}, a.To):
		return nil, bad("Give the activity to a class, to study squads or to chosen learners.")
	case (a.To != ToLevel || s.OpensAt != nil) && !slices.Contains(workKinds, in.Kind):
		return nil, bad("Only an Activity of Integration or a practical is given to a class, squads or learners, or opens on a day.")
	case a.To != ToLevel && a.ClassID == nil:
		return nil, bad("Choose the class the activity is for.")
	case len(a.SquadIDs)+len(a.LearnerIDs) > maxRecipients:
		return nil, bad("Choose %d squads or learners at most.", maxRecipients)
	case in.Publish && a.To == ToSquads && len(a.SquadIDs) == 0:
		return nil, bad("Choose at least one study squad before publishing.")
	case in.Publish && a.To == ToLearners && len(a.LearnerIDs) == 0:
		return nil, bad("Choose at least one learner before publishing.")
	}
	if a.To == ToLevel {
		a.ClassID = nil
	}
	s.Audience = a
	return &s, nil
}

func checkTeacherGuide(g *TeacherGuide) (*TeacherGuide, error) {
	if g == nil {
		return nil, nil
	}
	out := TeacherGuide{Expected: map[string]string{}, Results: []GuideResult{}, Conclusions: strings.TrimSpace(g.Conclusions),
		Misconceptions: uniqueStrings(nonBlank(g.Misconceptions)), OtherMethods: g.OtherMethods, PartMarks: g.PartMarks}
	for key, text := range g.Expected {
		if !slices.Contains(stepKeys, key) {
			return nil, bad("An expected response belongs to Understand, Plan, Solve or Reflect.")
		}
		if text = strings.TrimSpace(text); text != "" {
			out.Expected[key] = text
		}
		if len(text) > maxGuideText {
			return nil, bad("Keep each expected response under %d characters.", maxGuideText)
		}
	}
	for _, r := range g.Results {
		r = GuideResult{Label: strings.TrimSpace(r.Label), Value: strings.TrimSpace(r.Value)}
		if r.Label == "" && r.Value == "" {
			continue
		}
		if r.Label == "" || over(maxLabel, r.Label, r.Value) {
			return nil, bad("Name each expected result, under %d characters.", maxLabel)
		}
		out.Results = append(out.Results, r)
	}
	switch {
	case len(out.Results) > maxGuideResults:
		return nil, bad("Give %d expected results at most.", maxGuideResults)
	case len(out.Conclusions) > maxSecondPart:
		return nil, bad("Keep the acceptable conclusions under %d characters.", maxSecondPart)
	case len(out.Misconceptions) > maxMisconceptions || over(maxPrompt, out.Misconceptions...):
		return nil, bad("Give %d common mistakes at most, each under %d characters.", maxMisconceptions, maxPrompt)
	}
	return &out, nil
}

func checkTaskDetails(in ActivityInput) ([]TaskDetailInput, error) {
	if len(in.TaskDetails) > len(in.Tasks) {
		return nil, bad("Each task has one outcome and one resource at most.")
	}
	for i, d := range in.TaskDetails {
		if d.CompetencyID != nil && !slices.Contains(in.CompetencyIDs, *d.CompetencyID) {
			return nil, bad("Task %d can ask only for one of the activity's learning outcomes.", i+1)
		}
		if d.ResourceID != "" && !uuidText.MatchString(d.ResourceID) {
			return nil, errTaskResource
		}
	}
	return in.TaskDetails, nil
}

var errTaskResource = bad("Choose a task's resource from what your school's learners can open in the library.")

// checkForm checks everything the form says beyond the activity's content, once that content is clean.
func checkForm(in ActivityInput) (ActivityInput, error) {
	var err error
	if in.Settings, err = checkSettings(in); err != nil {
		return in, err
	}
	if in.TeacherGuide, err = checkTeacherGuide(in.TeacherGuide); err != nil {
		return in, err
	}
	if in.TaskDetails, err = checkTaskDetails(in); err != nil {
		return in, err
	}
	if in.Form, err = checkFormText(in.Form); err != nil {
		return in, err
	}
	if in.Format != nil && (!slices.Contains(formats, *in.Format) || (*in.Format != "" && in.Kind != KindIntegration)) {
		return in, bad("Choose the type of activity from the list.")
	}
	if in.FollowUpRule, err = checkFollowUpRule(in.FollowUpRule, in.Kind, in.followUpOnly(), in.Publish); err != nil {
		return in, err
	}
	return in, nil
}

// checkFormText is the form as it was left: an object, or nothing.
func checkFormText(form json.RawMessage) (json.RawMessage, error) {
	text := strings.TrimSpace(string(form))
	switch {
	case text == "" || text == "null":
		return nil, nil
	case len(text) > maxForm:
		return nil, bad("This activity is too long to save. Shorten its longest texts.")
	case !strings.HasPrefix(text, "{"):
		return nil, bad("The form could not be read.")
	}
	return json.RawMessage(text), nil
}

// saveForm writes what the form says of a stored activity. What it leaves out stays as it is, except the form
// itself, which would no longer say what the activity does.
func saveForm(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput, who owner, by pgtype.Int8) error {
	if in.Settings != nil {
		if err := saveSettings(ctx, q, id, in, who); err != nil {
			return err
		}
	}
	if in.TeacherGuide != nil {
		raw, err := json.Marshal(in.TeacherGuide)
		if err != nil {
			return fmt.Errorf("encode the marking guide: %w", err)
		}
		if err := q.SaveTeacherGuide(ctx, dbgen.SaveTeacherGuideParams{ID: id, Guide: raw}); err != nil {
			return fmt.Errorf("save the marking guide: %w", err)
		}
	}
	if in.TaskDetails != nil {
		if err := saveTaskDetails(ctx, q, id, in, who); err != nil {
			return err
		}
	}
	if err := q.SaveActivityForm(ctx, dbgen.SaveActivityFormParams{ID: id, Form: in.Form, Format: optionalText(in.Format)}); err != nil {
		return fmt.Errorf("save the form: %w", err)
	}
	if in.FollowUpRule != nil {
		return saveFollowUpRule(ctx, q, id, in.FollowUpRule, in.Publish, by)
	}
	return nil
}

func saveSettings(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput, who owner) error {
	s, a := in.Settings, in.Settings.Audience
	if a.To != ToLevel {
		if who.origin != "school" {
			return bad("Maple's own activities go to everyone at their level.")
		}
		fit, err := q.AudienceFits(ctx, dbgen.AudienceFitsParams{ClassID: *a.ClassID, School: who.school, ClassLevelID: in.ClassLevelID,
			SubjectID: in.SubjectID, SquadIds: a.SquadIDs, LearnerIds: a.LearnerIDs})
		if err != nil {
			return fmt.Errorf("audience fits: %w", err)
		}
		switch {
		case !fit.Class:
			return bad("Choose a class of your school at the activity's level and subject.")
		case int(fit.Squads) != len(a.SquadIDs):
			return bad("Choose study squads of that class.")
		case int(fit.Learners) != len(a.LearnerIDs):
			return bad("Choose learners who are in that class.")
		}
	}
	if err := q.SaveActivitySettings(ctx, dbgen.SaveActivitySettingsParams{ID: id, Purpose: s.Purpose, Difficulty: s.Difficulty,
		Participation: s.Participation, OpensAt: pgTime(s.OpensAt), Audience: a.To, ClassID: pgInt8(a.ClassID)}); err != nil {
		return fmt.Errorf("save the settings: %w", err)
	}
	if err := q.SetActivitySquads(ctx, dbgen.SetActivitySquadsParams{ActivityID: id, Ids: a.SquadIDs}); err != nil {
		return fmt.Errorf("save the squads: %w", err)
	}
	if err := q.SetActivityLearners(ctx, dbgen.SetActivityLearnersParams{ActivityID: id, Ids: a.LearnerIDs}); err != nil {
		return fmt.Errorf("save the learners: %w", err)
	}
	return nil
}

func saveTaskDetails(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput, who owner) error {
	wanted := []string{}
	for _, d := range in.TaskDetails {
		if d.ResourceID != "" && !slices.Contains(wanted, d.ResourceID) {
			wanted = append(wanted, d.ResourceID)
		}
	}
	if len(wanted) > 0 {
		found, err := q.TaskResources(ctx, dbgen.TaskResourcesParams{Ids: wanted, School: pgtype.Int8{Int64: who.school, Valid: who.origin == "school"}})
		if err != nil {
			return fmt.Errorf("task resources: %w", err)
		}
		if len(found) != len(wanted) {
			return errTaskResource
		}
	}
	raw, err := json.Marshal(in.TaskDetails)
	if err != nil {
		return fmt.Errorf("encode the task details: %w", err)
	}
	if err := q.SaveTaskDetails(ctx, dbgen.SaveTaskDetailsParams{ID: id, Details: raw}); err != nil {
		return fmt.Errorf("save the task details: %w", err)
	}
	return nil
}

// optionalText is a value an edit may leave out.
func optionalText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

// withoutTeachersForm is the activity without what only its teachers read: their notes, and what their form says of
// the marking and of whom it was given to.
func withoutTeachersForm(a Activity) Activity {
	a.TeacherNotes, a.GuidanceDraft, a.TeacherGuide, a.Settings, a.Form, a.FollowUpRule = "", nil, nil, nil, nil, nil
	return a
}

// loadForm puts what the form says on an activity being read.
func loadForm(ctx context.Context, q *dbgen.Queries, a dbgen.ActivityByIDRow, out *Activity) error {
	out.Settings = &Settings{Purpose: a.Purpose, Difficulty: a.Difficulty, Participation: a.Participation, OpensAt: timePtr(a.OpensAt),
		Audience: Audience{To: a.Audience, ClassID: int64Ptr(a.AudienceClassID), SquadIDs: a.AudienceSquads, LearnerIDs: a.AudienceLearners}}
	if len(a.TeacherGuide) > 0 {
		out.TeacherGuide = &TeacherGuide{}
		if err := decode(a.TeacherGuide, out.TeacherGuide, "the marking guide"); err != nil {
			return err
		}
	}
	if len(a.Form) > 0 {
		out.Form = a.Form
	}
	rule, _, err := loadFollowUpRule(ctx, q, a.ID)
	if err != nil {
		return err
	}
	out.FollowUpRule = rule
	return loadTaskDetails(ctx, q, a, out)
}

func loadTaskDetails(ctx context.Context, q *dbgen.Queries, a dbgen.ActivityByIDRow, out *Activity) error {
	out.TaskDetails = []TaskDetail{}
	if len(a.TaskDetails) == 0 {
		return nil
	}
	var stored []TaskDetailInput
	if err := decode(a.TaskDetails, &stored, "the task details"); err != nil {
		return err
	}
	ids := []string{}
	for _, d := range stored {
		if d.ResourceID != "" {
			ids = append(ids, d.ResourceID)
		}
	}
	items := map[string]*TaskResource{}
	if len(ids) > 0 {
		found, err := q.TaskResources(ctx, dbgen.TaskResourcesParams{Ids: ids, School: a.InstitutionID})
		if err != nil {
			return fmt.Errorf("task resources: %w", err)
		}
		for _, r := range found {
			items[r.ID] = &TaskResource{ID: r.ID, Title: r.Title, Kind: r.ContentType}
		}
	}
	for _, d := range stored[:min(len(stored), len(a.Tasks))] {
		out.TaskDetails = append(out.TaskDetails, TaskDetail{CompetencyID: d.CompetencyID, Resource: items[d.ResourceID]})
	}
	return nil
}
