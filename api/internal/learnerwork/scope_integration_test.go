package learnerwork

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
)

// titlesFor is what the learner's list holds for one of their kinds of work, "" for a request that names neither.
func (c workWorld) titlesFor(work string) []string {
	c.w.T.Helper()
	code, body := c.w.CallWithHeaders(c.learner, http.MethodGet, pathWork, nil, map[string]string{"X-Maple-School": work})
	if code != http.StatusOK {
		c.w.T.Fatalf("work for %q = %d %v", work, code, body)
	}
	out := []string{}
	for _, raw := range body["results"].([]any) {
		out = append(out, raw.(map[string]any)["title"].(string))
	}
	slices.Sort(out)
	return out
}

func TestSchoolWorkAndOwnStudyEachListTheirOwnWork(t *testing.T) {
	c := newWorkWorld(t)
	c.work("From the school", true, 1, true)
	tutor := c.w.Person("teacher", "", 0)
	space := c.scalar(`INSERT INTO teacher_class_spaces (teacher_id, title, join_code, personal) VALUES ($1, 'Evening tuition', $2, true) RETURNING id`, tutor, fmt.Sprintf("T%d", tutor))
	c.exec(`INSERT INTO teacher_class_space_members (space_id, student_id) VALUES ($1, $2)`, space, c.learner)
	own := c.work("From my own tutor", true, 1, false)
	c.exec(`UPDATE assessment_classes SET class_id = NULL, space_id = $2 WHERE assessment_id = $1`, own, space)
	c.w.T.Cleanup(func() {
		c.exec(`DELETE FROM assessment_classes WHERE space_id = $1`, space)
		c.exec(`DELETE FROM teacher_class_space_members WHERE space_id = $1`, space)
		c.exec(`DELETE FROM teacher_class_spaces WHERE id = $1`, space)
	})
	for work, want := range map[string][]string{
		"":         {"From my own tutor", "From the school"},
		"school":   {"From the school"},
		"personal": {"From my own tutor"},
	} {
		if got := c.titlesFor(work); !slices.Equal(got, want) {
			t.Errorf("work for %q = %v, want %v", work, got, want)
		}
	}
}
