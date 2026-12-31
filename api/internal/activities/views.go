package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Criterion is one criterion of a rubric.
type Criterion struct {
	ID           int64       `json:"id"`
	Position     int16       `json:"position"`
	Name         string      `json:"name"`
	CompetencyID *int64      `json:"competency_id"`
	Competency   string      `json:"competency"`
	Evidence     string      `json:"evidence"`
	Descriptors  Descriptors `json:"descriptors"`
	MaxMarks     *int16      `json:"max_marks"`
	// SecondPart marks a criterion that assesses the activity's second part.
	SecondPart bool `json:"second_part"`
	// Part is the step of the work it marks (understand, plan, solve or reflect), or "" for the whole.
	Part string `json:"part"`
	// Aspect is what the criterion scores in a book report or a group project, or "".
	Aspect string `json:"aspect"`
}

// Rubric is an activity's rubric. Origin says whose it is; only an official one is a national rubric.
type Rubric struct {
	ID         int64       `json:"id"`
	Title      string      `json:"title"`
	Objective  string      `json:"objective"`
	Origin     string      `json:"origin"`
	Moderation string      `json:"moderation_status"`
	Criteria   []Criterion `json:"criteria"`
	// ScoreGrid is NCDC's grid an Activity of Integration's output is also scored on, or null.
	ScoreGrid *ScoreGrid `json:"score_grid"`
	// Bases are the bases of assessment an S5–S6 Activity of Integration is scored on, or empty.
	Bases []Basis `json:"bases"`
}

// Construct is the assessment construct an activity assesses.
type Construct struct {
	ID     int64  `json:"id"`
	Number int32  `json:"number"`
	Name   string `json:"name"`
}

// Named is a topic.
type Named struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Outcome is one of an activity's learning outcomes.
type Outcome struct {
	ID          int64  `json:"id"`
	Description string `json:"description"`
	Topic       int64  `json:"topic"`
}

// Element is a generic skill or cross-cutting issue the activity develops.
type Element struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	Code string `json:"code"`
	Name string `json:"name"`
}

// Activity is an activity as staff read it; learners get it without the teacher instructions.
type Activity struct {
	ID               int64      `json:"id"`
	Kind             string     `json:"kind"`
	Title            string     `json:"title"`
	Framing          string     `json:"framing"`
	ClassLevelID     int64      `json:"class_level_id"`
	ClassName        string     `json:"class_name"`
	SubjectID        int64      `json:"subject_id"`
	SubjectName      string     `json:"subject_name"`
	TermID           *int64     `json:"term_id"`
	TermName         string     `json:"term_name"`
	Scenario         string     `json:"scenario"`
	SupportingInfo   string     `json:"supporting_info"`
	Tasks            []string   `json:"tasks"`
	ExpectedOutput   string     `json:"expected_output"`
	Materials        string     `json:"materials"`
	Minutes          *int32     `json:"minutes"`
	EvidenceKinds    []string   `json:"evidence_kinds"`
	TeacherNotes     string     `json:"teacher_notes"`
	Origin           string     `json:"origin"`
	SchoolID         *int64     `json:"school_id"`
	SchoolName       string     `json:"school_name"`
	AuthorName       string     `json:"author_name"`
	AllowRevision    bool       `json:"allow_revision"`
	DueAt            *time.Time `json:"due_at"`
	Status           string     `json:"status"`
	PublishedAt      *time.Time `json:"published_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
	OutcomesVerified bool       `json:"outcomes_verified"`
	Topics           []Named    `json:"topics"`
	Outcomes         []Outcome  `json:"outcomes"`
	Elements         []Element  `json:"elements"`
	Rubric           Rubric     `json:"rubric"`
	// Construct is the assessment construct an S5–S6 Activity of Integration assesses, or null.
	Construct *Construct `json:"construct"`
	// SecondPart is a changed condition the learner meets after handing in their first answer; null for an activity
	// without one, and in a learner's page until their first answer is handed in.
	SecondPart *SecondPart `json:"second_part"`
	// HasSecondPart says the activity has a second part, and TotalMarks what both parts together are marked out of
	// (null where no criterion carries marks). A learner reads both from the start, whatever SecondPart shows them.
	HasSecondPart bool   `json:"has_second_part"`
	TotalMarks    *int32 `json:"total_marks"`
	// Situation is the situation's figures as a table (null for none), and HeroPicture one of Maple's pictures for
	// the head of the learner's activity page ("" for none).
	Situation   *Situation `json:"situation"`
	HeroPicture string     `json:"hero_picture"`
	// Format is what an Activity of Integration is set as, such as case_study; "" for one by name.
	Format string `json:"format"`
	// Reading is what a book report is on; null for any other activity.
	Reading *Reading `json:"reading"`
	// Video is what a video-based activity is on; null for any other activity.
	Video *Video `json:"video"`
	// LearningGoals are what the learner will learn, in the teacher's own words; empty where the teacher wrote none.
	LearningGoals []string `json:"learning_goals"`
	// Discussion is when the activity's study squads may discuss it: after_hand_in, open or closed.
	Discussion string `json:"discussion"`
	// FollowUpOnly marks a follow-up task: in no learner's list, met only when a teacher schedules it for them.
	FollowUpOnly bool `json:"follow_up_only"`
	// GuidanceDraft is the guidance as the teacher's form last held it; null for none, and always in a learner's page.
	GuidanceDraft *GuidanceInput `json:"guidance_draft"`
	// Settings, TeacherGuide and Form are what else the teacher's form says of it (form.go), null in a learner's page.
	// TaskDetails is what each task asks for and carries, for as many tasks as have any.
	Settings     *Settings       `json:"settings"`
	TeacherGuide *TeacherGuide   `json:"teacher_guide"`
	Form         json.RawMessage `json:"form"`
	TaskDetails  []TaskDetail    `json:"task_details"`
	// FollowUpRule is what the teacher says should follow it, null for nothing and in a learner's page.
	FollowUpRule *FollowUpRule `json:"follow_up_rule"`
	// Project is a project's brief and milestones; null for any other kind.
	Project *ProjectBrief `json:"project"`
	// Practical is a practical's brief; null for any other kind.
	Practical *PracticalBrief `json:"practical"`
}

// Summary is an activity in a subject's list, with the learner's status ("" before they start). An archived activity
// is listed only to a learner who started it, to read.
type Summary struct {
	ID            int64      `json:"id"`
	Title         string     `json:"title"`
	Framing       string     `json:"framing"`
	Origin        string     `json:"origin"`
	Status        string     `json:"status"`
	Steps         int32      `json:"steps"`
	DueAt         *time.Time `json:"due_at"`
	AttemptStatus string     `json:"attempt_status"`
	// OutcomesVerified says its outcomes come from a syllabus Maple holds, so a Maple activity is not illustrative.
	OutcomesVerified bool `json:"outcomes_verified"`
}

// Assessment is the latest assessment of an attempt.
type Assessment struct {
	Outcome      string            `json:"outcome"`
	Feedback     string            `json:"feedback"`
	AssessedAt   time.Time         `json:"assessed_at"`
	AssessorName string            `json:"assessor_name"`
	Criteria     []CriterionResult `json:"criteria"`
	// Corrected is true for an assessment that replaced an earlier one of the same work.
	Corrected bool `json:"corrected"`
	// Scores is the output's score on the activity's grid, or null; its total is out of GridTotal.
	Scores *GridScores `json:"scores"`
	// BasisScores are the scores on the activity's bases of assessment, in order, and Bases their total and level; empty
	// and null where it has none. A school Activity of Integration score, never a UNEB result.
	BasisScores []int16      `json:"basis_scores"`
	Bases       *BasesResult `json:"bases"`
}

// Attempt is a learner's work on an activity and, once assessed, the latest assessment.
type Attempt struct {
	ID             int64                    `json:"id"`
	Status         string                   `json:"status"`
	Understanding  string                   `json:"understanding"`
	Plan           string                   `json:"plan"`
	Response       string                   `json:"response"`
	Evidence       map[string]EvidenceEntry `json:"evidence"`
	SelfAssessment map[string]string        `json:"self_assessment"`
	Reflection     string                   `json:"reflection"`
	Submissions    int32                    `json:"submissions"`
	// SecondResponse is the learner's answer to the activity's second part, and SecondHandedInAt when they handed
	// it in, which locks it. Empty and null for an activity without one and until the learner answers it.
	SecondResponse   string     `json:"second_response"`
	SecondHandedInAt *time.Time `json:"second_handed_in_at"`
	// Work is the first answer step by step, for work written on the activity page (null for work written as plain
	// text): Understanding, Plan and Response hold the same work in words. SecondAnswers is the answer to each
	// question of a second part that asks questions, and SecondResponse the same in words.
	Work          *Work        `json:"work"`
	SecondAnswers []PartAnswer `json:"second_answers"`
	// Revision counts the learner's changes to this work. A device sends the one it last read when it saves.
	Revision    int32       `json:"revision"`
	StartedAt   time.Time   `json:"started_at"`
	SavedAt     time.Time   `json:"saved_at"`
	SubmittedAt *time.Time  `json:"submitted_at"`
	Assessment  *Assessment `json:"assessment"`
	// Verification is how a teacher saw a practical done; null until one is recorded, and for any other kind.
	Verification *Verification `json:"verification"`
	// HandedIn is the work as it was each time it was handed in, the first time first. Improving returned work
	// changes the attempt, never these.
	HandedIn []Submission `json:"handed_in"`
	// Files are the files with the work's boxes: for the learner as the work stands, for its teacher as it was
	// handed in.
	Files []WorkFile `json:"files"`
}

// Submission is one hand-in of an attempt, kept as the learner made it.
type Submission struct {
	Number         int32                    `json:"number"`
	Revision       int32                    `json:"revision"`
	Understanding  string                   `json:"understanding"`
	Plan           string                   `json:"plan"`
	Response       string                   `json:"response"`
	Evidence       map[string]EvidenceEntry `json:"evidence"`
	SelfAssessment map[string]string        `json:"self_assessment"`
	SubmittedAt    time.Time                `json:"submitted_at"`
	// Work is the steps as they were handed in; null for work written as plain text.
	Work *Work `json:"work"`
	// Files are the files this hand-in went in with.
	Files []WorkFile `json:"files"`
}

// loadSubmissions reads every hand-in of an attempt, the first one first.
func loadSubmissions(ctx context.Context, q *dbgen.Queries, attempt int64) ([]Submission, error) {
	rows, err := q.AttemptSubmissions(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("attempt submissions: %w", err)
	}
	files, err := handedInFiles(ctx, q, attempt)
	if err != nil {
		return nil, err
	}
	out := make([]Submission, 0, len(rows))
	for _, r := range rows {
		s := Submission{Number: r.Number, Revision: r.Revision, Understanding: r.Understanding, Plan: r.Plan, Response: r.Response, SubmittedAt: r.SubmittedAt.Time,
			Files: append([]WorkFile{}, files[r.Number]...)}
		if err := json.Unmarshal(r.Evidence, &s.Evidence); err != nil {
			return nil, fmt.Errorf("submission evidence: %w", err)
		}
		if err := json.Unmarshal(r.SelfAssessment, &s.SelfAssessment); err != nil {
			return nil, fmt.Errorf("submission self-assessment: %w", err)
		}
		if s.Work, err = workOf(r.Work); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, nil
}

// LearnerView is an activity as a learner opens it, with their attempt (null before they start).
type LearnerView struct {
	Activity Activity `json:"activity"`
	Attempt  *Attempt `json:"attempt"`
	// Guidance is the support for this work: the version the learner started on, or before they start the one
	// they would start on. Null for an activity without guidance, and for work started before it had any.
	Guidance *Guidance `json:"guidance"`
	// Teacher is the teacher of the class the learner reads the activity through, and Squad their study squad in it;
	// each is null where there is none (a subject no class covers, a class with no squad, a learner not in it).
	Teacher *PageTeacher `json:"teacher"`
	Squad   *PageSquad   `json:"squad"`
	// FollowUpPlan is what the teacher scheduled to follow the assessed work; null until they schedule a plan.
	FollowUpPlan *LearnerPlan `json:"follow_up_plan"`
}

// StaffSummary is an activity in a teacher's or platform admin's list.
type StaffSummary struct {
	ID          int64     `json:"id"`
	Kind        string    `json:"kind"`
	Title       string    `json:"title"`
	Status      string    `json:"status"`
	Origin      string    `json:"origin"`
	ClassName   string    `json:"class_name"`
	SubjectName string    `json:"subject_name"`
	SchoolName  string    `json:"school_name"`
	UpdatedAt   time.Time `json:"updated_at"`
	Waiting     int64     `json:"waiting"`
	// FollowUpOnly marks a follow-up task, which learners do not find in their lists.
	FollowUpOnly bool `json:"follow_up_only"`
	// TotalMarks is what the activity is marked out of; null for one assessed by level alone.
	TotalMarks *int32 `json:"total_marks"`
}

// WaitingAttempt is submitted work a teacher may assess: an Activity of Integration or a practical.
type WaitingAttempt struct {
	ID          int64      `json:"id"`
	Activity    int64      `json:"activity"`
	Kind        string     `json:"kind"`
	Title       string     `json:"title"`
	ClassName   string     `json:"class_name"`
	SubjectName string     `json:"subject_name"`
	Learner     int64      `json:"learner"`
	LearnerName string     `json:"learner_name"`
	SubmittedAt *time.Time `json:"submitted_at"`
	Submissions int32      `json:"submissions"`
	// TotalMarks is what the activity is marked out of; null for one assessed by level alone.
	TotalMarks *int32 `json:"total_marks"`
}

// marksOf is a total read from the records, where -1 stands for none.
func marksOf(total int32) *int32 {
	if total < 0 {
		return nil
	}
	return &total
}

// StaffAttempt is a learner's work as a teacher assesses it, beside the activity and its rubric.
type StaffAttempt struct {
	Attempt
	Learner     int64    `json:"learner"`
	LearnerName string   `json:"learner_name"`
	Activity    Activity `json:"activity"`
	// Guidance is the support the learner did this work with; null for work done without any.
	Guidance *Guidance `json:"guidance"`
	// Assessments is the record of every assessment made of the work, the first one first.
	Assessments []AssessmentRecord `json:"assessments"`
	// FollowUps are the follow-ups scheduled for this work, cancelled ones too, the first one first. FollowUpOf is
	// the follow-up this work was done for; null for work that follows nothing.
	FollowUps  []StaffFollowUp `json:"follow_ups"`
	FollowUpOf *StaffFollowUp  `json:"follow_up_of"`
	// Working is the working of the current hand-in line by line, with the teacher's marks on it; empty for work
	// never handed in. No learner is sent it.
	Working []WorkingLine `json:"working"`
	// FollowUpPlan is the teacher's follow-up plan for the work: the one that stands, else the last one cancelled;
	// null where it never had one. (plan is the learner's own plan for the work, in Attempt.)
	FollowUpPlan *FollowUpPlan `json:"follow_up_plan"`
	// History is what happened to the work, the first event first, read from the records.
	History []HistoryEvent `json:"history"`
	// PagesSeen is how much of a book report's pages Maple saw the learner read; null where it can't tell.
	PagesSeen *PagesSeen `json:"pages_seen"`
	// Suggestion is the marking assistant's suggestion for the work as it stands, or null. No learner is sent it.
	Suggestion *markassist.View `json:"suggestion"`
}

func int64Ptr(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func int32Ptr(v pgtype.Int4) *int32 {
	if !v.Valid {
		return nil
	}
	return &v.Int32
}

func int16Ptr(v pgtype.Int2) *int16 {
	if !v.Valid {
		return nil
	}
	return &v.Int16
}

func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

func pgInt8(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}

func pgInt4(v *int32) pgtype.Int4 {
	if v == nil {
		return pgtype.Int4{}
	}
	return pgtype.Int4{Int32: *v, Valid: true}
}

func pgInt2(v *int16) pgtype.Int2 {
	if v == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: *v, Valid: true}
}

func pgTime(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

// loadActivity reads an activity with its curriculum and rubric through q (the pool or a transaction).
func loadActivity(ctx context.Context, q *dbgen.Queries, id int64) (Activity, error) {
	a, err := q.ActivityByID(ctx, id)
	if err != nil {
		return Activity{}, err
	}
	out := Activity{
		ID: a.ID, Kind: a.Kind, Title: a.Title, Framing: a.Framing, ClassLevelID: a.ClassLevelID, ClassName: a.ClassName,
		SubjectID: a.SubjectID, SubjectName: a.SubjectName, TermID: int64Ptr(a.TermID), TermName: a.TermName,
		Scenario: a.Scenario, SupportingInfo: a.SupportingInfo, Tasks: a.Tasks, ExpectedOutput: a.ExpectedOutput,
		Materials: a.Materials, Minutes: int32Ptr(a.Minutes), EvidenceKinds: a.EvidenceKinds, TeacherNotes: a.TeacherNotes,
		Origin: a.Origin, SchoolID: int64Ptr(a.InstitutionID), SchoolName: a.SchoolName, AuthorName: a.AuthorName,
		AllowRevision: a.AllowRevision, DueAt: timePtr(a.DueAt), Status: a.Status, PublishedAt: timePtr(a.PublishedAt),
		UpdatedAt: a.UpdatedAt.Time, OutcomesVerified: a.OutcomesVerified,
		Rubric: Rubric{ID: a.RubricID, Title: a.RubricTitle, Objective: a.RubricObjective, Origin: a.RubricOrigin, Moderation: a.RubricModeration},
	}
	if out.Rubric.Criteria, err = loadCriteria(ctx, q, a.RubricID); err != nil {
		return Activity{}, err
	}
	if out.Rubric.ScoreGrid, err = gridOf(a.RubricScoreGrid); err != nil {
		return Activity{}, err
	}
	if out.Rubric.Bases, err = basesOf(a.RubricBases); err != nil {
		return Activity{}, err
	}
	if out.Rubric.Bases == nil {
		out.Rubric.Bases = []Basis{}
	}
	if a.ConstructID.Valid {
		out.Construct = &Construct{ID: a.ConstructID.Int64, Number: a.ConstructNumber, Name: a.ConstructName}
	}
	out.FollowUpOnly = a.FollowUpOnly
	out.HeroPicture, out.Format = a.HeroPicture, a.Format
	out.Discussion = a.Discussion
	if out.LearningGoals = a.LearningGoals; out.LearningGoals == nil {
		out.LearningGoals = []string{}
	}
	out.TotalMarks = totalMarks(out.Rubric.Criteria)
	if len(a.GuidanceDraft) > 0 {
		out.GuidanceDraft = &GuidanceInput{}
		if err := decode(a.GuidanceDraft, out.GuidanceDraft, "the form's guidance"); err != nil {
			return Activity{}, err
		}
	}
	if err := loadForm(ctx, q, a, &out); err != nil {
		return Activity{}, err
	}
	if out.Reading, err = loadReading(ctx, q, id); err != nil {
		return Activity{}, err
	}
	if out.Video, err = loadVideo(ctx, q, id); err != nil {
		return Activity{}, err
	}
	if len(a.SituationTable) > 0 {
		out.Situation = &Situation{}
		if err := decode(a.SituationTable, out.Situation, "the situation's table"); err != nil {
			return Activity{}, err
		}
	}
	if a.SecondPartPrompt != "" {
		out.HasSecondPart = true
		out.SecondPart = &SecondPart{Prompt: a.SecondPartPrompt, TeacherNotes: a.SecondPartNotes}
		if len(a.SecondPartDetail) > 0 {
			out.SecondPart.Detail = &SecondPartDetail{}
			if err := decode(a.SecondPartDetail, out.SecondPart.Detail, "the second part's questions"); err != nil {
				return Activity{}, err
			}
		}
	}
	topics, err := q.ActivityTopicsOf(ctx, id)
	if err != nil {
		return Activity{}, fmt.Errorf("activity topics: %w", err)
	}
	outcomes, err := q.ActivityCompetenciesOf(ctx, id)
	if err != nil {
		return Activity{}, fmt.Errorf("activity outcomes: %w", err)
	}
	elements, err := q.ActivityElementsOf(ctx, id)
	if err != nil {
		return Activity{}, fmt.Errorf("activity elements: %w", err)
	}
	out.Topics = make([]Named, 0, len(topics))
	for _, t := range topics {
		out.Topics = append(out.Topics, Named{ID: t.ID, Name: t.Name})
	}
	out.Outcomes = make([]Outcome, 0, len(outcomes))
	for _, o := range outcomes {
		out.Outcomes = append(out.Outcomes, Outcome{ID: o.ID, Description: o.Description, Topic: o.TopicID})
	}
	out.Elements = make([]Element, 0, len(elements))
	for _, e := range elements {
		out.Elements = append(out.Elements, Element{ID: e.ID, Kind: e.Kind, Code: e.Code, Name: e.Name})
	}
	switch out.Kind {
	case KindProject:
		out.Project, err = loadBrief(ctx, q, id)
	case KindPractical:
		out.Practical, err = loadPracticalBrief(ctx, q, id)
	}
	if err != nil {
		return Activity{}, err
	}
	return out, nil
}

func loadCriteria(ctx context.Context, q *dbgen.Queries, rubric int64) ([]Criterion, error) {
	rows, err := q.RubricCriteria(ctx, rubric)
	if err != nil {
		return nil, fmt.Errorf("rubric criteria: %w", err)
	}
	out := make([]Criterion, 0, len(rows))
	for _, c := range rows {
		out = append(out, Criterion{ID: c.ID, Position: c.Position, Name: c.Name, CompetencyID: int64Ptr(c.CompetencyID),
			Competency: c.Competency, Evidence: c.Evidence, MaxMarks: int16Ptr(c.MaxMarks), SecondPart: c.SecondPart, Part: c.Part, Aspect: c.Aspect, Descriptors: Descriptors{
				FurtherPractice: c.DescriptorFurtherPractice, Developing: c.DescriptorDeveloping, Demonstrating: c.DescriptorDemonstrating,
			}})
	}
	return out, nil
}

// stored is what the assessment needs of each criterion.
func stored(criteria []Criterion) []RubricCriterion {
	out := make([]RubricCriterion, 0, len(criteria))
	for _, c := range criteria {
		out = append(out, RubricCriterion{ID: c.ID, CompetencyID: c.CompetencyID, MaxMarks: c.MaxMarks})
	}
	return out
}

func criterionIDs(criteria []Criterion) []int64 {
	out := make([]int64, 0, len(criteria))
	for _, c := range criteria {
		out = append(out, c.ID)
	}
	return out
}

// attemptOf turns a stored attempt into its view, with the latest assessment once there is one.
func attemptOf(ctx context.Context, q *dbgen.Queries, a dbgen.ActivityAttempt) (Attempt, error) {
	out := Attempt{ID: a.ID, Status: a.Status, Understanding: a.Understanding, Plan: a.Plan, Response: a.Response, Reflection: a.Reflection,
		Submissions: a.Submissions, Revision: a.Revision, StartedAt: a.StartedAt.Time, SavedAt: a.SavedAt.Time, SubmittedAt: timePtr(a.SubmittedAt),
		SecondResponse: a.SecondResponse, SecondHandedInAt: timePtr(a.SecondSubmittedAt)}
	if err := json.Unmarshal(a.Evidence, &out.Evidence); err != nil {
		return Attempt{}, fmt.Errorf("attempt evidence: %w", err)
	}
	if err := json.Unmarshal(a.SelfAssessment, &out.SelfAssessment); err != nil {
		return Attempt{}, fmt.Errorf("attempt self-assessment: %w", err)
	}
	var err error
	if out.Work, err = workOf(a.Work); err != nil {
		return Attempt{}, err
	}
	if out.SecondAnswers, err = answersOf(a.SecondAnswers); err != nil {
		return Attempt{}, err
	}
	verification, err := loadVerification(ctx, q, a.ID)
	if err != nil {
		return Attempt{}, err
	}
	out.Verification = verification
	if out.HandedIn, err = loadSubmissions(ctx, q, a.ID); err != nil {
		return Attempt{}, err
	}
	if out.Files, err = loadFiles(ctx, q, a.ID); err != nil {
		return Attempt{}, err
	}
	if a.Status != "returned" && a.Status != "assessed" {
		return out, nil
	}
	x, err := q.LatestAssessment(ctx, a.ID)
	if err != nil {
		return Attempt{}, fmt.Errorf("latest assessment: %w", err)
	}
	rows, err := q.AssessmentCriteria(ctx, x.ID)
	if err != nil {
		return Attempt{}, fmt.Errorf("assessment criteria: %w", err)
	}
	results := make([]CriterionResult, 0, len(rows))
	for _, r := range rows {
		results = append(results, CriterionResult{CriterionID: r.CriterionID, Level: r.Level, Marks: int16Ptr(r.Marks), Comment: r.Comment})
	}
	out.Assessment = &Assessment{Outcome: x.Outcome, Feedback: x.Feedback, AssessedAt: x.AssessedAt.Time, AssessorName: x.AssessorName, Criteria: results, Corrected: x.Corrected,
		Scores:      scoresOf(x.ScoreRelevance, x.ScoreAccuracy, x.ScoreCoherence, x.ScoreExcellence),
		BasisScores: x.BasisScores, Bases: basesResult(x.BasisScores)}
	return out, nil
}
