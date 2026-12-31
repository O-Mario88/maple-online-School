package course

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// The course page's squad card counts and pictures the squad's members. A classmate who has left the class is no
// longer one of them (academic workflow audit of 24 Dec 2026, F-58).
func TestTheCourseSquadLeavesOutAMemberWhoLeftTheClass(t *testing.T) {
	c := newCourseWorld(t)
	stays := c.w.Person("student", "student", 0)
	leaves := c.w.Person("student", "student", 0)
	squad := fmt.Sprintf("cohort-left-%d", c.class)
	c.exec(`INSERT INTO study_squads (slug, name, join_code, class_id) VALUES ($1, 'Cohort Study Squad', $1, $2)`, squad, c.class)
	t.Cleanup(func() {
		_, _ = c.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE slug = $1`, squad)
	})
	for i, mate := range []int64{stays, leaves} {
		c.w.Enrol(c.class, mate)
		c.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name, avatar_asset, sort_order)
			SELECT id, $2, 'mate' || $3::int, 'Mate', '/api/v1/site/assets/course/face-' || $3::int || '.png', $3::int
			FROM study_squads WHERE slug = $1`, squad, mate, i)
	}
	cohort := func() map[string]any {
		t.Helper()
		code, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class))
		if code != http.StatusOK {
			t.Fatalf("GET course = %d %v", code, body)
		}
		return body["cohort"].(map[string]any)
	}
	if got := cohort(); got["members"] != float64(2) || len(got["faces"].([]any)) != 2 {
		t.Fatalf("two classmates are in the squad: %v", got)
	}

	c.exec(`UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, c.class, leaves)

	got := cohort()
	faces := got["faces"].([]any)
	if got["members"] != float64(1) || len(faces) != 1 || faces[0] != "/api/v1/site/assets/course/face-0.png" {
		t.Errorf("the classmate who left is neither counted nor pictured: %v", got)
	}
}

// A learner their teacher took out of the class's squad cannot join it again by themselves.
func TestALearnerTakenOutOfTheSquadCannotJoinAgain(t *testing.T) {
	c := newCourseWorld(t)
	squad := fmt.Sprintf("cohort-out-%d", c.class)
	c.exec(`INSERT INTO study_squads (slug, name, join_code, class_id) VALUES ($1, 'Cohort Study Squad', $1, $2)`, squad, c.class)
	t.Cleanup(func() {
		_, _ = c.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE slug = $1`, squad)
	})
	join := fmt.Sprintf("/api/v1/learner/course/squad/?class=%d", c.class)
	if code, _ := c.w.Call(c.learner, http.MethodPost, join, nil); code != http.StatusOK {
		t.Fatalf("join squad = %d", code)
	}
	c.exec(`UPDATE study_squad_members SET removed_at = now(), removed_by = $2, removed_reason = 'Unkind messages'
		WHERE user_id = $1`, c.learner, c.teacher)

	code, body := c.w.Call(c.learner, http.MethodPost, join, nil)
	if code != http.StatusForbidden || body["code"] != "removed" {
		t.Errorf("joining again after being taken out: %d %v", code, body)
	}
	if _, course := c.get(c.learner, fmt.Sprintf("?class=%d", c.class)); course["cohort"].(map[string]any)["joined"] != false {
		t.Errorf("the course page no longer says they are in the squad: %v", course["cohort"])
	}
}

// A class's teacher may make several study squads and places the learners in them (Edwin, 24 December 2026: "class
// squad is created by the teacher"). The course page then shows the learner's own squad, and a learner in none of
// them does not let themselves into one.
func TestALearnerSeesTheirOwnSquadWhereTheTeacherMadeSeveral(t *testing.T) {
	c := newCourseWorld(t)
	first, second := fmt.Sprintf("groups-a-%d", c.class), fmt.Sprintf("groups-b-%d", c.class)
	for _, slug := range []string{first, second} {
		c.exec(`INSERT INTO study_squads (slug, name, class_id) VALUES ($1, 'Group', $2)`, slug, c.class)
	}
	t.Cleanup(func() {
		_, _ = c.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE class_id = $1`, c.class)
	})
	cohort := func() map[string]any {
		t.Helper()
		code, body := c.get(c.learner, fmt.Sprintf("?class=%d", c.class))
		if code != http.StatusOK {
			t.Fatalf("GET course = %d %v", code, body)
		}
		return body["cohort"].(map[string]any)
	}

	if got := cohort(); got["squad"] != nil || got["joined"] != false {
		t.Errorf("a learner placed in none of the class's squads is shown none: %v", got)
	}
	code, body := c.w.Call(c.learner, http.MethodPost, fmt.Sprintf("/api/v1/learner/course/squad/?class=%d", c.class), nil)
	if code != http.StatusConflict || body["code"] != "placed_by_teacher" {
		t.Errorf("joining where the teacher made several squads = %d %v, want 409 placed_by_teacher", code, body)
	}

	c.exec(`INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name)
		SELECT id, $2, 'u' || $2::bigint, 'Me' FROM study_squads WHERE slug = $1`, second, c.learner)
	if got := cohort(); got["squad"] != second || got["joined"] != true {
		t.Errorf("the learner's own squad is the one shown: %v, want %s", got, second)
	}
}

// A squad holds no more learners than its teacher set (Edwin's Study Squad Management specification, 24 Dec 2026),
// also when a learner joins by themselves. One who is already in it stays.
func TestALearnerCannotJoinASquadThatIsFull(t *testing.T) {
	c := newCourseWorld(t)
	squad := fmt.Sprintf("cohort-full-%d", c.class)
	c.exec(`INSERT INTO study_squads (slug, name, join_code, class_id, max_members) VALUES ($1, 'Cohort Study Squad', $1, $2, 2)`, squad, c.class)
	t.Cleanup(func() {
		_, _ = c.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE slug = $1`, squad)
	})
	join := fmt.Sprintf("/api/v1/learner/course/squad/?class=%d", c.class)
	mates := []int64{c.w.Person("student", "student", 0), c.w.Person("student", "student", 0)}
	for _, mate := range mates {
		c.w.Enrol(c.class, mate)
		if code, body := c.w.Call(mate, http.MethodPost, join, nil); code != http.StatusOK {
			t.Fatalf("join squad = %d %v", code, body)
		}
	}
	if code, body := c.w.Call(c.learner, http.MethodPost, join, nil); code != http.StatusConflict || body["code"] != "full" {
		t.Errorf("joining a full squad = %d %v, want 409", code, body)
	}
	if code, body := c.w.Call(mates[0], http.MethodPost, join, nil); code != http.StatusOK {
		t.Errorf("a member of the full squad joins again = %d %v, want 200", code, body)
	}
}

// Two learners asking for the last place at once: one gets it (audit S03). One who left by themselves may come back.
func TestTheLastPlaceInTheClassSquadGoesToOneLearner(t *testing.T) {
	c := newCourseWorld(t)
	mate := c.w.Person("student", "student", 0)
	c.w.Enrol(c.class, mate)
	c.exec(`INSERT INTO study_squads (slug, name, class_id, max_members) VALUES ($1, 'Pair', $2, 2)`, fmt.Sprintf("pair-%d", c.class), c.class)
	t.Cleanup(func() {
		_, _ = c.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE class_id = $1`, c.class)
	})
	first := c.w.Person("student", "student", 0)
	c.w.Enrol(c.class, first)
	join := fmt.Sprintf("/api/v1/learner/course/squad/?class=%d", c.class)
	if code, _ := c.w.Call(first, http.MethodPost, join, nil); code != http.StatusOK {
		t.Fatalf("the first learner = %d", code)
	}
	codes := make(chan int, 2)
	for _, who := range []int64{c.learner, mate} {
		go func() {
			code, _ := c.w.Call(who, http.MethodPost, join, nil)
			codes <- code
		}()
	}
	if a, b := <-codes, <-codes; a+b != http.StatusOK+http.StatusConflict {
		t.Errorf("two learners taking one place = %d and %d, want one in and one refused", a, b)
	}
	c.exec(`UPDATE study_squad_members SET removed_at = now(), removed_by = user_id, removed_reason = 'Left the squad' WHERE user_id = $1`, first)
	if code, _ := c.w.Call(first, http.MethodPost, join, nil); code != http.StatusOK {
		t.Errorf("coming back after leaving = %d", code)
	}
}
