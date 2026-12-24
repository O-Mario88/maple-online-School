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
