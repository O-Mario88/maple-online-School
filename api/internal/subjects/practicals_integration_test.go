package subjects

import (
	"fmt"
	"net/http"
	"testing"
)

// boiling is a supervised practical on Fractions: why water boils sooner with a lid. Its procedure is the tasks,
// and the learner records observations, data, analysis and a conclusion.
func (aw activityWorld) boiling(publish bool) map[string]any {
	criterion := func(name string, outcome any) map[string]any {
		return map[string]any{"name": name, "competency_id": outcome, "evidence": "Their table and conclusion",
			"descriptors": map[string]string{"further_practice": "Records some readings", "developing": "Records every reading",
				"demonstrating": "Records every reading and explains the pattern"}}
	}
	return map[string]any{
		"kind": "practical", "title": "Boiling water with and without a lid", "framing": "Measure how a lid changes boiling time.",
		"class_level_id": aw.level, "subject_id": aw.maths,
		"practical": map[string]any{
			"objectives":  []string{"Measure the time water takes to boil", "Compare two methods fairly"},
			"preparation": "Fill both pans with 500 ml of water at room temperature.",
			"safety":      "Hold pans by the handle with a cloth. Keep the stove away from the table's edge.",
			"supervision": "supervised",
			"alternative": "A learner who cannot stand at the stove times and records while a partner pours.",
		},
		"tasks":     []string{"Heat the first pan without a lid", "Heat the second pan with a lid", "Record both times"},
		"materials": "Two pans, a lid, a stove, a stopwatch, a measuring jug", "minutes": 40,
		"evidence_kinds": []string{"observations", "data_calculations", "analysis", "conclusion"},
		"topic_ids":      []int64{aw.topics[0]}, "competency_ids": []int64{aw.outcomes[0]},
		"rubric": map[string]any{"objective": "Carries out a fair test and explains it",
			"criteria": []any{criterion("Records the readings", aw.outcomes[0]), criterion("Explains the result", nil)}},
		"publish": publish,
	}
}

func (aw activityWorld) subjectPracticals() []map[string]any {
	_, page := aw.get(aw.learner, fmt.Sprintf("class-%d/", aw.class))
	return list(page["practicals"])
}

func TestATeacherWritesAPracticalWithItsObjectivesSafetyAndProcedure(t *testing.T) {
	aw := newActivityWorld(t)

	code, body := aw.staff(aw.teacher2, http.MethodPost, "", aw.boiling(false))
	if code != http.StatusCreated || body["kind"] != "practical" || body["status"] != "draft" {
		t.Fatalf("create = %d %v", code, body)
	}
	brief, _ := body["practical"].(map[string]any)
	if objectives, _ := brief["objectives"].([]any); brief == nil || brief["supervision"] != "supervised" || len(objectives) != 2 || brief["safety"] == "" {
		t.Fatalf("the practical's brief = %v", body["practical"])
	}
	id := num(body["id"])

	refused := func(why string, change func(map[string]any)) {
		t.Helper()
		in := aw.boiling(true)
		change(in)
		if code, body := aw.staff(aw.teacher2, http.MethodPost, "", in); code != http.StatusBadRequest {
			t.Errorf("publishing a practical %s = %d %v", why, code, body)
		}
	}
	refused("without safety", func(in map[string]any) { in["practical"].(map[string]any)["safety"] = "" })
	refused("without an objective", func(in map[string]any) { in["practical"].(map[string]any)["objectives"] = []string{} })
	refused("without a procedure", func(in map[string]any) { in["tasks"] = []string{} })
	refused("without materials", func(in map[string]any) { in["materials"] = "" })
	refused("asking for a recommended solution", func(in map[string]any) {
		in["evidence_kinds"] = []string{"observations", "recommended_solution"}
	})
	refused("with an unknown supervision", func(in map[string]any) { in["practical"].(map[string]any)["supervision"] = "remote" })
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, "", map[string]any{"kind": "practical", "title": "No brief",
		"class_level_id": aw.level, "subject_id": aw.maths}); code != http.StatusBadRequest {
		t.Errorf("a practical without its brief = %d", code)
	}
	water := aw.water(false)
	water["practical"] = aw.boiling(false)["practical"]
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, "", water); code != http.StatusBadRequest {
		t.Errorf("an Activity of Integration with a practical's brief = %d", code)
	}

	if got := aw.subjectPracticals(); len(got) != 0 {
		t.Fatalf("a draft practical reached the learner: %v", got)
	}
	if code, body := aw.staff(aw.teacher2, http.MethodPut, fmt.Sprintf("%d/", id), aw.boiling(true)); code != http.StatusOK || body["status"] != "published" {
		t.Fatalf("publish = %d %v", code, body)
	}
	listed := aw.subjectPracticals()
	if len(listed) != 1 || num(listed[0]["id"]) != id || num(listed[0]["steps"]) != 3 {
		t.Fatalf("the subject's practicals = %v", listed)
	}
	if got := aw.subjectActivities(); len(got) != 0 {
		t.Fatalf("a practical is listed with Activities of Integration: %v", got)
	}
	_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil)
	activity, _ := view["activity"].(map[string]any)
	if seen, _ := activity["practical"].(map[string]any); seen == nil || seen["alternative"] == "" {
		t.Fatalf("the learner's practical = %v", activity)
	}
	if code, _ := aw.learnerCall(http.MethodGet, fmt.Sprintf("projects/%d/", id), nil); code != http.StatusNotFound {
		t.Errorf("opening a practical as a project = %d", code)
	}
}

// handIn records every kind of evidence on a practical and hands it in, and returns the waiting attempt.
func (aw activityWorld) handInPractical(t *testing.T, id int64) map[string]any {
	t.Helper()
	path := fmt.Sprintf("activities/%d/attempt/", id)
	text := func(s string) map[string]string { return map[string]string{"text": s} }
	record := map[string]any{"evidence": map[string]any{
		"observations": text("The lidded pan steamed first."), "data_calculations": text("No lid: 6 min 10 s. Lid: 4 min 40 s."),
		"analysis": text("The lid kept the heat in, so it took 90 s less."), "conclusion": text("A lid saves time and fuel."),
	}}
	if code, body := aw.learnerCall(http.MethodPut, path, record); code != http.StatusOK {
		t.Fatalf("recording = %d %v", code, body)
	}
	if code, body := aw.learnerCall(http.MethodPost, path+"submit/", nil); code != http.StatusOK {
		t.Fatalf("handing in = %d %v", code, body)
	}
	_, waiting := aw.staff(aw.teacher2, http.MethodGet, "attempts/", nil)
	rows := list(waiting["results"])
	if len(rows) != 1 {
		t.Fatalf("waiting = %v", waiting)
	}
	return rows[0]
}

func levelsFor(created map[string]any) []map[string]any {
	criteria := list(created["rubric"].(map[string]any)["criteria"])
	return []map[string]any{{"criterion_id": num(criteria[0]["id"]), "level": "demonstrating"},
		{"criterion_id": num(criteria[1]["id"]), "level": "developing"}}
}

func TestASupervisedPracticalIsVerifiedBeforeItCountsAsEvidence(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.boiling(true))
	id := num(created["id"])
	row := aw.handInPractical(t, id)
	if row["kind"] != "practical" {
		t.Fatalf("waiting work = %v", row)
	}
	attempt := num(row["id"])
	levels := levelsFor(created)
	assess := func(body map[string]any) (int, map[string]any) {
		return aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt), body)
	}
	if code, body := assess(map[string]any{"outcome": "assessed", "criteria": levels}); code != http.StatusBadRequest {
		t.Fatalf("assessing a supervised practical nobody verified = %d %v", code, body)
	}
	if code, _ := assess(map[string]any{"outcome": "assessed", "criteria": levels,
		"verification": map[string]any{"method": "video"}}); code != http.StatusBadRequest {
		t.Errorf("verifying a practical from a video = %d", code)
	}
	evidence := func() int64 {
		return aw.scalar(`SELECT count(*) FROM competency_evidence WHERE learner_id = $1 AND source_kind = 'practical'`, aw.learner)
	}
	if n := evidence(); n != 0 {
		t.Fatalf("unverified work recorded %d evidence", n)
	}

	code, assessed := assess(map[string]any{"outcome": "assessed", "feedback": "A fair test.", "criteria": levels,
		"verification": map[string]any{"method": "in_person", "alternative_used": true, "note": "Watched both pans; a partner poured."}})
	if code != http.StatusCreated || assessed["status"] != "assessed" {
		t.Fatalf("assess = %d %v", code, assessed)
	}
	if n := evidence(); n != 1 {
		t.Fatalf("practical evidence = %d, want 1", n)
	}

	_, view := aw.learnerCall(http.MethodGet, fmt.Sprintf("activities/%d/", id), nil)
	work, _ := view["attempt"].(map[string]any)
	verified, _ := work["verification"].(map[string]any)
	if verified == nil || verified["method"] != "in_person" || verified["alternative_used"] != true || verified["verified_by"] == "" {
		t.Fatalf("the learner's verified work = %v", work)
	}
	_, staffView := aw.staff(aw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/", attempt), nil)
	if seen, _ := staffView["verification"].(map[string]any); seen == nil || seen["note"] != "Watched both pans; a partner poured." {
		t.Fatalf("the teacher's view of the verification = %v", staffView)
	}
}

func TestOnlyAPracticalCarriesAVerification(t *testing.T) {
	aw := newActivityWorld(t)
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", aw.water(true))
	path := fmt.Sprintf("activities/%d/attempt/", num(created["id"]))
	aw.learnerCall(http.MethodPut, path, map[string]any{"evidence": map[string]any{
		"data_calculations": map[string]string{"text": "15 litres each"}, "recommended_solution": map[string]string{"text": "By people"}}})
	aw.learnerCall(http.MethodPost, path+"submit/", nil)
	_, waiting := aw.staff(aw.teacher2, http.MethodGet, "attempts/", nil)
	rows := list(waiting["results"])
	if len(rows) != 1 || rows[0]["kind"] != "integration" {
		t.Fatalf("waiting = %v", waiting)
	}
	if code, _ := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(rows[0]["id"])),
		map[string]any{"outcome": "assessed", "criteria": levelsFor(created), "verification": map[string]any{"method": "in_person"}}); code != http.StatusBadRequest {
		t.Errorf("verifying an Activity of Integration = %d", code)
	}
}

func TestAnIndependentPracticalNeedsNoVerification(t *testing.T) {
	aw := newActivityWorld(t)
	in := aw.boiling(true)
	in["practical"].(map[string]any)["supervision"] = "independent"
	_, created := aw.staff(aw.teacher2, http.MethodPost, "", in)
	row := aw.handInPractical(t, num(created["id"]))
	if code, body := aw.staff(aw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", num(row["id"])),
		map[string]any{"outcome": "assessed", "criteria": levelsFor(created)}); code != http.StatusCreated {
		t.Fatalf("assessing an independent practical = %d %v", code, body)
	}
}
