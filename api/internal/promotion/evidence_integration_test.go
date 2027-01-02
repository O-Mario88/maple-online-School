package promotion

import (
	"context"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

type school struct {
	*testkit.World
	id, head, dos, teacher, outsider   int64
	s1, s2, year, term1, term2         int64
	english, maths, englishID, mathsID int64
	liam, mark, joy                    int64
}

func (s school) one(t *testing.T, sql string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := s.Pool.QueryRow(t.Context(), sql, args...).Scan(&id); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return id
}

func (s school) run(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := s.Pool.Exec(t.Context(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// newSchool is a school whose 2026 has two closed terms, and S1 with English and Mathematics. Liam averages 68, Mark
// 46, and Joy has no Mathematics mark.
func newSchool(t *testing.T) school {
	w := testkit.New(t)
	s := school{World: w, id: w.School("Promotion School")}
	s.head, s.dos = w.Person("institution", "headteacher", s.id), w.Person("institution", "dos", s.id)
	s.teacher, s.outsider = w.Person("teacher", "class_teacher", s.id), w.Person("institution", "headteacher", w.School("Other School"))
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM learner_year_moves WHERE school_id = $1`,
			`DELETE FROM promotion_reviews WHERE school_id = $1`,
			`DELETE FROM grading_subjectgrade WHERE assigned_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM grading_reportcard WHERE institution_id = $1`,
			`DELETE FROM classes_classenrollment WHERE enrolled_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM classes_class WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`,
		} {
			if _, err := w.Pool.Exec(context.Background(), q, s.id); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	stream := func(name, level string) int64 {
		return s.one(t, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, description, is_stream)
			SELECT $1, 'institution', true, now(), l.id, $2, $3, '', true FROM curriculum_classlevel l WHERE l.name = $4 RETURNING id`, name, s.id, s.teacher, level)
	}
	s.s1, s.s2 = stream("S1 East", "S1"), stream("S2 East", "S2")
	subject := func(name string) (int64, int64) {
		id := s.one(t, `SELECT s.id FROM curriculum_subject s WHERE s.name = $1 AND EXISTS (SELECT 1 FROM curriculum_subjectcombination x
			JOIN curriculum_classlevel l ON l.id = x.class_level_id WHERE x.subject_id = s.id AND l.name = 'S1') ORDER BY s.id LIMIT 1`, name)
		offered := s.one(t, `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id) VALUES (true, '', $1, $2) RETURNING id`, s.id, id)
		class := s.one(t, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, description, is_stream, institution_subject_id, stream_id)
			SELECT $1, 'institution', true, now(), class_level_id, institution_id, teacher_id, '', false, $2, id FROM classes_class WHERE id = $3 RETURNING id`, name+" S1 East", offered, s.s1)
		return class, id
	}
	s.english, s.englishID = subject("English")
	s.maths, s.mathsID = subject("Mathematics")
	s.year = s.one(t, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current) VALUES ($1, '2026', '2026-02-01', '2026-12-10', true) RETURNING id`, s.id)
	term := func(name, from, to string) int64 {
		return s.one(t, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id, academic_year_id, closed_at)
			VALUES ($1, $2, $3, false, $4, $5, '2026-12-12') RETURNING id`, name, from, to, s.id, s.year)
	}
	s.term1, s.term2 = term("Term 1", "2026-02-01", "2026-05-01"), term("Term 2", "2026-09-01", "2026-12-10")
	for who, name := range map[*int64]string{&s.liam: "Liam Okello", &s.mark: "Mark Okot", &s.joy: "Joy Namono"} {
		*who = w.Person("student", "student", s.id)
		s.run(t, `UPDATE accounts_user SET full_name = $2 WHERE id = $1`, *who, name)
		for _, c := range []int64{s.s1, s.english, s.maths} {
			w.Enrol(c, *who)
		}
		s.run(t, `UPDATE classes_classenrollment SET enrolled_at = '2026-02-02' WHERE student_id = $1`, *who)
	}
	s.give(t, s.liam, s.english, s.term1, 70)
	s.give(t, s.liam, s.maths, s.term1, 60)
	s.give(t, s.liam, s.english, s.term2, 80)
	s.give(t, s.liam, s.maths, s.term2, 62)
	s.give(t, s.mark, s.english, s.term2, 54)
	s.give(t, s.mark, s.maths, s.term2, 38)
	s.give(t, s.joy, s.english, s.term2, 71)
	return s
}

func (s school) give(t *testing.T, learner, class, term int64, mark float64) {
	t.Helper()
	s.run(t, `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, finalized_at)
		VALUES ($1, $2, $3, 0, $4, $4, now())`, learner, class, term, mark)
}

func (s school) scope() Scope {
	return Scope{School: s.id, Year: s.year, From: day("2026-02-01"), To: day("2026-12-11"), Learners: []int64{s.liam, s.mark, s.joy}, Compulsory: []int64{s.englishID, s.mathsID}}
}

func day(iso string) time.Time {
	d, err := time.Parse(time.DateOnly, iso)
	if err != nil {
		panic(err)
	}
	return d
}

func (s school) read(t *testing.T, scope Scope) map[int64]Evidence {
	t.Helper()
	out, err := Read(t.Context(), s.Pool, scope)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestTheYearsMarksAreReadAsTheReportCardsGiveThem(t *testing.T) {
	s := newSchool(t)
	got := s.read(t, s.scope())
	if a := got[s.liam].Average; a == nil || *a != 68 {
		t.Errorf("Liam's average is %v, want 68: the average of 65 and 71", a)
	}
	if r := Starting.Recommend(got[s.liam]); r != Promote {
		t.Errorf("Liam: %q, want promote", r)
	}
	if r := Starting.Recommend(got[s.mark]); r != Repeat {
		t.Errorf("Mark, at 46: %q, want repeat", r)
	}
	if below := Starting.Below(got[s.mark]); len(below) != 1 || below[0].Name != "Mathematics" {
		t.Errorf("Mark's weak subjects are %v, want Mathematics", below)
	}
	joy := got[s.joy]
	if joy.Compulsory[1].Name != "Mathematics" || joy.Compulsory[1].Mark != nil {
		t.Errorf("Joy's Mathematics is %+v, want no mark", joy.Compulsory[1])
	}
	if r := Starting.Recommend(joy); r != Insufficient {
		t.Errorf("Joy, with a subject not marked: %q, want insufficient", r)
	}
}

func TestAFamilyReadsOnlyReleasedTerms(t *testing.T) {
	s := newSchool(t)
	scope := s.scope()
	scope.Released = true
	if a := s.read(t, scope)[s.liam].Average; a != nil {
		t.Fatalf("before any report card is out the average is %v, want none", *a)
	}
	s.run(t, `INSERT INTO grading_reportcard (student_id, term_id, class_id, institution_id, is_published, published_at, generated_at) VALUES ($1, $2, $3, $4, true, now(), now())`, s.liam, s.term1, s.s1, s.id)
	if a := s.read(t, scope)[s.liam].Average; a == nil || *a != 65 {
		t.Errorf("with Term 1 out the average is %v, want 65", a)
	}
}

func TestOutcomesCountTheLatestEvidenceOfTheYear(t *testing.T) {
	s := newSchool(t)
	version := s.one(t, `SELECT id FROM curriculum_curriculumversion ORDER BY id LIMIT 1`)
	topic := s.one(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Promotion test topic', 1, id, $1 FROM curriculum_classlevel WHERE name = 'S1' RETURNING id`, s.mathsID)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM curriculum_topiccompetency WHERE topic_id = $1`, `DELETE FROM curriculum_topic WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, topic); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	ids := []int64{}
	for _, what := range []string{"Adds fractions", "Shares in a ratio", "Draws a line graph"} {
		ids = append(ids, s.one(t, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3) RETURNING id`, what, version, topic))
	}
	show := func(outcome int64, level, at string) {
		s.run(t, `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, recorded_at) VALUES ($1, $2, $3, 'assignment', $4, $5)`, s.liam, outcome, level, outcome*100+int64(len(level))+int64(at[5]), at)
	}
	show(ids[0], "further_practice", "2026-03-01")
	show(ids[0], "demonstrating", "2026-10-01")
	show(ids[1], "further_practice", "2026-10-02")
	show(ids[2], "demonstrating", "2025-10-01")
	e := s.read(t, s.scope())[s.liam]
	if e.Outcomes != (Count{Met: 1, Of: 2}) {
		t.Errorf("outcomes are %+v, want 1 of 2: last year's is not this year's", e.Outcomes)
	}
	if len(e.Critical) != 1 || e.Critical[0] != "Shares in a ratio" {
		t.Errorf("still to show: %v, want the one whose latest evidence needs practice", e.Critical)
	}
}

func TestWorkCountsWhenItWasTheirsAndDueInTheYear(t *testing.T) {
	s := newSchool(t)
	set := func(title, due string) int64 {
		id := s.one(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, due_at, created_by_id)
			VALUES ('assignment', 'teacher', 20, '2026-02-01', '', true, $1, $2, $3) RETURNING id`, title, due, s.teacher)
		s.run(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, s.maths)
		t.Cleanup(func() {
			for _, q := range []string{`DELETE FROM assessments_submission WHERE assessment_id = $1`, `DELETE FROM assessments_assessment WHERE id = $1`} {
				if _, err := s.Pool.Exec(context.Background(), q, id); err != nil {
					t.Errorf("cleanup: %v", err)
				}
			}
		})
		return id
	}
	done := set("Fractions", "2026-03-20")
	set("Ratios", "2026-10-20")
	set("Before they joined", "2026-02-01T10:00:00Z")
	set("Next year's", "2027-02-20")
	s.run(t, `INSERT INTO assessments_submission (status, submitted_at, answers_data, assessment_id, student_id) VALUES ('submitted', '2026-03-19', '{}', $1, $2)`, done, s.liam)
	if got := s.read(t, s.scope())[s.liam].Assessments; got != (Count{Met: 1, Of: 2}) {
		t.Errorf("assessments are %+v, want 1 of 2", got)
	}
}
