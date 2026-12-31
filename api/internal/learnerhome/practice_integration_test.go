package learnerhome

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// practiceWorld is a learner with no school who set up a class with three subjects of their own, one exercise on each of
// the first two and a paper on the second.
type practiceWorld struct {
	homeWorld
	own           int64
	names         [3]string
	first, second int64
	paper         int64
}

func newPracticeWorld(t *testing.T) practiceWorld {
	t.Helper()
	p := practiceWorld{homeWorld: newHomeWorld(t)}
	w := p.w
	p.own = w.Person("student", "", 0)
	level := w.ClassLevelNamed("S1")
	track := p.scalar(`SELECT e.track_id FROM curriculum_classlevel c JOIN curriculum_educationlevel e ON e.id = c.level_id WHERE c.id = $1`, level)
	version := p.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('home-test', false, current_date, $1) RETURNING id`, track)
	p.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id) VALUES ($1, $2, $3)`, p.own, track, level)
	subjects, topics, exercises := []int64{}, []int64{}, []int64{}
	for i, name := range []string{"Algebra", "Botany", "Civics"} {
		p.names[i] = fmt.Sprintf("%s %d", name, p.own)
		subject := p.scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, p.names[i])
		topic := p.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Beginnings', 1, $1, $2) RETURNING id`, level, subject)
		p.exec(`INSERT INTO account_setup_subjects (account_id, subject_id) VALUES ($1, $2)`, p.own, subject)
		exercises = append(exercises, p.scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
			VALUES ('Practice', $1, $2, $3, $4, 'standard', 'maple', 'published', now()) RETURNING id`, version, level, subject, topic))
		subjects, topics = append(subjects, subject), append(topics, topic)
	}
	p.first, p.second = exercises[0], exercises[1]
	p.paper = p.scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('uneb', $1, 2024, '1', 'UCE', $2, 'Bot', 'Section A', 60) RETURNING id`, fmt.Sprintf("home-%d", p.own), p.names[1])
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exercise_attempts WHERE exercise_id = ANY($1)`, exercises)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = ANY($1)`, exercises)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_attempts WHERE paper_id = $1`, p.paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE id = $1`, p.paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM account_setup_subjects WHERE subject_id = ANY($1)`, subjects)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM account_setups WHERE account_id = $1`, p.own)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, subjects)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = $1`, version)
	})
	return p
}

func (p practiceWorld) tried(who, exercise int64, score int, checked bool, daysAgo int) {
	p.exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked, submitted_at)
		VALUES ($1, $2, '{}', '{}', $3, 10, $4, now() - make_interval(days => $5))`, exercise, who, score, checked, daysAgo)
}

func (p practiceWorld) sat(who int64, answered, correct int, completed bool, daysAgo int) {
	p.exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, created_at)
		VALUES ($1, $2, '{}', $3, $4, 20, $5, now() - make_interval(days => $6))`, who, p.paper, answered, correct, completed, daysAgo)
}

func (p practiceWorld) practice(who int64) map[string]any {
	p.w.T.Helper()
	code, body := p.get(who)
	if code != http.StatusOK {
		p.w.T.Fatalf("GET home = %d %v", code, body)
	}
	own, _ := body["practice"].(map[string]any)
	return own
}

func TestALearnerWithNoSchoolSeesTheirSubjectsFromTheirOwnPractice(t *testing.T) {
	p := newPracticeWorld(t)
	own := p.practice(p.own)
	if own == nil || own["average"] != nil {
		t.Fatalf("before any practice there is no average, and that is said: %v", own)
	}
	if list := own["subjects"].([]any); len(list) != 3 || list[0].(map[string]any)["score"] != nil {
		t.Fatalf("their own three subjects, none practised yet: %v", list)
	}

	// Algebra: the better of two tries, 8 of 10. A try whose written answers wait to be checked says nothing.
	p.tried(p.own, p.first, 5, true, 3)
	p.tried(p.own, p.first, 8, true, 2)
	p.tried(p.own, p.first, 10, false, 1)
	// Botany: an exercise at 9 of 10 and a finished paper at 19 of 20. A paper left half-way says nothing.
	p.tried(p.own, p.second, 9, true, 1)
	p.sat(p.own, 20, 19, true, 1)
	p.sat(p.own, 4, 1, false, 0)

	own = p.practice(p.own)
	want := []struct {
		name  string
		score any
	}{{p.names[1], float64(93)}, {p.names[0], float64(80)}, {p.names[2], nil}}
	for i, s := range own["subjects"].([]any) {
		if got := s.(map[string]any); got["subject"] != want[i].name || got["score"] != want[i].score {
			t.Errorf("subject %d is %v, want %v", i, got, want[i])
		}
	}
	// (92.5 + 80) / 2 = 86.25; the subject not practised is left out, never counted as nothing.
	if own["average"] != float64(86) {
		t.Errorf("the average of the subjects practised: %v", own["average"])
	}
}

func TestALearnerInASchoolKeepsTheirTermAverage(t *testing.T) {
	p := newPracticeWorld(t)
	p.tried(p.learner, p.first, 9, true, 0)
	if own := p.practice(p.learner); own != nil {
		t.Errorf("a school's learner reads their term's marks, not their practice: %v", own)
	}
}

// A learner with a school and subjects of their own reads their practice once they open their own study (audit A77).
func TestALearnersOwnStudyReadsTheirPracticeBesideTheirSchool(t *testing.T) {
	p := newPracticeWorld(t)
	school := p.w.School("Home School")
	p.exec(`INSERT INTO institutions_institutionmembership (user_id, institution_id, role, status, joined_at) VALUES ($1, $2, 'student', 'active', now())`, p.own, school)
	p.tried(p.own, p.first, 8, true, 2)
	home := func(work string) map[string]any {
		code, body := p.w.CallWithHeaders(p.own, http.MethodGet, pathHome, nil, map[string]string{"X-Maple-School": work})
		if code != http.StatusOK {
			t.Fatalf("home for %q = %d %v", work, code, body)
		}
		return body
	}
	for _, work := range []string{"", "school"} {
		if home(work)["practice"] != nil {
			t.Errorf("home for %q speaks of practice, not the term's marks", work)
		}
	}
	own, _ := home("personal")["practice"].(map[string]any)
	if own == nil || own["average"] != float64(80) {
		t.Errorf("own study = %v, want an average of 80", own)
	}
}

func TestPracticeKeepsALearningStreak(t *testing.T) {
	p := newPracticeWorld(t)
	streak := func() (float64, bool) {
		_, body := p.get(p.own)
		s := body["streak"].(map[string]any)
		return s["days"].(float64), s["today"].(bool)
	}
	// A paper opened and left with nothing answered is not learning.
	p.sat(p.own, 0, 0, false, 0)
	if days, _ := streak(); days != 0 {
		t.Errorf("opening a paper is no learning day: %v", days)
	}
	p.sat(p.own, 20, 2, true, 1)
	p.tried(p.own, p.first, 3, true, 0)
	if days, today := streak(); days != 2 || !today {
		t.Errorf("a paper yesterday and an exercise today are two days: %v %v", days, today)
	}
}
