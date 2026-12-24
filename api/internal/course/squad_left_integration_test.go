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
