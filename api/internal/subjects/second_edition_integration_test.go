package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// secondEdition retires the class's curriculum version and puts a newer one in use, with one topic and outcome.
func (aw activityWorld) secondEdition(t *testing.T) (version, topic, outcome int64) {
	t.Helper()
	version = aw.scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, track_id, education_level_id, status)
		SELECT version_label || '-2', false, track_id, education_level_id, 'active' FROM curriculum_curriculumversion WHERE id = $1 RETURNING id`, aw.version)
	topic = aw.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, version_id, code)
		VALUES ('Fractions in the second edition', 9, $1, $2, $3, $4) RETURNING id`, aw.level, aw.maths, version, fmt.Sprintf("second-%d", version))
	outcome = aw.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Shares a quantity by a rule it explains', 'F2-2', $1, $2) RETURNING id`, version, topic)
	aw.exec(`UPDATE curriculum_curriculumversion SET status = 'archived' WHERE id = $1`, aw.version)
	t.Cleanup(func() {
		for _, q := range []string{
			`WITH gone AS (DELETE FROM learning_activities WHERE curriculum_version_id = $1 RETURNING rubric_id)
				DELETE FROM assessment_rubrics WHERE id IN (SELECT rubric_id FROM gone)`,
			`DELETE FROM exercises WHERE curriculum_version_id = $1`,
			`DELETE FROM curriculum_topiccompetency WHERE curriculum_version_id = $1`,
			`DELETE FROM curriculum_topic WHERE version_id = $1`,
			`DELETE FROM curriculum_curriculumversion WHERE id = $1`,
		} {
			if _, err := aw.w.Pool.Exec(context.Background(), q, version); err != nil {
				t.Errorf("clean up the second edition: %v", err)
			}
		}
	})
	return version, topic, outcome
}

// The audit's C02: the syllabus is replaced while a learner is working. Their work keeps the rubric and outcome it
// started with, through marking. New work is tied to the new edition only.
func TestASecondEditionOfTheSyllabusLeavesStartedWorkAsItWas(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	id := num(created["id"])
	path := fmt.Sprintf("activities/%d/attempt/", id)
	work := map[string]any{"evidence": map[string]any{
		"data_calculations": map[string]string{"text": "15 litres each"}, "recommended_solution": map[string]string{"text": "By people"}}}
	if code, body := aw.learnerCall(http.MethodPut, path, work); code != http.StatusOK {
		t.Fatalf("start = %d %v", code, body)
	}

	version, topic, outcome := aw.secondEdition(t)

	if code, body := aw.learnerCall(http.MethodPost, path+"submit/", nil); code != http.StatusOK {
		t.Fatalf("handing in under the edition it started with = %d %v", code, body)
	}
	attempt := aw.scalar(`SELECT id FROM activity_attempts WHERE activity_id = $1 AND learner_id = $2`, id, aw.learner)
	_, seen := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("%d/", id), nil)
	criteria := list(seen["rubric"].(map[string]any)["criteria"])
	if len(criteria) != 2 || criteria[0]["name"] != "Compares fractions" || num(criteria[0]["competency_id"]) != aw.outcomes[0] {
		t.Fatalf("the rubric it is marked with = %v", criteria)
	}
	code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), map[string]any{
		"outcome": "assessed", "feedback": "Fair.", "criteria": []map[string]any{
			{"criterion_id": num(criteria[0]["id"]), "level": "demonstrating", "marks": 8}, {"criterion_id": num(criteria[1]["id"]), "level": "developing"}}})
	if code != http.StatusCreated {
		t.Fatalf("assess = %d %v", code, body)
	}
	if got := aw.scalar(`SELECT competency_id FROM competency_evidence WHERE learner_id = $1 AND superseded_at IS NULL`, aw.learner); got != aw.outcomes[0] {
		t.Errorf("the level counts for outcome %d, want the one it was set for, %d", got, aw.outcomes[0])
	}

	// New work: the retired outcome is refused, the new edition's is taken, and the work is kept on the new edition.
	retired := aw.water(true)
	retired["element_ids"] = []int64{}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "", retired); code != http.StatusBadRequest {
		t.Errorf("new work on the retired edition = %d %v", code, body)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPost, "exercises/", aw.fractions(false)); code != http.StatusBadRequest {
		t.Errorf("a new exercise on the retired edition = %d %v", code, body)
	}
	fresh := aw.water(true)
	fresh["element_ids"], fresh["topic_ids"], fresh["competency_ids"] = []int64{}, []int64{topic}, []int64{outcome}
	fresh["rubric"].(map[string]any)["criteria"].([]any)[0].(map[string]any)["competency_id"] = outcome
	code, body = aw.staff(aw.teacher2, http.MethodPost, "", fresh)
	if code != http.StatusCreated {
		t.Fatalf("new work on the new edition = %d %v", code, body)
	}
	if got := aw.scalar(`SELECT curriculum_version_id FROM learning_activities WHERE id = $1`, num(body["id"])); got != version {
		t.Errorf("new work is kept on edition %d, want %d", got, version)
	}
}
