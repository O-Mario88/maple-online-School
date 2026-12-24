package classsquads

import (
	"context"
	"net/http"
	"testing"
)

// Edwin, 24 December 2026: "they should belong to a class and discover squad should only show study squads for the
// class the learner is in. if a learner is in S3 the discover squads will only show study squads of S3 not any other
// class". A learner reads, beside their own squads, the squads of the classes they have a place in today: each one's
// name, level, subject and size, and whether it is theirs. Never who is in a squad that is not theirs.
func TestALearnerDiscoversOnlyTheSquadsOfTheirClasses(t *testing.T) {
	m := newMakingWorld(t)
	ctx := context.Background()
	_, mine := m.make(m.teacher, map[string]any{"class_id": m.class, "name": "Profit and loss", "learner_ids": []int64{m.amina, m.joel}})
	_, theirs := m.make(m.teacher, map[string]any{"class_id": m.class, "name": "Linear equations", "learner_ids": []int64{m.ruth}})
	if mine["slug"] == nil || theirs["slug"] == nil {
		t.Fatalf("the two squads were not made: %v %v", mine, theirs)
	}
	// A squad of another class of the same school, which Amina is not in.
	other := m.w.Class(m.school, m.teacher)
	var elsewhere string
	if err := m.w.Pool.QueryRow(ctx, `INSERT INTO study_squads (slug, name, class_id) VALUES ('test-other-' || $1::bigint, 'Another class', $1)
		RETURNING slug`, other).Scan(&elsewhere); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = m.w.Pool.Exec(context.Background(), `DELETE FROM study_squads WHERE slug = $1`, elsewhere)
	})

	discover := func(learner int64) map[string]map[string]any {
		t.Helper()
		code, body := m.w.Call(learner, http.MethodGet, "/api/v1/learner/squads/", nil)
		list, ok := body["discover"].([]any)
		if code != http.StatusOK || !ok {
			t.Fatalf("the learner's squads = %d, discover %v", code, body["discover"])
		}
		out := map[string]map[string]any{}
		for _, one := range list {
			row := one.(map[string]any)
			out[row["id"].(string)] = row
		}
		return out
	}

	got := discover(m.amina)
	if len(got) != 3 {
		t.Fatalf("Amina discovers %d squads, want the three of her class: %v", len(got), got)
	}
	if _, listed := got[elsewhere]; listed {
		t.Errorf("a squad of a class Amina is not in is listed: %v", got[elsewhere])
	}
	if r := got[mine["slug"].(string)]; r == nil || r["name"] != "Profit and loss" || r["subject"] != m.subject || r["mine"] != true || r["members"] != float64(2) {
		t.Errorf("her own squad = %v, want its name, the class's subject %q, two members and that it is hers", r, m.subject)
	}
	r := got[theirs["slug"].(string)]
	if r == nil || r["name"] != "Linear equations" || r["mine"] != false || r["members"] != float64(1) {
		t.Errorf("the class's other squad = %v, want its name, one member and that it is not hers", r)
	}
	// A squad that is not hers says its size and nothing of who is in it.
	for key := range r {
		switch key {
		case "id", "name", "level", "subject", "icon", "members", "mine":
		default:
			t.Errorf("a squad that is not hers carries %q: %v", key, r[key])
		}
	}
	if r := got[m.slug]; r == nil || r["mine"] != false || r["members"] != float64(0) {
		t.Errorf("the class's empty squad = %v", r)
	}

	// A learner of the school with no place in the class discovers nothing, and neither does one who has left it.
	if got := discover(m.outsider); len(got) != 0 {
		t.Errorf("a learner outside the class discovers %v", got)
	}
	if _, err := m.w.Pool.Exec(ctx, `UPDATE classes_classenrollment SET status = 'withdrawn' WHERE enrolled_class_id = $1 AND student_id = $2`, m.class, m.joel); err != nil {
		t.Fatal(err)
	}
	if got := discover(m.joel); len(got) != 0 {
		t.Errorf("a learner who left the class discovers %v", got)
	}
}
