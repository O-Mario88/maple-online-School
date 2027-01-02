package activities

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// listExercises is the exercises the person may open: those they wrote or whose class they teach, every one of a school
// they lead, and Maple's for a platform admin.
func (s *store) listExercises(ctx context.Context, user identity.User) ([]ExerciseRow, error) {
	schools, leads, err := teachesAndLeads(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).StaffExercises(ctx, dbgen.StaffExercisesParams{Schools: schools, Leads: leads, Person: user.ID, PlatformAdmin: user.Role == platformAdminRole})
	if err != nil {
		return nil, fmt.Errorf("staff exercises: %w", err)
	}
	out := make([]ExerciseRow, 0, len(rows))
	for _, r := range rows {
		out = append(out, ExerciseRow{ID: r.ID, Title: r.Title, Status: r.Status, Origin: r.Origin, Difficulty: r.Difficulty,
			ClassName: r.ClassName, SubjectName: r.SubjectName, TopicName: r.TopicName, SchoolName: r.SchoolName, UpdatedAt: r.UpdatedAt.Time,
			Questions: r.Questions, Attempts: r.Attempts, Learners: r.Learners, Average: orNone(r.Average), Gaps: r.Gaps})
	}
	return out, nil
}

// checkExerciseCurriculum checks the exercise's class, subject, topic and outcome against the curriculum and returns
// the class's curriculum version.
func checkExerciseCurriculum(ctx context.Context, q *dbgen.Queries, in ExerciseInput) (int64, error) {
	fit, err := q.ActivityClassFit(ctx, dbgen.ActivityClassFitParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, bad("Choose a class from the curriculum.")
	}
	if err != nil {
		return 0, fmt.Errorf("class fit: %w", err)
	}
	switch {
	case fit.VersionID == 0:
		return 0, bad("That class has no curriculum version to map an exercise to yet.")
	case !fit.Offers:
		return 0, bad("That class doesn't offer the subject.")
	}
	topics := []int64{in.TopicID}
	n, err := q.CountActivityTopicsFit(ctx, dbgen.CountActivityTopicsFitParams{Ids: topics, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if err != nil || n != 1 {
		return 0, orBad(err, "Choose a topic of the class's subject.")
	}
	outcomes := outcomesOf(in)
	if len(outcomes) == 0 {
		return fit.VersionID, nil
	}
	n, err = q.CountActivityCompetenciesFit(ctx, dbgen.CountActivityCompetenciesFitParams{Ids: outcomes, TopicIds: topics})
	if err != nil || n != int64(len(outcomes)) {
		return 0, orBad(err, "Choose learning outcomes of the exercise's topic.")
	}
	return fit.VersionID, nil
}

func exerciseStatus(in ExerciseInput) string {
	if in.Publish {
		return "published"
	}
	return "draft"
}

// writeQuestions replaces the exercise's questions with qs, in order.
func writeQuestions(ctx context.Context, q *dbgen.Queries, id int64, qs []QuestionInput) error {
	if err := q.DeleteExerciseQuestions(ctx, id); err != nil {
		return fmt.Errorf("clear questions: %w", err)
	}
	for i, in := range qs {
		pairs, err := json.Marshal(in.Pairs)
		if err != nil {
			return fmt.Errorf("pairs: %w", err)
		}
		row := dbgen.InsertExerciseQuestionParams{ExerciseID: id, Position: int16(i + 1), Type: in.Type, Style: in.Style, Prompt: in.Prompt, Stimulus: in.Stimulus,
			Options: in.Options, Pairs: pairs, Accepted: in.Accepted, Tolerance: in.Tolerance, Unit: in.Unit, ModelAnswer: in.ModelAnswer,
			Explanation: in.Explanation, Marks: int16(in.Marks), OutcomeID: pgInt8(in.OutcomeID)}
		if in.Answer != nil {
			row.Answer = pgtype.Int2{Int16: int16(*in.Answer), Valid: true}
		}
		if in.Number != nil {
			row.Number = pgtype.Float8{Float64: *in.Number, Valid: true}
		}
		if err := q.InsertExerciseQuestion(ctx, row); err != nil {
			return fmt.Errorf("question %d: %w", i+1, err)
		}
	}
	return nil
}

func loadExercise(ctx context.Context, q *dbgen.Queries, id int64) (Exercise, error) {
	row, err := q.ExerciseByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Exercise{}, errNotFound
	}
	if err != nil {
		return Exercise{}, fmt.Errorf("exercise: %w", err)
	}
	qs, err := loadQuestions(ctx, q, id)
	if err != nil {
		return Exercise{}, err
	}
	return Exercise{ID: row.ID, Title: row.Title, Instructions: row.Instructions, ClassLevelID: row.ClassLevelID, ClassName: row.ClassName,
		SubjectID: row.SubjectID, SubjectName: row.SubjectName, TopicID: row.TopicID, TopicName: row.TopicName, OutcomeID: int8Ptr(row.OutcomeID),
		Outcome: row.Outcome, Difficulty: row.Difficulty, Origin: row.Origin, SchoolID: int8Ptr(row.InstitutionID), SchoolName: row.SchoolName,
		Status: row.Status, AuthorName: row.AuthorName, Tried: row.Tried, UpdatedAt: row.UpdatedAt.Time, PublishedAt: timePtr(row.PublishedAt),
		LessonID: int8Ptr(row.LessonID), LessonTitle: row.LessonTitle, CheckedBy: row.CheckedBy, CheckedAt: timePtr(row.OutcomesCheckedAt), Questions: qs}, nil
}

// createExercise writes a new exercise and its questions.
func (s *store) createExercise(ctx context.Context, user identity.User, in ExerciseInput) (Exercise, error) {
	who, err := s.ownerFor(ctx, user, in.SchoolID)
	if err != nil {
		return Exercise{}, err
	}
	var out Exercise
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		version, err := checkExerciseCurriculum(ctx, q, in)
		if err != nil {
			return err
		}
		if err := checkLesson(ctx, q, user, in, who); err != nil {
			return err
		}
		id, err := q.InsertExercise(ctx, dbgen.InsertExerciseParams{Title: in.Title, Instructions: in.Instructions, CurriculumVersionID: version,
			ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, TopicID: in.TopicID, OutcomeID: pgInt8(in.OutcomeID), Difficulty: in.Difficulty,
			Origin: who.origin, InstitutionID: pgtype.Int8{Int64: who.school, Valid: who.origin == "school"}, Status: exerciseStatus(in),
			CreatedBy: pgtype.Int8{Int64: user.ID, Valid: true}, LessonID: pgInt8(in.LessonID)})
		if err != nil {
			return fmt.Errorf("create exercise: %w", err)
		}
		if err := writeQuestions(ctx, q, id, in.Questions); err != nil {
			return err
		}
		out, err = loadExercise(ctx, q, id)
		return err
	})
	return out, err
}

// lockManagedExercise locks an exercise the person writes for; another's is not found.
func lockManagedExercise(ctx context.Context, q *dbgen.Queries, user identity.User, id int64) (dbgen.LockExerciseRow, error) {
	cur, err := q.LockExercise(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return cur, errNotFound
	}
	if err != nil {
		return cur, fmt.Errorf("lock exercise: %w", err)
	}
	ok, err := mayManageExercise(ctx, q, user, id, cur.Origin)
	if err != nil {
		return cur, err
	}
	if !ok {
		return cur, errNotFound
	}
	return cur, nil
}

// getExercise is an exercise the person writes for, with its answer key.
func (s *store) getExercise(ctx context.Context, user identity.User, id int64) (Exercise, error) {
	q := dbgen.New(s.pool)
	out, err := loadExercise(ctx, q, id)
	if err != nil {
		return out, err
	}
	ok, err := mayManageExercise(ctx, q, user, id, out.Origin)
	if err != nil {
		return Exercise{}, err
	}
	if !ok {
		return Exercise{}, errNotFound
	}
	return out, nil
}

// replaceExercise rewrites an exercise no learner has tried.
func (s *store) replaceExercise(ctx context.Context, user identity.User, id int64, in ExerciseInput) (Exercise, error) {
	var out Exercise
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		cur, err := lockManagedExercise(ctx, q, user, id)
		if err != nil {
			return err
		}
		if cur.Tried {
			return bad("Learners have tried this exercise, so it can't be rewritten. Archive it and write a new one.")
		}
		version, err := checkExerciseCurriculum(ctx, q, in)
		if err != nil {
			return err
		}
		if err := checkLesson(ctx, q, user, in, owner{cur.Origin, cur.InstitutionID.Int64}); err != nil {
			return err
		}
		if err := q.UpdateExercise(ctx, dbgen.UpdateExerciseParams{Title: in.Title, Instructions: in.Instructions, CurriculumVersionID: version,
			ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, TopicID: in.TopicID, OutcomeID: pgInt8(in.OutcomeID), Difficulty: in.Difficulty,
			Status: exerciseStatus(in), LessonID: pgInt8(in.LessonID), ID: id}); err != nil {
			return fmt.Errorf("update exercise: %w", err)
		}
		if err := writeQuestions(ctx, q, id, in.Questions); err != nil {
			return err
		}
		out, err = loadExercise(ctx, q, id)
		return err
	})
	return out, err
}

// archiveExercise takes an exercise out of practice; learners who tried it still read their tries.
func (s *store) archiveExercise(ctx context.Context, user identity.User, id int64) (Exercise, error) {
	var out Exercise
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if _, err := lockManagedExercise(ctx, q, user, id); err != nil {
			return err
		}
		if err := q.ArchiveExercise(ctx, id); err != nil {
			return fmt.Errorf("archive exercise: %w", err)
		}
		var err error
		out, err = loadExercise(ctx, q, id)
		return err
	})
	return out, err
}

// exercisesFor is the subject's exercises the learner may see, on one topic when topic is set.
func (s *store) exercisesFor(ctx context.Context, p Place, topic *int64) ([]ExerciseSummary, error) {
	schools, err := learnerSchools(ctx, dbgen.New(s.pool), p.Learner)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).LearnerExercises(ctx, dbgen.LearnerExercisesParams{LearnerID: p.Learner, ClassLevelID: p.ClassLevel,
		SubjectID: p.Subject, TopicID: pgInt8(topic), Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("learner exercises: %w", err)
	}
	out := make([]ExerciseSummary, 0, len(rows))
	for _, r := range rows {
		out = append(out, ExerciseSummary{Origin: r.Origin, ID: r.ID, Title: r.Title, Topic: r.TopicID, TopicName: r.TopicName, Outcome: r.Outcome,
			Difficulty: r.Difficulty, Status: r.Status, Questions: r.Questions, Attempts: r.Attempts, Best: orNone(r.Best),
			Lesson: int8Ptr(r.LessonID)})
	}
	return out, nil
}

// mayPractise says whether the learner may open the exercise in this subject.
func mayPractise(ctx context.Context, q *dbgen.Queries, p Place, id int64) error {
	schools, err := learnerSchools(ctx, q, p.Learner)
	if err != nil {
		return err
	}
	ok, err := q.LearnerMayOpenExercise(ctx, dbgen.LearnerMayOpenExerciseParams{ID: id, ClassLevelID: p.ClassLevel, SubjectID: p.Subject,
		LearnerID: p.Learner, Schools: schools})
	if err != nil {
		return fmt.Errorf("learner may open exercise: %w", err)
	}
	if !ok {
		return errNotFound
	}
	return nil
}

// practice is the exercise as the learner practises it, with their latest try.
func (s *store) practice(ctx context.Context, p Place, id int64) (ExercisePractice, error) {
	q := dbgen.New(s.pool)
	if err := mayPractise(ctx, q, p, id); err != nil {
		return ExercisePractice{}, err
	}
	return practiceView(ctx, q, p, id)
}

func practiceView(ctx context.Context, q *dbgen.Queries, p Place, id int64) (ExercisePractice, error) {
	ex, err := loadExercise(ctx, q, id)
	if err != nil {
		return ExercisePractice{}, err
	}
	stats, err := q.ExerciseAttemptStats(ctx, dbgen.ExerciseAttemptStatsParams{ExerciseID: id, LearnerID: p.Learner})
	if err != nil {
		return ExercisePractice{}, fmt.Errorf("attempt stats: %w", err)
	}
	out := ExercisePractice{Attempts: stats.Attempts, Best: orNone(stats.Best), Exercise: LearnerExercise{ID: ex.ID, Title: ex.Title,
		Instructions: ex.Instructions, SubjectName: ex.SubjectName, TopicID: ex.TopicID, TopicName: ex.TopicName, OutcomeID: ex.OutcomeID,
		Outcome: ex.Outcome, Difficulty: ex.Difficulty, Origin: ex.Origin, SchoolName: ex.SchoolName, Status: ex.Status,
		MaxScore: maxScoreOf(ex.Questions), Questions: make([]LearnerQuestion, 0, len(ex.Questions))}}
	for _, qq := range ex.Questions {
		out.Exercise.Questions = append(out.Exercise.Questions, learnerQuestion(qq, stats.Attempts > 0))
	}
	if stats.Attempts == 0 {
		return out, nil
	}
	row, err := q.LatestExerciseAttempt(ctx, dbgen.LatestExerciseAttemptParams{ExerciseID: id, LearnerID: p.Learner})
	if err != nil {
		return out, fmt.Errorf("latest attempt: %w", err)
	}
	attempt, err := attemptView(row)
	if err != nil {
		return out, err
	}
	out.Attempt = &attempt
	return out, nil
}

// tryExercise marks the learner's answers and keeps the try. A try is what finishes an exercise a teacher set.
func (s *store) tryExercise(ctx context.Context, p Place, id int64, answers map[string]Answer) (ExercisePractice, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return s.keepTry(ctx, tx, p, id, answers) })
	if err != nil {
		return ExercisePractice{}, err
	}
	return practiceView(ctx, dbgen.New(s.pool), p, id)
}

func (s *store) keepTry(ctx context.Context, tx pgx.Tx, p Place, id int64, answers map[string]Answer) error {
	q := dbgen.New(tx)
	if err := mayPractise(ctx, q, p, id); err != nil {
		return err
	}
	ex, err := loadExercise(ctx, q, id)
	if err != nil {
		return err
	}
	if ex.Status != "published" || len(ex.Questions) == 0 {
		return bad("This exercise has been archived, so it takes no new tries.")
	}
	results, err := MarkExercise(ex.Questions, answers)
	if err != nil {
		return err
	}
	kept := make(map[string]Answer, len(ex.Questions))
	for _, qq := range ex.Questions {
		kept[key(qq.ID)] = answers[key(qq.ID)]
	}
	score, checked := ExerciseScore(ex.Questions, results, nil)
	answersJSON, err := json.Marshal(kept)
	if err != nil {
		return fmt.Errorf("answers: %w", err)
	}
	resultsJSON, err := json.Marshal(results)
	if err != nil {
		return fmt.Errorf("results: %w", err)
	}
	stats, err := q.ExerciseAttemptStats(ctx, dbgen.ExerciseAttemptStatsParams{ExerciseID: id, LearnerID: p.Learner})
	if err != nil {
		return fmt.Errorf("attempt stats: %w", err)
	}
	ask := AskAfter(results, stats.Attempts+1)
	diagnostic, err := studyrecs.ExerciseTried(ctx, tx, p.Learner, id)
	if err != nil {
		return err
	}
	attempt, err := q.InsertExerciseAttempt(ctx, dbgen.InsertExerciseAttemptParams{ExerciseID: id, LearnerID: p.Learner, Answers: answersJSON,
		Results: resultsJSON, Score: int16(score), MaxScore: int16(maxScoreOf(ex.Questions)), Checked: checked,
		AskQuestion: pgtype.Int8{Int64: ask.Question, Valid: ask.Kind != ""}, AskKind: ask.Kind, Diagnostic: diagnostic && stats.Attempts == 0})
	if err != nil {
		return fmt.Errorf("insert attempt: %w", err)
	}
	if err := masteryqueue.Changed(ctx, tx, p.Learner); err != nil {
		return err
	}
	return saveOutcomeMarks(ctx, q, attempt, marksByOutcome(ex.Questions, results, nil, ex.OutcomeID))
}

// selfCheck records how close the learner's written answers on their latest try came to the model answers.
func (s *store) selfCheck(ctx context.Context, p Place, id int64, checks map[string]string) (ExercisePractice, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayPractise(ctx, q, p, id); err != nil {
			return err
		}
		ex, err := loadExercise(ctx, q, id)
		if err != nil {
			return err
		}
		if err := CheckSelfChecks(ex.Questions, checks); err != nil {
			return err
		}
		row, err := q.LockLatestExerciseAttempt(ctx, dbgen.LockLatestExerciseAttemptParams{ExerciseID: id, LearnerID: p.Learner})
		if errors.Is(err, pgx.ErrNoRows) {
			return bad("Check your work first, then compare your written answers with the model answers.")
		}
		if err != nil {
			return fmt.Errorf("lock attempt: %w", err)
		}
		var results []Result
		merged := map[string]string{}
		if err := json.Unmarshal(row.Results, &results); err != nil {
			return fmt.Errorf("attempt results: %w", err)
		}
		if err := json.Unmarshal(row.SelfChecks, &merged); err != nil {
			return fmt.Errorf("attempt self-checks: %w", err)
		}
		for k, v := range checks {
			merged[k] = v
		}
		score, checked := ExerciseScore(ex.Questions, results, merged)
		saved, err := json.Marshal(merged)
		if err != nil {
			return fmt.Errorf("self-checks: %w", err)
		}
		if err := q.SaveExerciseSelfChecks(ctx, dbgen.SaveExerciseSelfChecksParams{SelfChecks: saved, Score: int16(score), Checked: checked, ID: row.ID}); err != nil {
			return fmt.Errorf("save self-checks: %w", err)
		}
		if err := masteryqueue.Changed(ctx, tx, p.Learner); err != nil {
			return err
		}
		return saveOutcomeMarks(ctx, q, row.ID, marksByOutcome(ex.Questions, results, merged, ex.OutcomeID))
	})
	if err != nil {
		return ExercisePractice{}, err
	}
	return practiceView(ctx, dbgen.New(s.pool), p, id)
}
