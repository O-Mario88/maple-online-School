package netfeed

import (
	"errors"
	"testing"
	"time"
)

// A P5 learner at school 1 (class 10, level 5), a teacher of that class, a P6 teacher at school 2, a school
// leader, and a parent.
var (
	learner    = Viewer{ID: 1, Role: "student", Learns: []Place{{Class: 10, School: 1, Level: 5}}}
	p5Teacher  = Viewer{ID: 2, Role: "teacher", Teaches: []Place{{Class: 10, School: 1, Level: 5}}, Staff: []int64{1}}
	p6Teacher  = Viewer{ID: 3, Role: "teacher", Teaches: []Place{{Class: 20, School: 2, Level: 6}}, Staff: []int64{2}}
	leader     = Viewer{ID: 4, Role: "teacher", Staff: []int64{1}, Leads: []int64{1}}
	parent     = Viewer{ID: 5, Role: "parent"}
	futureDue  = time.Now().Add(time.Hour)
	pastDue    = time.Now().Add(-time.Hour)
	p5Question = Post{Author: 2, Kind: "question", Scope: "maple_level", Level: 5, AnswersVisible: "after_answer"}
)

func TestWhoMayPostWhere(t *testing.T) {
	cases := []struct {
		name   string
		v      Viewer
		in     Draft
		status string
	}{
		{"a teacher asks their own class", p5Teacher, Draft{Kind: "question", Scope: "class", Class: 10}, statusPublished},
		{"a teacher asks every P5 learner on Maple", p5Teacher, Draft{Kind: "question", Scope: "maple_level", Level: 5}, statusPublished},
		{"a teacher asks P5 at their school", p5Teacher, Draft{Kind: "project", Scope: "school_level", School: 1, Level: 5}, statusPublished},
		{"a teacher shares an idea with teachers", p6Teacher, Draft{Kind: "idea", Scope: "teachers"}, statusPublished},
		{"a leader speaks to any level at their school", leader, Draft{Kind: "post", Scope: "school_level", School: 1, Level: 6}, statusPublished},
		{"a learner's post waits for a moderator", learner, Draft{Kind: "post", Scope: "school_level", School: 1, Level: 5}, statusPending},
		{"a learner asks their class", learner, Draft{Kind: "question", Scope: "class", Class: 10}, statusPending},
		{"a verified school posts officially", leader, Draft{Kind: "event", Scope: "public", AsSchool: 1}, statusPublished},
	}
	for _, c := range cases {
		status, err := CanPost(c.v, c.in, true)
		if err != nil || status != c.status {
			t.Errorf("%s: %q, %v", c.name, status, err)
		}
	}
}

func TestNoOneReachesBeyondTheirPlace(t *testing.T) {
	cases := []struct {
		name string
		v    Viewer
		in   Draft
	}{
		{"a teacher can't ask a class they don't teach", p6Teacher, Draft{Kind: "question", Scope: "class", Class: 10}},
		{"a P6 teacher can't reach P5 learners", p6Teacher, Draft{Kind: "question", Scope: "maple_level", Level: 5}},
		{"a teacher can't reach a level at another school", p5Teacher, Draft{Kind: "question", Scope: "school_level", School: 2, Level: 5}},
		{"a learner can't post to another level", learner, Draft{Kind: "post", Scope: "maple_level", Level: 6}},
		{"a learner can't post to the teachers", learner, Draft{Kind: "post", Scope: "teachers"}},
		{"a learner can't set a project", learner, Draft{Kind: "project", Scope: "class", Class: 10}},
		{"a learner can't post publicly", learner, Draft{Kind: "post", Scope: "public"}},
		{"a teacher can't post publicly as themselves", p5Teacher, Draft{Kind: "post", Scope: "public"}},
		{"a parent can't post", parent, Draft{Kind: "post", Scope: "teachers"}},
		{"only a school's leaders post for it", p6Teacher, Draft{Kind: "post", Scope: "public", AsSchool: 1}},
		{"a school posts only publicly", leader, Draft{Kind: "post", Scope: "teachers", AsSchool: 1}},
	}
	for _, c := range cases {
		if _, err := CanPost(c.v, c.in, true); !errors.Is(err, ErrForbidden) {
			t.Errorf("%s: %v", c.name, err)
		}
	}
	if _, err := CanPost(leader, Draft{Kind: "post", Scope: "public", AsSchool: 1}, false); !errors.Is(err, ErrForbidden) {
		t.Errorf("an unverified school can't post officially: %v", err)
	}
}

func TestOnlyLearnersAnswerOpenQuestions(t *testing.T) {
	open := p5Question
	open.Due = &futureDue
	if err := CanAnswer(learner, open, time.Now()); err != nil {
		t.Errorf("a learner answers an open question: %v", err)
	}
	if err := CanAnswer(p5Teacher, open, time.Now()); !errors.Is(err, ErrForbidden) {
		t.Errorf("teachers don't answer their learners' questions: %v", err)
	}
	closed := p5Question
	closed.Due = &pastDue
	if err := CanAnswer(learner, closed, time.Now()); !errors.Is(err, ErrClosed) {
		t.Errorf("a question past its due time is closed: %v", err)
	}
	post := p5Question
	post.Kind = "post"
	if err := CanAnswer(learner, post, time.Now()); !errors.Is(err, ErrForbidden) {
		t.Errorf("only questions take answers: %v", err)
	}
}

func TestWhoSeesTheAnswers(t *testing.T) {
	q := p5Question
	if got := AnswersShown(p5Teacher, q, false); got != ShowAll {
		t.Errorf("the teacher who asked sees every answer: %v", got)
	}
	if got := AnswersShown(learner, q, false); got != ShowNone {
		t.Errorf("others' answers stay hidden until the learner answers: %v", got)
	}
	if got := AnswersShown(learner, q, true); got != ShowAll {
		t.Errorf("after answering, the learner sees the others: %v", got)
	}
	q.AnswersVisible = "teacher_only"
	if got := AnswersShown(learner, q, true); got != ShowOwn {
		t.Errorf("a teacher-only question shows a learner just their own: %v", got)
	}
	q.AnswersVisible = "open"
	if got := AnswersShown(learner, q, false); got != ShowAll {
		t.Errorf("an open question shows every answer: %v", got)
	}
}

func TestTheFeedAsksForTheViewersOwnPlaces(t *testing.T) {
	p := FeedParams(learner)
	if len(p.LearnerSchoolLevels) != 1 || p.LearnerSchoolLevels[0] != "1:5" || len(p.LearnerLevels) != 1 || p.LearnerLevels[0] != 5 || p.IsTeacher {
		t.Errorf("a learner's feed is their level at their school: %+v", p)
	}
	if q := FeedParams(p5Teacher); !q.IsTeacher || len(q.TeachLevels) != 1 || q.TeachLevels[0] != 5 || len(q.LearnerLevels) != 0 {
		t.Errorf("a teacher's feed is the levels they teach: %+v", q)
	}
}
