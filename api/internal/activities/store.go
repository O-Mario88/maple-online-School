package activities

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

const platformAdminRole = "admin"

var (
	// errNotFound is an activity or attempt that does not exist or is not the person's to see.
	errNotFound = errors.New("not found")
	// errForbidden is a person who may not write activities at all.
	errForbidden = errors.New("forbidden")
	// errStale is a save that names a revision of the learner's work older than the one stored.
	errStale = errors.New("stale revision")
	// errTeammateWrote is a save over a teammate's words the learner has not seen.
	errTeammateWrote = errors.New("a teammate wrote here since")
	// errBadRevision is an If-Match that is not a revision number.
	errBadRevision = errors.New("unreadable revision")
)

// assessorRoles are the school roles that write and assess activities: leaders and teachers, not the registrar.
var assessorRoles = append(append([]string{}, roles.Leaders...), roles.Teachers...)

type store struct {
	// assistant suggests marks to teachers; nil where none is set up.
	assistant *markassist.Assistant
	pool      *pgxpool.Pool
	// photos links people to their pictures; nil where the service signs none.
	photos PhotoLinks
	// squadChat is whether learners may write in a squad's discussion; it starts closed (see WithSquadChat).
	squadChat bool
}

// teachingSchools is the schools where the person writes and assesses activities. It reads on the connection it is given:
// a transaction that asked the pool for a second one would wait for others doing the same (internal/platform/txcheck).
func teachingSchools(ctx context.Context, q *dbgen.Queries, user int64) ([]int64, error) {
	ids, err := q.TeachingSchoolIDs(ctx, dbgen.TeachingSchoolIDsParams{UserID: user, Roles: assessorRoles})
	if err != nil {
		return nil, fmt.Errorf("teaching schools: %w", err)
	}
	return ids, nil
}

// ledSchools is the schools the person leads, where they read and assess any class's activity work.
func ledSchools(ctx context.Context, q *dbgen.Queries, user int64) ([]int64, error) {
	ids, err := q.TeachingSchoolIDs(ctx, dbgen.TeachingSchoolIDsParams{UserID: user, Roles: roles.Leaders})
	if err != nil {
		return nil, fmt.Errorf("led schools: %w", err)
	}
	return ids, nil
}

// owner is who an activity belongs to: a school, or Maple (school 0).
type owner struct {
	origin string
	school int64
}

// ownerFor decides whose a new activity is: the school asked for, Maple for a platform admin, else the teacher's
// one school.
func (s *store) ownerFor(ctx context.Context, user identity.User, asked *int64) (owner, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return owner{}, err
	}
	switch {
	case asked != nil && slices.Contains(schools, *asked):
		return owner{"school", *asked}, nil
	case asked != nil:
		return owner{}, bad("You don't teach at that school.")
	case user.Role == platformAdminRole:
		return owner{origin: "maple"}, nil
	case len(schools) == 1:
		return owner{"school", schools[0]}, nil
	case len(schools) == 0:
		return owner{}, errForbidden
	}
	return owner{}, bad("Choose the school the activity is for.")
}

// mayManageActivity says whether the person opens and changes an activity: Maple's are its admins'; a school's are the
// teacher's who made it, a teacher's of its class and the school's leaders'. A school's project is its creator's alone
// (Edwin, 30 Dec 2026).
func mayManageActivity(ctx context.Context, q *dbgen.Queries, user identity.User, id int64, origin string) (bool, error) {
	if origin == "maple" {
		return user.Role == platformAdminRole, nil
	}
	schools, leads, err := teachesAndLeads(ctx, q, user.ID)
	if err != nil {
		return false, err
	}
	ok, err := q.MayManageSchoolActivity(ctx, dbgen.MayManageSchoolActivityParams{ID: id, Schools: schools, Leads: leads, Person: user.ID})
	if err != nil {
		return false, fmt.Errorf("whose activity: %w", err)
	}
	return ok, nil
}

// mayManageExercise is mayManageActivity for an exercise.
func mayManageExercise(ctx context.Context, q *dbgen.Queries, user identity.User, id int64, origin string) (bool, error) {
	if origin == "maple" {
		return user.Role == platformAdminRole, nil
	}
	schools, leads, err := teachesAndLeads(ctx, q, user.ID)
	if err != nil {
		return false, err
	}
	ok, err := q.MayManageSchoolExercise(ctx, dbgen.MayManageSchoolExerciseParams{ID: id, Schools: schools, Leads: leads, Person: user.ID})
	if err != nil {
		return false, fmt.Errorf("whose exercise: %w", err)
	}
	return ok, nil
}

// teachesAndLeads is the schools where the person writes activities, and those of them they lead.
func teachesAndLeads(ctx context.Context, q *dbgen.Queries, user int64) (schools, leads []int64, err error) {
	if schools, err = teachingSchools(ctx, q, user); err != nil {
		return nil, nil, err
	}
	leads, err = ledSchools(ctx, q, user)
	return schools, leads, err
}

// checkCurriculum checks the activity's class, subject, topics, outcomes, skills and term against the curriculum
// and returns the class's curriculum version.
func checkCurriculum(ctx context.Context, q *dbgen.Queries, in ActivityInput, who owner) (int64, error) {
	fit, err := q.ActivityClassFit(ctx, dbgen.ActivityClassFitParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, bad("Choose a class from the curriculum.")
	}
	if err != nil {
		return 0, fmt.Errorf("class fit: %w", err)
	}
	switch {
	case fit.VersionID == 0:
		return 0, bad("That class has no curriculum version to map an activity to yet.")
	case !fit.Offers:
		return 0, bad("That class doesn't offer the subject.")
	}
	n, err := q.CountActivityTopicsFit(ctx, dbgen.CountActivityTopicsFitParams{Ids: in.TopicIDs, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if err != nil || n != int64(len(in.TopicIDs)) {
		return 0, orBad(err, "Choose topics of the class's subject.")
	}
	n, err = q.CountActivityCompetenciesFit(ctx, dbgen.CountActivityCompetenciesFitParams{Ids: in.CompetencyIDs, TopicIds: in.TopicIDs})
	if err != nil || n != int64(len(in.CompetencyIDs)) {
		return 0, orBad(err, "Choose learning outcomes of the activity's topics.")
	}
	n, err = q.CountActivityElementsFit(ctx, dbgen.CountActivityElementsFitParams{Ids: in.ElementIDs, VersionID: fit.VersionID})
	if err != nil || n != int64(len(in.ElementIDs)) {
		return 0, orBad(err, "Choose generic skills and cross-cutting issues of the class's curriculum. Values are never assessed.")
	}
	if err := checkScale(ctx, q, in, fit.VersionID); err != nil {
		return 0, err
	}
	if in.TermID == nil {
		return fit.VersionID, nil
	}
	if who.origin != "school" {
		return 0, bad("A Maple activity has no school term.")
	}
	ok, err := q.ActivityTermFits(ctx, dbgen.ActivityTermFitsParams{TermID: *in.TermID, InstitutionID: who.school})
	if err != nil || !ok {
		return 0, orBad(err, "Choose one of your school's terms.")
	}
	return fit.VersionID, nil
}

// checkScale checks an activity's scoring against its class's curriculum: an S5–S6 subject assessed by constructs scores
// an Activity of Integration on bases of assessment, not the Lower Secondary grid, and names one of its topics'
// constructs once it is published (N5c, NR12); bases and constructs belong to those subjects only.
func checkScale(ctx context.Context, q *dbgen.Queries, in ActivityInput, version int64) error {
	fit, err := q.ActivityConstructFit(ctx, dbgen.ActivityConstructFitParams{VersionID: version, SubjectID: in.SubjectID,
		TopicIds: in.TopicIDs, ConstructID: pgInt8(in.ConstructID)})
	if err != nil {
		return fmt.Errorf("construct fit: %w", err)
	}
	bases := len(in.Rubric.Bases) > 0
	switch {
	case !fit.ByConstructs && bases:
		return bad("Bases of assessment are for an Advanced Secondary Activity of Integration.")
	case !fit.ByConstructs && in.ConstructID != nil:
		return bad("Only an Advanced Secondary subject assesses constructs.")
	case fit.ByConstructs && in.Rubric.ScoreGrid != nil:
		return bad("An Advanced Secondary activity is scored on bases of assessment, not the Lower Secondary grid.")
	case in.ConstructID != nil && !fit.ConstructFits:
		return bad("Choose a construct of the activity's topics.")
	case fit.ByConstructs && in.Kind == KindIntegration && in.Publish && !bases:
		return bad("Give the activity its bases of assessment before publishing it.")
	case in.Publish && bases && fit.TopicConstructs > 0 && in.ConstructID == nil:
		return bad("Choose the construct this activity assesses.")
	}
	return nil
}

func orBad(err error, msg string) error {
	if err != nil {
		return fmt.Errorf("curriculum check: %w", err)
	}
	return bad("%s", msg)
}

func statusOf(in ActivityInput) string {
	if in.Publish {
		return "published"
	}
	return "draft"
}

// create writes a new activity and its rubric in one transaction.
func (s *store) create(ctx context.Context, user identity.User, in ActivityInput) (Activity, error) {
	who, err := s.ownerFor(ctx, user, in.SchoolID)
	if err != nil {
		return Activity{}, err
	}
	var out Activity
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		id, err := insertActivity(ctx, q, in, who, pgtype.Int8{Int64: user.ID, Valid: true})
		if err != nil {
			return err
		}
		if err := worknotes.ActivitySet(ctx, q, id); err != nil {
			return err
		}
		out, err = loadActivity(ctx, q, id)
		return err
	})
	return out, err
}

// insertActivity writes a checked activity, its rubric and its curriculum mapping for its owner.
func insertActivity(ctx context.Context, q *dbgen.Queries, in ActivityInput, who owner, author pgtype.Int8) (int64, error) {
	version, err := checkCurriculum(ctx, q, in, who)
	if err != nil {
		return 0, err
	}
	school := pgtype.Int8{Int64: who.school, Valid: who.origin == "school"}
	rubricOrigin := map[string]string{"maple": "maple_formative", "school": "school_formative"}[who.origin]
	grid, err := gridJSON(in.Rubric.ScoreGrid)
	if err != nil {
		return 0, fmt.Errorf("score grid: %w", err)
	}
	bases, err := basesJSON(in.Rubric.Bases)
	if err != nil {
		return 0, err
	}
	rubric, err := q.CreateRubric(ctx, dbgen.CreateRubricParams{Title: in.Rubric.Title, Objective: in.Rubric.Objective,
		Origin: rubricOrigin, InstitutionID: school, CreatedBy: author, ScoreGrid: grid, Bases: bases})
	if err != nil {
		return 0, fmt.Errorf("create rubric: %w", err)
	}
	if err := addCriteria(ctx, q, rubric, in.Rubric.Criteria); err != nil {
		return 0, err
	}
	if err := groupsNeedASchool(in, who); err != nil {
		return 0, err
	}
	prompt, notes := secondPartText(in)
	situation, detail, err := pageJSON(in)
	if err != nil {
		return 0, err
	}
	guidance, err := guidanceJSON(in.Guidance)
	if err != nil {
		return 0, err
	}
	id, err := q.CreateActivity(ctx, dbgen.CreateActivityParams{Kind: in.Kind, Title: in.Title, Framing: in.Framing, VersionID: version,
		ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, TermID: pgInt8(in.TermID), Scenario: in.Scenario,
		SupportingInfo: in.SupportingInfo, Tasks: in.Tasks, ExpectedOutput: in.ExpectedOutput, Materials: in.Materials,
		Minutes: pgInt4(in.Minutes), EvidenceKinds: in.EvidenceKinds, TeacherNotes: in.TeacherNotes, RubricID: rubric,
		Origin: who.origin, InstitutionID: school, AllowRevision: in.Revision(), DueAt: pgTime(in.DueAt),
		Status: statusOf(in), CreatedBy: author, ConstructID: pgInt8(in.ConstructID), SecondPartPrompt: prompt, SecondPartNotes: notes,
		FollowUpOnly: in.followUpOnly(), SituationTable: situation, HeroPicture: in.HeroPicture, SecondPartDetail: detail,
		LearningGoals: in.LearningGoals, Discussion: in.Discussion, GuidanceDraft: guidance})
	if err != nil {
		return 0, fmt.Errorf("create activity: %w", err)
	}
	if err := publishWith(ctx, q, id, in, author); err != nil {
		return 0, err
	}
	if err := linkCurriculum(ctx, q, id, in); err != nil {
		return 0, err
	}
	if err := saveForm(ctx, q, id, in, who, author); err != nil {
		return 0, err
	}
	if err := saveReading(ctx, q, id, in, who); err != nil {
		return 0, err
	}
	return id, writeBrief(ctx, q, id, in)
}

// replace rewrites an activity while no learner has started it.
func (s *store) replace(ctx context.Context, user identity.User, id int64, in ActivityInput) (Activity, error) {
	var out Activity
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		cur, err := lockManaged(ctx, q, user, id)
		if err != nil {
			return err
		}
		if cur.Started {
			return bad("Learners have started this activity, so it can't be rewritten. Archive it and write a new one.")
		}
		before, err := loadActivity(ctx, q, id)
		if err != nil {
			return err
		}
		if err := keepsSquads(ctx, q, before, in); err != nil {
			return err
		}
		if err := rewriteActivity(ctx, q, id, cur, in, int8Of(user.ID)); err != nil {
			return err
		}
		if err := publishWith(ctx, q, id, in, pgtype.Int8{Int64: user.ID, Valid: true}); err != nil {
			return err
		}
		if err := formSquadTeams(ctx, q, id); err != nil {
			return err
		}
		if err := worknotes.ActivitySet(ctx, q, id); err != nil {
			return err
		}
		out, err = loadActivity(ctx, q, id)
		return err
	})
	return out, err
}

// rewriteActivity replaces a locked activity's content, rubric criteria and curriculum mapping; it keeps its kind and
// owner.
func rewriteActivity(ctx context.Context, q *dbgen.Queries, id int64, cur dbgen.LockActivityRow, in ActivityInput, by pgtype.Int8) error {
	if cur.Kind != in.Kind {
		return bad("An activity keeps its kind. Write a new one instead.")
	}
	if in.FollowUpOnly != nil && *in.FollowUpOnly != cur.FollowUpOnly {
		return bad("A follow-up task stays one, and a class activity stays one. Write a new activity instead.")
	}
	if cur.FollowUpOnly && in.Guidance != nil && prompted(in.Guidance.Mode) {
		return errPromptedFollowUp
	}
	who := owner{origin: cur.Origin, school: cur.InstitutionID.Int64}
	if err := groupsNeedASchool(in, who); err != nil {
		return err
	}
	version, err := checkCurriculum(ctx, q, in, who)
	if err != nil {
		return err
	}
	grid, err := gridJSON(in.Rubric.ScoreGrid)
	if err != nil {
		return fmt.Errorf("score grid: %w", err)
	}
	bases, err := basesJSON(in.Rubric.Bases)
	if err != nil {
		return err
	}
	if err := q.UpdateRubric(ctx, dbgen.UpdateRubricParams{ID: cur.RubricID, Title: in.Rubric.Title, Objective: in.Rubric.Objective,
		ScoreGrid: grid, Bases: bases}); err != nil {
		return fmt.Errorf("update rubric: %w", err)
	}
	if err := q.DeleteRubricCriteria(ctx, cur.RubricID); err != nil {
		return fmt.Errorf("clear criteria: %w", err)
	}
	if err := addCriteria(ctx, q, cur.RubricID, in.Rubric.Criteria); err != nil {
		return err
	}
	prompt, notes := secondPartText(in)
	situation, detail, err := pageJSON(in)
	if err != nil {
		return err
	}
	guidance, err := guidanceJSON(in.Guidance)
	if err != nil {
		return err
	}
	if err := q.UpdateActivity(ctx, dbgen.UpdateActivityParams{ID: id, Title: in.Title, Framing: in.Framing, VersionID: version,
		ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, TermID: pgInt8(in.TermID), Scenario: in.Scenario,
		SupportingInfo: in.SupportingInfo, Tasks: in.Tasks, ExpectedOutput: in.ExpectedOutput, Materials: in.Materials,
		Minutes: pgInt4(in.Minutes), EvidenceKinds: in.EvidenceKinds, TeacherNotes: in.TeacherNotes,
		AllowRevision: in.Revision(), DueAt: pgTime(in.DueAt), Status: statusOf(in), ConstructID: pgInt8(in.ConstructID),
		SecondPartPrompt: prompt, SecondPartNotes: notes, SituationTable: situation, HeroPicture: in.HeroPicture, LearningGoals: in.LearningGoals,
		SecondPartDetail: detail, Discussion: in.Discussion, GuidanceDraft: guidance}); err != nil {
		return fmt.Errorf("update activity: %w", err)
	}
	if err := clearCurriculum(ctx, q, id); err != nil {
		return err
	}
	if err := linkCurriculum(ctx, q, id, in); err != nil {
		return err
	}
	if err := saveForm(ctx, q, id, in, who, by); err != nil {
		return err
	}
	if err := saveReading(ctx, q, id, in, who); err != nil {
		return err
	}
	return writeBrief(ctx, q, id, in)
}

// archive takes a published activity away from learners who have not started it; their work stays.
func (s *store) archive(ctx context.Context, user identity.User, id int64) (Activity, error) {
	var out Activity
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if _, err := lockManaged(ctx, q, user, id); err != nil {
			return err
		}
		// A learner who has the task still to do as a follow-up could no longer open it.
		if waiting, err := q.FollowUpsToDo(ctx, id); err != nil {
			return fmt.Errorf("follow-ups to do: %w", err)
		} else if waiting {
			return bad("A learner still has this task to do as a follow-up. Cancel that follow-up first.")
		}
		if err := q.SetActivityStatus(ctx, dbgen.SetActivityStatusParams{ID: id, Status: "archived"}); err != nil {
			return fmt.Errorf("archive activity: %w", err)
		}
		var err error
		out, err = loadActivity(ctx, q, id)
		return err
	})
	return out, err
}

// lockManaged locks an activity the person manages; anything else is not found.
func lockManaged(ctx context.Context, q *dbgen.Queries, user identity.User, id int64) (dbgen.LockActivityRow, error) {
	cur, err := q.LockActivity(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return cur, errNotFound
	}
	if err != nil {
		return cur, fmt.Errorf("lock activity: %w", err)
	}
	ok, err := mayManageActivity(ctx, q, user, id, cur.Origin)
	if err != nil {
		return cur, err
	}
	if !ok {
		return cur, errNotFound
	}
	return cur, nil
}

func addCriteria(ctx context.Context, q *dbgen.Queries, rubric int64, criteria []CriterionInput) error {
	for i, c := range criteria {
		if err := q.AddRubricCriterion(ctx, dbgen.AddRubricCriterionParams{RubricID: rubric, Position: int16(i + 1), Name: c.Name,
			CompetencyID: pgInt8(c.CompetencyID), Evidence: c.Evidence, FurtherPractice: c.Descriptors.FurtherPractice,
			Developing: c.Descriptors.Developing, Demonstrating: c.Descriptors.Demonstrating, MaxMarks: pgInt2(c.MaxMarks),
			SecondPart: c.SecondPart, Part: c.Part, Aspect: c.Aspect}); err != nil {
			return fmt.Errorf("add criterion: %w", err)
		}
	}
	return nil
}

func linkCurriculum(ctx context.Context, q *dbgen.Queries, id int64, in ActivityInput) error {
	if err := q.AddActivityTopics(ctx, dbgen.AddActivityTopicsParams{ActivityID: id, Ids: in.TopicIDs}); err != nil {
		return fmt.Errorf("activity topics: %w", err)
	}
	if err := q.AddActivityCompetencies(ctx, dbgen.AddActivityCompetenciesParams{ActivityID: id, Ids: in.CompetencyIDs}); err != nil {
		return fmt.Errorf("activity outcomes: %w", err)
	}
	if err := q.AddActivityElements(ctx, dbgen.AddActivityElementsParams{ActivityID: id, Ids: in.ElementIDs}); err != nil {
		return fmt.Errorf("activity elements: %w", err)
	}
	return nil
}

func clearCurriculum(ctx context.Context, q *dbgen.Queries, id int64) error {
	if err := q.ClearActivityTopics(ctx, id); err != nil {
		return fmt.Errorf("clear topics: %w", err)
	}
	if err := q.ClearActivityCompetencies(ctx, id); err != nil {
		return fmt.Errorf("clear outcomes: %w", err)
	}
	if err := q.ClearActivityElements(ctx, id); err != nil {
		return fmt.Errorf("clear elements: %w", err)
	}
	return nil
}

// get is one activity the person manages, with the teacher instructions.
func (s *store) get(ctx context.Context, user identity.User, id int64) (Activity, error) {
	q := dbgen.New(s.pool)
	a, err := loadActivity(ctx, q, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Activity{}, errNotFound
	}
	if err != nil {
		return Activity{}, err
	}
	ok, err := mayManageActivity(ctx, q, user, id, a.Origin)
	if err != nil {
		return Activity{}, err
	}
	if !ok {
		return Activity{}, errNotFound
	}
	return a, nil
}

// list is the activities the person manages, newest first.
func (s *store) list(ctx context.Context, user identity.User) ([]StaffSummary, error) {
	schools, leads, err := teachesAndLeads(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).StaffActivities(ctx, dbgen.StaffActivitiesParams{Schools: schools, Leads: leads, Person: user.ID, PlatformAdmin: user.Role == platformAdminRole})
	if err != nil {
		return nil, fmt.Errorf("staff activities: %w", err)
	}
	out := make([]StaffSummary, 0, len(rows))
	for _, r := range rows {
		out = append(out, StaffSummary{ID: r.ID, Kind: r.Kind, Title: r.Title, Status: r.Status, Origin: r.Origin, ClassName: r.ClassName,
			SubjectName: r.SubjectName, SchoolName: r.SchoolName, UpdatedAt: r.UpdatedAt.Time, Waiting: r.Waiting, FollowUpOnly: r.FollowUpOnly, TotalMarks: marksOf(r.TotalMarks)})
	}
	return out, nil
}

// waiting is the submitted work the teacher may assess, oldest first.
func (s *store) waiting(ctx context.Context, user identity.User) ([]WaitingAttempt, error) {
	schools, leads, err := teachesAndLeads(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).WaitingAttempts(ctx, dbgen.WaitingAttemptsParams{Schools: schools, Leads: leads, Assessor: user.ID})
	if err != nil {
		return nil, fmt.Errorf("waiting attempts: %w", err)
	}
	out := make([]WaitingAttempt, 0, len(rows))
	for _, r := range rows {
		out = append(out, WaitingAttempt{ID: r.ID, Activity: r.ActivityID, Kind: r.Kind, Title: r.Title, ClassName: r.ClassName, SubjectName: r.SubjectName,
			Learner: r.LearnerID, LearnerName: r.LearnerName, SubmittedAt: timePtr(r.SubmittedAt), Submissions: r.Submissions, TotalMarks: marksOf(r.TotalMarks)})
	}
	return out, nil
}

// attempt is one learner's work the teacher may assess.
func (s *store) attempt(ctx context.Context, user identity.User, id int64) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	return staffAttempt(ctx, dbgen.New(s.pool), id, schools, user.ID)
}

func staffAttempt(ctx context.Context, q *dbgen.Queries, id int64, schools []int64, assessor int64) (StaffAttempt, error) {
	leads, err := ledSchools(ctx, q, assessor)
	if err != nil {
		return StaffAttempt{}, err
	}
	r, err := q.AssessableAttempt(ctx, dbgen.AssessableAttemptParams{ID: id, Schools: schools, Leads: leads, Assessor: assessor})
	if errors.Is(err, pgx.ErrNoRows) {
		return StaffAttempt{}, errNotFound
	}
	if err != nil {
		return StaffAttempt{}, fmt.Errorf("assessable attempt: %w", err)
	}
	work, err := attemptOf(ctx, q, dbgen.ActivityAttempt{ID: r.ID, ActivityID: r.ActivityID, LearnerID: r.LearnerID, Status: r.Status,
		Plan: r.Plan, Response: r.Response, Evidence: r.Evidence, SelfAssessment: r.SelfAssessment, Reflection: r.Reflection,
		Submissions: r.Submissions, StartedAt: r.StartedAt, SavedAt: r.SavedAt, SubmittedAt: r.SubmittedAt, Revision: r.Revision,
		Understanding: r.Understanding, GuidanceID: r.GuidanceID, SecondResponse: r.SecondResponse, SecondSubmittedAt: r.SecondSubmittedAt,
		Work: r.Work, SecondAnswers: r.SecondAnswers})
	if err != nil {
		return StaffAttempt{}, err
	}
	work.Files = work.asMarked()
	work = work.openedAt(func(file int64) string { return fmt.Sprintf("%sattempts/%d/files/%d/", staffPrefix, r.ID, file) })
	activity, err := loadActivity(ctx, q, r.ActivityID)
	if err != nil {
		return StaffAttempt{}, err
	}
	record, err := assessmentRecords(ctx, q, r.ID, activity.TotalMarks)
	if err != nil {
		return StaffAttempt{}, err
	}
	guidance, err := loadGuidance(ctx, q, r.GuidanceID)
	if err != nil {
		return StaffAttempt{}, err
	}
	followUps, err := loadFollowUps(ctx, q, dbgen.FollowUpsParams{SourceAttemptID: int8Of(r.ID)})
	if err != nil {
		return StaffAttempt{}, err
	}
	lines, err := working(ctx, q, work)
	if err != nil {
		return StaffAttempt{}, err
	}
	plan, err := planOf(ctx, q, r.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	out := StaffAttempt{Attempt: work, Learner: r.LearnerID, LearnerName: r.LearnerName, Activity: activity, Guidance: guidance,
		Assessments: record, FollowUps: followUps, Working: lines, FollowUpPlan: plan}
	if out.Suggestion, err = markassist.Of(ctx, q, assistRef(work)); err != nil {
		return StaffAttempt{}, err
	}
	if out.History, err = workHistory(ctx, q, work, r.LearnerName, record, out.Suggestion); err != nil {
		return StaffAttempt{}, err
	}
	if out.PagesSeen, err = pagesSeen(ctx, q, activity.Reading, r.LearnerID); err != nil {
		return StaffAttempt{}, err
	}
	if activity.FollowUpOnly {
		of, err := loadFollowUps(ctx, q, dbgen.FollowUpsParams{WorkAttemptID: int8Of(r.ID)})
		if err != nil {
			return StaffAttempt{}, err
		}
		if len(of) > 0 {
			out.FollowUpOf = &of[0]
		}
	}
	return out, nil
}

// assess records a teacher's assessment of submitted work. Assessed work records competency evidence for each
// criterion that assesses an outcome; work returned for improvement records none.
func (s *store) assess(ctx context.Context, user identity.User, id int64, in AssessmentInput) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		work, err := staffAttempt(ctx, q, id, schools, user.ID)
		if err != nil {
			return err
		}
		team, err := lockGroup(ctx, q, work)
		if err != nil {
			return err
		}
		status, err := q.LockAttemptByID(ctx, id)
		if err != nil {
			return fmt.Errorf("lock attempt: %w", err)
		}
		if status != "submitted" {
			return bad("This work isn't waiting to be assessed.")
		}
		project := work.Activity.Kind == KindProject
		if project && in.Outcome != "assessed" {
			return bad("Return a project's final report to its team from the team's page.")
		}
		if err := defended(ctx, q, work); err != nil {
			return err
		}
		if err := showsOwnPart(ctx, q, work); err != nil {
			return err
		}
		if err := contributionsSettled(ctx, q, team); err != nil {
			return err
		}
		if in.Criteria, err = withTeamMarks(ctx, q, team, work.Activity.Rubric.Criteria, in.Criteria, user.ID); err != nil {
			return err
		}
		grid := work.Activity.Rubric.ScoreGrid != nil
		in, err := CheckAssessment(in, stored(work.Activity.Rubric.Criteria), work.Activity.AllowRevision, grid)
		if err != nil {
			return err
		}
		if err := CheckBasisScores(in.BasisScores, len(work.Activity.Rubric.Bases), in.Outcome); err != nil {
			return err
		}
		assessor := pgtype.Int8{Int64: user.ID, Valid: true}
		if err := verify(ctx, q, work, in, assessor); err != nil {
			return err
		}
		scores := scoreColumns(in.Scores)
		x, err := q.AddAssessment(ctx, dbgen.AddAssessmentParams{AttemptID: id, AssessorID: assessor, Outcome: in.Outcome, Feedback: in.Feedback,
			ScoreRelevance: scores[0], ScoreAccuracy: scores[1], ScoreCoherence: scores[2], ScoreExcellence: scores[3],
			BasisScores: in.BasisScores})
		if err != nil {
			return fmt.Errorf("add assessment: %w", err)
		}
		if err := recordResults(ctx, q, x, work, in, assessor, pgtype.Timestamptz{}); err != nil {
			return err
		}
		if err := studyrecs.SettleWork(ctx, tx, evidenceSource[work.Activity.Kind], x); err != nil {
			return err
		}
		if err := decideSuggestion(ctx, q, work, user.ID, in); err != nil {
			return err
		}
		if err := q.SetAttemptStatus(ctx, dbgen.SetAttemptStatusParams{ID: id, Status: in.Outcome}); err != nil {
			return fmt.Errorf("attempt status: %w", err)
		}
		if project {
			if err := completeIfAssessed(ctx, q, id); err != nil {
				return err
			}
		}
		if err := tellAssessed(ctx, q, id, user.ID, in.Outcome); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, id, schools, user.ID)
		return err
	})
	return out, err
}

// recordResults keeps an assessment's level on each criterion and, for assessed work, competency evidence on each
// criterion that assesses an outcome and the event that tells Python of it. recorded is when the evidence stands:
// now for a first assessment (not valid), and for a correction the time of the evidence it replaces.
func recordResults(ctx context.Context, q *dbgen.Queries, assessment int64, work StaffAttempt, in AssessmentInput, assessor pgtype.Int8, recorded pgtype.Timestamptz) error {
	outcomeOf := make(map[int64]*int64, len(work.Activity.Rubric.Criteria))
	for _, c := range work.Activity.Rubric.Criteria {
		outcomeOf[c.ID] = c.CompetencyID
	}
	for _, r := range in.Criteria {
		if err := q.AddAssessmentCriterion(ctx, dbgen.AddAssessmentCriterionParams{AssessmentID: assessment, CriterionID: r.CriterionID,
			Level: r.Level, Marks: pgInt2(r.Marks), Comment: r.Comment}); err != nil {
			return fmt.Errorf("assessment criterion: %w", err)
		}
		outcome := outcomeOf[r.CriterionID]
		if in.Outcome != "assessed" || outcome == nil {
			continue
		}
		if err := q.AddCompetencyEvidence(ctx, dbgen.AddCompetencyEvidenceParams{LearnerID: work.Learner, CompetencyID: *outcome,
			Level: r.Level, SourceKind: evidenceSource[work.Activity.Kind], SourceID: assessment, VerifiedBy: assessor, RecordedAt: recorded}); err != nil {
			return fmt.Errorf("competency evidence: %w", err)
		}
	}
	// The event Python counts independence from, committed with the assessment it describes; returned work is no
	// evidence and a project is a team's work, so neither has one.
	if err := q.AddActivityAssessedEvent(ctx, assessment); err != nil {
		return fmt.Errorf("assessment event: %w", err)
	}
	return nil
}

// marshal stores a learner's evidence or view as JSON.
func marshal(v any) ([]byte, error) {
	b, err := json.Marshal(v)
	if err != nil {
		return nil, fmt.Errorf("encode attempt: %w", err)
	}
	return b, nil
}
