package main

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The marking sample's class in the database (markingsample.go has what is read and sent): the activity page's class
// filled to the learners the marking workspace's queue lists, each one's work standing where the queue shows it. As
// with the rest of the sample, nothing a learner or the teacher did is written to the tables: each does it through
// Maple's own API. The squad of the learner's own page is left where that page put each member.

// What the teacher writes when sending work back, for the learners the sample shows as having handed in again.
const sampleReturnWords = "Check your percentage profit again and show the cost you divided by."

// markingClass fills the class and has each learner's work stand where the sample's queue shows it.
func (a *activityPageSeed) markingClass(appRoot string) error {
	s := a.s
	if err := pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		return storeSiteAssets(s.ctx, tx, appRoot, a.marking.pictures())
	}); err != nil {
		return err
	}
	inClass, err := a.classByName()
	if err != nil {
		return err
	}
	placed := map[int64]bool{a.marked.id: true}
	for _, o := range a.others {
		placed[o.id] = true
	}
	open, err := a.sampleOpenLearner()
	if err != nil {
		return err
	}
	for _, l := range a.marking.Learners {
		if l.Name == open {
			continue
		}
		who, ok := inClass[l.Name]
		if !ok {
			if who, err = a.classmate(l); err != nil {
				return err
			}
		}
		if placed[who.id] {
			continue
		}
		if err := a.stand(who, l); err != nil {
			return fmt.Errorf("%s's work (%s): %w", l.Name, l.Status, err)
		}
	}
	return a.stream()
}

// stream puts the class's learners in the stream the sample names the class by. A school's stream is a class of the
// level that teaches no one subject; the marking workspace's head names it where every learner shares it.
func (a *activityPageSeed) stream() error {
	s := a.s
	stream, err := s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, is_stream)
		SELECT $2, 'institution', true, now(), c.class_level_id, c.institution_id, c.teacher_id, true FROM classes_class c WHERE c.id = $1 RETURNING id`,
		a.class, a.marking.ClassLabel)
	if err != nil {
		return fmt.Errorf("the stream %s: %w", a.marking.ClassLabel, err)
	}
	if err := s.exec(`INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
		SELECT $2, e.student_id, 'active', now() FROM classes_classenrollment e WHERE e.enrolled_class_id = $1 AND e.status = 'active'`, a.class, stream); err != nil {
		return fmt.Errorf("the learners of %s: %w", a.marking.ClassLabel, err)
	}
	return nil
}

// sampleOpenLearner is the name the marking sample gives the learner the activity page's results are of. In the
// database the learner who signs in takes that place under their own name.
func (a *activityPageSeed) sampleOpenLearner() (string, error) {
	first, found := a.sample.markedLearner(), ""
	for _, l := range a.marking.Learners {
		if name, _, _ := strings.Cut(l.Name, " "); name != first {
			continue
		}
		if found != "" {
			return "", fmt.Errorf("the marking sample has two learners called %s, and the activity page's results are written to one", first)
		}
		found = l.Name
	}
	if found == "" {
		return "", fmt.Errorf("the marking sample has no %s, the learner the activity page's results are written to", first)
	}
	return found, nil
}

// classByName is the class's learners today, by full name.
func (a *activityPageSeed) classByName() (map[string]pilotLearner, error) {
	rows, err := a.s.pool.Query(a.s.ctx, `SELECT u.id, u.full_name, u.email FROM classes_classenrollment e
		JOIN accounts_user u ON u.id = e.student_id WHERE e.enrolled_class_id = $1 AND e.status = 'active'`, a.class)
	if err != nil {
		return nil, fmt.Errorf("the class's learners: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (pilotLearner, error) {
		l := pilotLearner{key: a.marked.key}
		return l, row.Scan(&l.id, &l.name, &l.email)
	})
	if err != nil {
		return nil, fmt.Errorf("the class's learners: %w", err)
	}
	out := make(map[string]pilotLearner, len(all))
	for _, l := range all {
		if _, twice := out[l.name]; twice {
			return nil, fmt.Errorf("the class has two learners called %s", l.name)
		}
		out[l.name] = l
	}
	return out, nil
}

// classmate makes a learner of the class the sample names. They do not sign in: the queue is the teacher's page.
func (a *activityPageSeed) classmate(l markingLearner) (pilotLearner, error) {
	s := a.s
	who := pilotLearner{name: l.Name, key: a.marked.key, email: emailFor(l.Name + " " + pilotLevel + " class")}
	var err error
	if who.id, err = s.practiceAccount(who.name, who.email, "!", a.school); err != nil {
		return who, err
	}
	if err := s.enrolID(a.class, who.id); err != nil {
		return who, fmt.Errorf("%s joins the class: %w", who.name, err)
	}
	if l.Face != nil && l.Face.Path != "" {
		if err := s.exec(`UPDATE accounts_user SET photo_key = $2 WHERE id = $1`, who.id, activityPictureKey(*l.Face)); err != nil {
			return who, fmt.Errorf("the photo of %s: %w", who.name, err)
		}
	}
	return who, nil
}

// stand has a learner, and the teacher after them, do what leaves the work where the sample's queue shows it.
func (a *activityPageSeed) stand(who pilotLearner, l markingLearner) error {
	if l.Status == sampleMissing {
		return nil
	}
	work, err := a.handInBoth(who)
	if err != nil {
		return err
	}
	assessment := fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/", work)
	switch l.Status {
	case sampleAssessed, sampleFollowUp:
		body, err := scoredAssessment(a.task.criteria, *l.Score)
		if err != nil {
			return err
		}
		if l.Status == sampleAssessed {
			_, err := a.p.call(a.teacher, http.MethodPost, assessment, body, 0, http.StatusCreated)
			return err
		}
		return a.assessedWithFollowUp(work, body)
	case sampleReturned, sampleResubmitted:
		if _, err := a.p.call(a.teacher, http.MethodPost, assessment, returnedAssessment(a.task.criteria, sampleReturnWords), 0, http.StatusCreated); err != nil {
			return err
		}
		if l.Status == sampleReturned {
			return nil
		}
		_, err := a.handInPartOne(who)
		return err
	}
	return nil
}

// assessedWithFollowUp is work assessed two days after it was handed in, whose follow-up has opened and is owed, as
// the marked learner's is on their own page.
func (a *activityPageSeed) assessedWithFollowUp(work int64, body map[string]any) error {
	return steps(
		func() error { return a.age(work, activityMarkedAfterDays) },
		func() error {
			_, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/", work), body, 0, http.StatusCreated)
			return err
		},
		func() error {
			_, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/follow-ups/", work),
				map[string]any{"activity_id": a.followUp.id}, 0, http.StatusCreated)
			return err
		},
		func() error {
			return a.age(work, followUpOpensAfterDays-activityMarkedAfterDays+activityFollowUpOpenDays)
		},
		func() error { return a.rewriteEvent(work) },
	)
}

// checkMarkingClass reads the queue as the teacher does and confirms it is the sample's: every learner, once, with
// the work where the sample shows it and the score the sample gives.
func (a *activityPageSeed) checkMarkingClass() error {
	out, err := a.p.call(a.teacher, http.MethodGet, fmt.Sprintf("/api/v1/activities/%d/submissions/", a.task.id), nil, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("the class's queue: %w", err)
	}
	open, err := a.sampleOpenLearner()
	if err != nil {
		return err
	}
	type row struct {
		standing string
		score    *int16
	}
	want := make(map[string]row, len(a.marking.Learners))
	overdue := a.sample.Due.Before(time.Now())
	for _, l := range a.marking.Learners {
		name, standing := l.Name, l.standing(overdue)
		if l.Name == open {
			// The learner who signs in has the place, and their own page has their follow-up open today, so the queue
			// says it is due.
			name, standing = a.marked.name, sampleFollowUp
		}
		want[name] = row{standing, l.Score}
	}
	results, _ := out["results"].([]any)
	var wrong []string
	for _, r := range results {
		got, _ := r.(map[string]any)
		name, _ := got["name"].(string)
		w, ok := want[name]
		if !ok {
			wrong = append(wrong, fmt.Sprintf("%s is in the class and not in the sample", name))
			continue
		}
		delete(want, name)
		score, scored := got["score"].(float64)
		switch {
		case got["stream"] != a.marking.ClassLabel:
			wrong = append(wrong, fmt.Sprintf("%s's stream is %v, want %s", name, got["stream"], a.marking.ClassLabel))
		case got["status"] != w.standing:
			wrong = append(wrong, fmt.Sprintf("%s's work stands %v, want %s", name, got["status"], w.standing))
		case scored != (w.score != nil) || (scored && int16(score) != *w.score):
			wrong = append(wrong, fmt.Sprintf("%s's score is %v, want %v", name, got["score"], w.score))
		}
	}
	for name := range want {
		wrong = append(wrong, fmt.Sprintf("%s is in the sample and not in the class's queue", name))
	}
	if len(wrong) > 0 {
		return errors.New("the marking sample's class is not as planned: " + strings.Join(wrong, "; "))
	}
	return nil
}
