package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// CBC-09 (docs/curriculum-cbc-tests.md; specification §65): when a level's curriculum moves to a newer
// version, the work a learner did and the evidence a teacher recorded under the old one stay as they were,
// still naming the version and outcome they were made under, and the learner still reads them.
func TestANewCurriculumVersionKeepsTheRecordsMadeUnderTheOldOne(t *testing.T) {
	aw := newActivityWorld(t)
	activity := aw.doWater(t, "developing", "A fair start.")
	evidence := func() string {
		var out string
		err := aw.w.Pool.QueryRow(context.Background(), `SELECT string_agg(e.competency_id || ':' || e.level || ':' || c.curriculum_version_id,
			',' ORDER BY e.id) FROM competency_evidence e JOIN curriculum_topiccompetency c ON c.id = e.competency_id
			WHERE e.learner_id = $1`, aw.learner).Scan(&out)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	before := evidence()
	if before != fmt.Sprintf("%d:developing:%d", aw.outcomes[0], aw.version) {
		t.Fatalf("evidence before the change = %q", before)
	}

	education := aw.scalar(`SELECT level_id FROM curriculum_classlevel WHERE id = $1`, aw.level)
	newer := aw.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, track_id, education_level_id, status)
		VALUES ($1, false, $2, $3, 'active') RETURNING id`, fmt.Sprintf("aoi-%d-next", aw.learner), aw.track, education)
	t.Cleanup(func() {
		_, _ = aw.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_curriculumversion WHERE id = $1`, newer)
	})
	aw.exec(`UPDATE curriculum_curriculumversion SET status = 'archived' WHERE id = $1`, aw.version)

	if after := evidence(); after != before {
		t.Errorf("evidence after the change = %q, want %q", after, before)
	}
	if v := aw.scalar(`SELECT curriculum_version_id FROM learning_activities WHERE id = $1`, activity); v != aw.version {
		t.Errorf("the activity now names version %d, want %d", v, aw.version)
	}
	code, page := aw.portfolio(aw.learner)
	if code != http.StatusOK {
		t.Fatalf("portfolio = %d %v", code, page)
	}
	var work map[string]any
	for _, e := range list(page["entries"]) {
		if e["kind"] == "integration" && num(e["id"]) == activity {
			work = e
		}
	}
	if work == nil || work["status"] != "assessed" || work["feedback"] != "A fair start." {
		t.Fatalf("the learner's assessed work after the change = %v", page["entries"])
	}
	if outcomes := list(work["outcomes"]); len(outcomes) != 1 || outcomes[0]["code"] != "F2" || outcomes[0]["level"] != "developing" {
		t.Errorf("the work's outcomes after the change = %v", outcomes)
	}
}
