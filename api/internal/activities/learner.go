package activities

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Place is a subject of the learner's that the Subject Library has already checked is theirs.
type Place struct {
	Learner    int64
	ClassLevel int64
	Subject    int64
	// Class is the learner's class the subject is read through; 0 for a subject no class of theirs covers.
	Class int64
	// Address is the subject's address in the API, ending in "/", which its files open under.
	Address string
	// Reading is a request that changes nothing, which opens a learner's own work after they have left where it was set.
	Reading bool
}

func learnerSchools(ctx context.Context, q *dbgen.Queries, learner int64) ([]int64, error) {
	ids, err := q.LearnerSchoolIDs(ctx, learner)
	if err != nil {
		return nil, fmt.Errorf("learner schools: %w", err)
	}
	return ids, nil
}

// workKinds are the kinds a learner works on alone through the activity endpoints; a project has its own.
var workKinds = []string{KindIntegration, KindPractical}

// followedKinds are the kinds of work a learner may be checked on afterwards, alone: a project too, where a strong group
// answer says little of what one member can do.
var followedKinds = []string{KindIntegration, KindPractical, KindProject}

// forSubject is the subject's activities of a kind the learner may see, with their status in each.
func (s *store) forSubject(ctx context.Context, p Place, kind string) ([]Summary, error) {
	schools, err := learnerSchools(ctx, dbgen.New(s.pool), p.Learner)
	if err != nil {
		return nil, err
	}
	rows, err := dbgen.New(s.pool).LearnerActivities(ctx, dbgen.LearnerActivitiesParams{Kind: kind, LearnerID: p.Learner, ClassLevelID: p.ClassLevel,
		SubjectID: p.Subject, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("learner activities: %w", err)
	}
	out := make([]Summary, 0, len(rows))
	for _, r := range rows {
		out = append(out, Summary{ID: r.ID, Title: r.Title, Framing: r.Framing, Origin: r.Origin, Status: r.Status, Steps: r.Steps,
			DueAt: timePtr(r.DueAt), AttemptStatus: r.AttemptStatus, OutcomesVerified: r.OutcomesVerified})
	}
	return out, nil
}

// mayOpen says whether the learner may open the activity, of one of these kinds, in this subject.
func mayOpen(ctx context.Context, q *dbgen.Queries, p Place, id int64, kinds ...string) error {
	schools, err := learnerSchools(ctx, q, p.Learner)
	if err != nil {
		return err
	}
	ok, err := q.LearnerMayOpen(ctx, dbgen.LearnerMayOpenParams{ID: id, Kinds: kinds, ClassLevelID: p.ClassLevel, SubjectID: p.Subject,
		LearnerID: p.Learner, Schools: schools, Reading: p.Reading})
	if err != nil {
		return fmt.Errorf("learner may open: %w", err)
	}
	if !ok {
		return errNotFound
	}
	// Work a learner is in the middle of a follow-up of is put away until they hand the task in.
	held, err := q.FollowUpHolds(ctx, dbgen.FollowUpHoldsParams{LearnerID: p.Learner, ActivityID: id})
	if err != nil {
		return fmt.Errorf("follow-up holds: %w", err)
	}
	if held {
		return errHeld
	}
	return nil
}

// view is the activity as the learner opens it with their attempt: never the teacher instructions, and the second
// part only once their first answer is handed in (forLearner).
func (s *store) view(ctx context.Context, q *dbgen.Queries, p Place, id int64) (LearnerView, error) {
	a, err := loadActivity(ctx, q, id)
	if err != nil {
		return LearnerView{}, err
	}
	out := LearnerView{Activity: forLearner(a, false)}
	if err := s.people(ctx, q, p, &out); err != nil {
		return LearnerView{}, err
	}
	row, err := q.LearnerAttempt(ctx, dbgen.LearnerAttemptParams{ActivityID: id, LearnerID: p.Learner})
	if errors.Is(err, pgx.ErrNoRows) {
		// Not started: the guidance the work would start on.
		out.Squad = squadCard(out.Squad, a, nil)
		out.Guidance, _, err = latestGuidance(ctx, q, id)
		return out, err
	}
	if err != nil {
		return LearnerView{}, fmt.Errorf("learner attempt: %w", err)
	}
	out.Squad = squadCard(out.Squad, a, &row)
	out.Activity = forLearner(a, row.Submissions >= 1)
	// Started: the guidance the work started on, whatever has been published since.
	if out.Guidance, err = loadGuidance(ctx, q, row.GuidanceID); err != nil {
		return LearnerView{}, err
	}
	work, err := attemptOf(ctx, q, row)
	if err != nil {
		return LearnerView{}, err
	}
	work = work.openedAt(func(file int64) string { return p.filePath(id, file) })
	out.Attempt = &work
	if row.Status == followUpAssessed {
		if out.FollowUpPlan, err = learnerPlan(ctx, q, row.ID); err != nil {
			return LearnerView{}, err
		}
	}
	return out, nil
}

func (s *store) open(ctx context.Context, p Place, id int64) (LearnerView, error) {
	q := dbgen.New(s.pool)
	if err := mayOpen(ctx, q, p, id, workKinds...); err != nil {
		return LearnerView{}, err
	}
	return s.view(ctx, q, p, id)
}

// change runs fn on the learner's locked attempt of an activity they may open, starting it if they have not.
func (s *store) change(ctx context.Context, p Place, id int64, fn func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error) (LearnerView, error) {
	var out LearnerView
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayOpen(ctx, q, p, id, workKinds...); err != nil {
			return err
		}
		a, err := loadActivity(ctx, q, id)
		if err != nil {
			return err
		}
		if a.Status != "published" {
			return bad("This activity is closed. Your work stays here to read.")
		}
		if err := q.StartAttempt(ctx, dbgen.StartAttemptParams{ActivityID: id, LearnerID: p.Learner}); err != nil {
			return fmt.Errorf("start attempt: %w", err)
		}
		work, err := q.LockAttempt(ctx, dbgen.LockAttemptParams{ActivityID: id, LearnerID: p.Learner})
		if err != nil {
			return fmt.Errorf("lock attempt: %w", err)
		}
		if err := fn(q, a, work); err != nil {
			return err
		}
		out, err = s.view(ctx, q, p, id)
		return err
	})
	return out, err
}

// editable is work the learner may still change: before handing it in, or once returned for improvement.
func editable(work dbgen.ActivityAttempt) error {
	if work.Status != "in_progress" && work.Status != "returned" {
		return bad("You've handed this in. You can change it if your teacher returns it for improvement.")
	}
	return nil
}

// start begins the learner's attempt; starting again changes nothing.
func (s *store) start(ctx context.Context, p Place, id int64) (LearnerView, error) {
	return s.change(ctx, p, id, func(*dbgen.Queries, Activity, dbgen.ActivityAttempt) error { return nil })
}

// save keeps the learner's draft. read is the revision the device last read, or nil from a client that sends none:
// when the stored work has moved on since, another device saved first and this save is refused, so it replaces nothing.
func (s *store) save(ctx context.Context, p Place, id int64, in AttemptInput, read *int32) (LearnerView, error) {
	return s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		if err := editable(work); err != nil {
			return err
		}
		if read != nil && *read != work.Revision {
			return errStale
		}
		steps, err := stepsOf(&in, a, work)
		if err != nil {
			return err
		}
		in, err = CheckAttempt(in, a.EvidenceKinds, criterionIDs(a.Rubric.Criteria))
		if err != nil {
			return err
		}
		evidence, err := marshal(in.Evidence)
		if err != nil {
			return err
		}
		views, err := marshal(in.SelfAssessment)
		if err != nil {
			return err
		}
		understanding := work.Understanding
		if in.Understanding != nil {
			understanding = *in.Understanding
		}
		if err := q.SaveAttempt(ctx, dbgen.SaveAttemptParams{ID: work.ID, Understanding: understanding, Plan: in.Plan, Response: in.Response, Evidence: evidence, SelfAssessment: views, Work: steps}); err != nil {
			return fmt.Errorf("save attempt: %w", err)
		}
		return nil
	})
}

// stepsOf cleans the step-by-step work in a save and writes it into the save's text fields in words, so everything
// that reads the work as text reads this work. It answers the steps as they are stored: nil for work written as plain
// text. Work that was written in steps stays in steps: a plain save would leave its steps and its text saying
// different things.
func stepsOf(in *AttemptInput, a Activity, stored dbgen.ActivityAttempt) ([]byte, error) {
	if in.Work == nil {
		if len(stored.Work) > 0 {
			return nil, bad("This work is written in steps. Open it on the activity's page to change it.")
		}
		return nil, nil
	}
	w, err := checkWork(*in.Work, len(a.Tasks))
	if err != nil {
		return nil, err
	}
	if w.Solve.References, err = checkReferences(in.Work.Solve.References, a.Reading); err != nil {
		return nil, err
	}
	understanding, plan, response := workText(w, a.Tasks)
	in.Understanding, in.Plan, in.Response = &understanding, plan, response
	return marshal(w)
}

// submit hands in the saved work once it is ready: every expected kind of evidence, or an answer to every task.
func (s *store) submit(ctx context.Context, p Place, id int64) (LearnerView, error) {
	return s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		if err := editable(work); err != nil {
			return err
		}
		saved, err := attemptOf(ctx, q, work)
		if err != nil {
			return err
		}
		// Step-by-step work is ready when each task is answered: the answers are its evidence. Work written as plain
		// text is ready when it holds every kind of evidence the activity expects.
		if saved.Work != nil {
			var g *Guidance
			if g, err = loadGuidance(ctx, q, work.GuidanceID); err == nil {
				err = workReady(*saved.Work, g, saved.Files)
			}
		} else {
			err = ReadyToSubmit(AttemptInput{Evidence: saved.Evidence}, a.EvidenceKinds)
		}
		if err == nil {
			err = reportReady(saved.Work, a.Reading)
		}
		if err != nil {
			return err
		}
		if err := q.SubmitAttempt(ctx, work.ID); err != nil {
			return fmt.Errorf("submit attempt: %w", err)
		}
		if err := q.KeepSubmission(ctx, work.ID); err != nil {
			return fmt.Errorf("keep the hand-in: %w", err)
		}
		if err := q.KeepSubmissionFiles(ctx, work.ID); err != nil {
			return fmt.Errorf("keep the hand-in's files: %w", err)
		}
		// A follow-up's task handed in completes the follow-up, late if its window has passed.
		if err := q.CompleteFollowUp(ctx, dbgen.CompleteFollowUpParams{AttemptID: int8Of(work.ID), LearnerID: p.Learner, ActivityID: id}); err != nil {
			return fmt.Errorf("complete follow-up: %w", err)
		}
		return tellHandedIn(ctx, q, work.ID, "Handed in: ", " handed in this work.")
	})
}

// reflect keeps the learner's reflection once a teacher has given feedback.
func (s *store) reflect(ctx context.Context, p Place, id int64, text string) (LearnerView, error) {
	var out LearnerView
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := mayOpen(ctx, q, p, id, workKinds...); err != nil {
			return err
		}
		if err := saveReflection(ctx, q, id, p.Learner, text); err != nil {
			return err
		}
		var err error
		out, err = s.view(ctx, q, p, id)
		return err
	})
	return out, err
}

// saveReflection keeps a learner's reflection on their attempt once a teacher has given feedback.
func saveReflection(ctx context.Context, q *dbgen.Queries, activity, learner int64, text string) error {
	work, err := q.LockAttempt(ctx, dbgen.LockAttemptParams{ActivityID: activity, LearnerID: learner})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && work.Status != "returned" && work.Status != "assessed") {
		return bad("You can reflect once your teacher has given feedback.")
	}
	if err != nil {
		return fmt.Errorf("lock attempt: %w", err)
	}
	text, err = CheckReflection(text)
	if err != nil {
		return err
	}
	if err := q.SaveReflection(ctx, dbgen.SaveReflectionParams{ID: work.ID, Reflection: text}); err != nil {
		return fmt.Errorf("save reflection: %w", err)
	}
	return nil
}
