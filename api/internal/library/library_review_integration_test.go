package library

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
)

const reviewsURL = "/api/v1/library/reviews/"

// allChecks is every check a reviewer confirms before approving (§46).
var allChecks = []string{"classification", "class_subject", "topic_outcomes", "correctness", "competency_approach",
	"assessment", "copyright", "accessibility", "age"}

// curriculumShelf adds an S1 Biology topic with an outcome and an S1 Chemistry topic, removed afterwards.
type curriculumShelf struct {
	shelf
	dos, chemistry, cells, matter, outcome, otherOutcome int64
}

func newCurriculumShelf(t *testing.T) curriculumShelf {
	t.Helper()
	s := curriculumShelf{shelf: newShelf(t)}
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		var id int64
		if err := s.w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	s.dos = s.w.Person("teacher", "dos", s.school)
	s.chemistry = scalar(`SELECT s.id FROM curriculum_subjectcombination sc JOIN curriculum_subject s ON s.id = sc.subject_id
		WHERE sc.class_level_id = $1 AND s.code = 'CHE'`, s.s1)
	s.cells = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Cells (library review test)', 950, $1, $2) RETURNING id`, s.s1, s.biology)
	s.matter = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Matter (library review test)', 951, $1, $2) RETURNING id`, s.s1, s.chemistry)
	// On the version the server reviews against (ClassLevelVersion), not merely the newest: other packages' tests
	// add versions to the level while this one runs.
	outcome := `INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		SELECT $2, '', v.id, t.id FROM curriculum_topic t JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
		JOIN curriculum_curriculumversion v ON v.education_level_id = cl.level_id AND v.status IN ('approved', 'active')
		WHERE t.id = $1 ORDER BY (v.status = 'active') DESC, v.is_active DESC, v.id DESC LIMIT 1 RETURNING id`
	s.outcome = scalar(outcome, s.cells, "Describes the parts of a cell (library review test)")
	s.otherOutcome = scalar(outcome, s.matter, "Describes the states of matter (library review test)")
	t.Cleanup(func() {
		topics := []int64{s.cells, s.matter}
		for _, q := range []string{
			`DELETE FROM resources_contentauditlog WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE topic_id = ANY($1))`,
			`DELETE FROM resources_contentitem WHERE topic_id = ANY($1)`,
			`DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`,
			`DELETE FROM curriculum_topic WHERE id = ANY($1)`,
		} {
			if _, err := s.w.Pool.Exec(ctx, q, topics); err != nil {
				t.Errorf("the test's topics outlive it: %v", err)
			}
		}
	})
	return s
}

func (s curriculumShelf) schoolItem(title string, extra map[string]any) map[string]any {
	body := map[string]any{"title": title, "content_type": "notes", "external_url": "https://example.org/" + strings.ReplaceAll(title, " ", "-"),
		"visibility_scope": "institution", "owner_institution": s.school}
	for k, v := range extra {
		body[k] = v
	}
	return body
}

func (s curriculumShelf) cellsPlacement() map[string]any {
	return map[string]any{"class_level": s.s1, "subject": s.biology, "topic": s.cells, "outcomes": []int64{s.outcome}}
}

func (s curriculumShelf) decide(user int64, item string, body map[string]any) (int, map[string]any) {
	return s.w.Call(user, http.MethodPost, itemsURL+item+"/moderate/", body)
}

func (s curriculumShelf) setReview(user int64, on bool) int {
	code, _ := s.w.Call(user, http.MethodPut, fmt.Sprintf("/api/v1/library/schools/%d/review/", s.school), map[string]any{"required": on})
	return code
}

func (s curriculumShelf) queue(t *testing.T, user int64) []string {
	t.Helper()
	code, res := s.w.Call(user, http.MethodGet, reviewsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("review queue: %d %v", code, res)
	}
	var out []string
	items, _ := res["items"].([]any)
	for _, i := range items {
		out = append(out, i.(map[string]any)["id"].(string))
	}
	return out
}

func TestItemsBeyondTheirAuthorArePlacedOnTheCurriculum(t *testing.T) {
	s := newCurriculumShelf(t)
	refused := []struct {
		name string
		body map[string]any
		want string
	}{
		{"no place", map[string]any{}, "Place it on the curriculum"},
		{"no topic", map[string]any{"class_level": s.s1, "subject": s.biology}, "Choose one of the class's topics"},
		{"no outcome of a topic that has them", map[string]any{"class_level": s.s1, "subject": s.biology, "topic": s.cells}, "Choose the learning outcomes"},
		{"another topic's outcome", map[string]any{"class_level": s.s1, "subject": s.biology, "topic": s.cells, "outcomes": []int64{s.otherOutcome}}, "Choose the learning outcomes"},
		{"another subject's topic", map[string]any{"class_level": s.s1, "subject": s.biology, "topic": s.matter}, "Choose one of the class's topics"},
		{"both a topic and a supplementary topic", map[string]any{"class_level": s.s1, "subject": s.biology, "topic": s.cells, "outcomes": []int64{s.outcome}, "supplementary_topic": "Extra"}, "either"},
		{"a long supplementary topic", map[string]any{"class_level": s.s1, "subject": s.biology, "supplementary_topic": strings.Repeat("a", 121)}, "120 characters"},
		{"outcomes without a topic", map[string]any{"class_level": s.s1, "subject": s.biology, "supplementary_topic": "Extra", "outcomes": []int64{s.outcome}}, "Choose the learning outcomes"},
		{"a subject the class doesn't take", map[string]any{"class_level": s.s1, "subject": int64(9_000_000_000), "supplementary_topic": "Extra"}, "subject"},
	}
	for _, c := range refused {
		code, res := s.w.Call(s.teacher, http.MethodPost, itemsURL, s.schoolItem("Refused "+c.name, c.body))
		if msg, _ := res["detail"].(string); code != http.StatusBadRequest || !strings.Contains(msg, c.want) {
			t.Errorf("%s: %d %v", c.name, code, res)
		}
	}

	official := s.add(t, s.teacher, s.schoolItem("Cell structure notes", s.cellsPlacement()))
	outcomes, _ := official["outcomes"].([]any)
	if len(outcomes) != 1 || official["topic"] != float64(s.cells) || official["curriculum_version"] == "" || official["supplementary_topic"] != "" {
		t.Errorf("an item placed on an official topic: %v", official)
	}
	if official["review_status"] != "published" || official["approved"] != false {
		t.Errorf("a school that does not review publishes, never approved: %v", official)
	}
	extra := s.add(t, s.teacher, s.schoolItem("Microscopes at home", map[string]any{"class_level": s.s1, "subject": s.biology, "supplementary_topic": "  Using a microscope  "}))
	if extra["supplementary_topic"] != "Using a microscope" || extra["topic"] != nil {
		t.Errorf("a supplementary topic is kept apart from official ones: %v", extra)
	}
	draft := s.add(t, s.teacher, map[string]any{"title": "Ideas for next term", "content_type": "notes", "external_url": "https://example.org/ideas"})
	if draft["review_status"] != "draft" {
		t.Errorf("an item kept to its author is a draft: %v", draft)
	}
	code, res := s.w.Call(s.teacher, http.MethodPatch, itemsURL+idOf(official)+"/", map[string]any{"topic": nil, "outcomes": []int64{}})
	if code != http.StatusBadRequest {
		t.Errorf("an edit cannot take a school item off the curriculum: %d %v", code, res)
	}
}

// reviewedLibraries is the schools whose library reviews what user adds to it.
func (s curriculumShelf) reviewedLibraries(t *testing.T, user int64) []int64 {
	t.Helper()
	code, res := s.w.Call(user, http.MethodGet, reviewsURL, nil)
	if code != http.StatusOK {
		t.Fatalf("review queue: %d %v", code, res)
	}
	raw, ok := res["reviewed_libraries"].([]any)
	if !ok {
		t.Fatalf("reviewed_libraries missing: %v", res)
	}
	out := make([]int64, 0, len(raw))
	for _, id := range raw {
		out = append(out, int64(id.(float64)))
	}
	return out
}

func TestASchoolReviewsItsLibraryWhenItChooses(t *testing.T) {
	s := newCurriculumShelf(t)
	code, res := s.w.Call(s.head, http.MethodGet, reviewsURL, nil)
	schools, _ := res["schools"].([]any)
	if code != http.StatusOK || len(schools) != 1 || schools[0].(map[string]any)["required"] != false {
		t.Fatalf("the headteacher reviews for their school, off until they choose: %d %v", code, res)
	}
	if got := s.reviewedLibraries(t, s.teacher); len(got) != 0 {
		t.Errorf("until the school chooses, a teacher's items publish straight away: %v", got)
	}
	if code := s.setReview(s.teacher, true); code != http.StatusForbidden {
		t.Errorf("a teacher does not decide the school's review: %d", code)
	}
	if code := s.setReview(s.head, true); code != http.StatusOK {
		t.Fatalf("the headteacher turns review on: %d", code)
	}
	if got := s.reviewedLibraries(t, s.teacher); !slices.Equal(got, []int64{s.school}) {
		t.Errorf("a teacher is told their school's library is reviewed, before they add to it: %v", got)
	}
	if got := s.reviewedLibraries(t, s.head); len(got) != 0 {
		t.Errorf("the headteacher's own items still publish straight away: %v", got)
	}

	item := s.add(t, s.teacher, s.schoolItem("Cell structure notes", s.cellsPlacement()))
	id := idOf(item)
	if item["review_status"] != "submitted" || item["publication_status"] != "under_review" {
		t.Fatalf("a teacher's school item waits for review: %v", item)
	}
	if _, page := s.w.Call(s.student, http.MethodGet, itemsURL, nil); slices.Contains(ids(page), id) {
		t.Error("learners do not see an item waiting for review")
	}
	if got := s.queue(t, s.dos); !slices.Contains(got, id) {
		t.Errorf("the director of studies reviews it: %v", got)
	}
	if got := s.queue(t, s.teacher); len(got) != 0 {
		t.Errorf("a teacher reviews nothing: %v", got)
	}
	for name, user := range map[string]int64{"a colleague": s.colleague, "an administrator": s.admin, "another school": s.outsider} {
		if code, _ := s.decide(user, id, map[string]any{"decision": "approve", "checks": allChecks}); code != http.StatusForbidden && code != http.StatusNotFound {
			t.Errorf("%s does not review the school's library: %d", name, code)
		}
	}
	if code, res := s.decide(s.head, id, map[string]any{"decision": "approve", "checks": allChecks[:3]}); code != http.StatusBadRequest {
		t.Errorf("approving needs every check: %d %v", code, res)
	}
	if code, res := s.decide(s.head, id, map[string]any{"decision": "request_changes", "checks": []string{"copyright"}}); code != http.StatusBadRequest {
		t.Errorf("asking for changes needs a note: %d %v", code, res)
	}
	code, res = s.decide(s.head, id, map[string]any{"decision": "request_changes", "checks": []string{"copyright"}, "note": "Add the textbook's page numbers."})
	review, _ := res["review"].(map[string]any)
	if code != http.StatusOK || res["review_status"] != "changes_requested" || review["note"] != "Add the textbook's page numbers." || review["decision"] != "changes_requested" {
		t.Fatalf("changes requested: %d %v", code, res)
	}
	if n := s.w.Notes(s.teacher, "library"); n != 1 {
		t.Errorf("the teacher is told once that changes were asked for: %d", n)
	}
	_, mine := s.w.Call(s.teacher, http.MethodGet, itemsURL+id+"/", nil)
	if r, _ := mine["review"].(map[string]any); r["reviewer_name"] == "" || r["note"] != "Add the textbook's page numbers." {
		t.Errorf("the author reads who asked for what: %v", mine)
	}

	_, revised := s.w.Call(s.teacher, http.MethodPatch, itemsURL+id+"/", map[string]any{"title": "Cell structure notes (pages 12-18)"})
	if revised["review_status"] != "submitted" {
		t.Fatalf("a revised item is submitted again: %v", revised)
	}
	code, res = s.decide(s.head, id, map[string]any{"decision": "approve", "checks": allChecks, "note": "Clear and accurate."})
	if code != http.StatusOK || res["review_status"] != "approved" || res["approved"] != true || res["publication_status"] != "published" {
		t.Fatalf("approved: %d %v", code, res)
	}
	if code, _ := s.decide(s.head, id, map[string]any{"decision": "approve", "checks": allChecks}); code != http.StatusBadRequest {
		t.Errorf("only an item waiting for review is decided: %d", code)
	}
	_, seen := s.w.Call(s.student, http.MethodGet, itemsURL+id+"/", nil)
	if seen["approved"] != true || seen["review"] != nil {
		t.Errorf("a learner sees the approval, never the reviewer's note: %v", seen)
	}

	_, edited := s.w.Call(s.teacher, http.MethodPatch, itemsURL+id+"/", map[string]any{"description": "Now with diagrams."})
	if edited["review_status"] != "submitted" || edited["approved"] != false {
		t.Errorf("changing an approved item takes the label away and submits it again: %v", edited)
	}
	own := s.add(t, s.head, s.schoolItem("Headteacher's welcome reading", map[string]any{"class_level": s.s1, "subject": s.biology, "supplementary_topic": "Welcome"}))
	if own["review_status"] != "published" || own["approved"] != false {
		t.Errorf("a reviewer's own item publishes without a review: %v", own)
	}

	if code := s.setReview(s.head, false); code != http.StatusOK {
		t.Fatalf("turning review off: %d", code)
	}
	later := s.add(t, s.teacher, s.schoolItem("Plant cells", s.cellsPlacement()))
	if later["review_status"] != "published" {
		t.Errorf("with review off a school item publishes: %v", later)
	}
	if got := s.queue(t, s.head); !slices.Contains(got, id) {
		t.Errorf("an item already waiting still waits after review is turned off: %v", got)
	}
}

func TestMapleReviewsItemsForEveryLearner(t *testing.T) {
	s := newCurriculumShelf(t)
	item := s.add(t, s.teacher, map[string]any{"title": "Cells for everyone", "content_type": "video", "external_url": "https://example.org/cells",
		"visibility_scope": "global", "class_level": s.s1, "subject": s.biology, "topic": s.cells, "outcomes": []int64{s.outcome}})
	id := idOf(item)
	if item["review_status"] != "submitted" {
		t.Fatalf("a teacher's Maple-wide item waits for Maple: %v", item)
	}
	if got := s.queue(t, s.head); slices.Contains(got, id) {
		t.Errorf("a school does not review Maple-wide items: %v", got)
	}
	if code, _ := s.decide(s.head, id, map[string]any{"decision": "approve", "checks": allChecks}); code != http.StatusForbidden && code != http.StatusNotFound {
		t.Errorf("a headteacher does not approve for Maple: %d", code)
	}
	if got := s.queue(t, s.admin); !slices.Contains(got, id) {
		t.Errorf("Maple's administrators review it: %v", got)
	}
	code, res := s.decide(s.admin, id, map[string]any{"decision": "approve", "checks": allChecks})
	review, _ := res["review"].(map[string]any)
	if code != http.StatusOK || res["approved"] != true || review["reviewed_as"] != "maple" {
		t.Fatalf("approved for Maple: %d %v", code, res)
	}
	// The approval is the item's curriculum review too: the same topic and outcome, by the same reviewer (audit A94).
	var status string
	var reviewer, topic, outcome int64
	if err := s.w.Pool.QueryRow(context.Background(), `SELECT a.status, a.reviewed_by, m.topic_id, c.competency_id FROM resource_alignments a
		JOIN resource_curriculum_mappings m ON m.content_item_id = a.content_item_id
		JOIN resource_mapping_competencies c ON c.mapping_id = m.id WHERE a.content_item_id = $1::uuid`, id).Scan(&status, &reviewer, &topic, &outcome); err != nil {
		t.Fatalf("the approved item in the curriculum review: %v", err)
	}
	if status != "aligned" || reviewer != s.admin || topic != s.cells || outcome != s.outcome {
		t.Errorf("carried: %s by %d on topic %d, outcome %d", status, reviewer, topic, outcome)
	}
	official := s.add(t, s.admin, map[string]any{"title": "Maple's own cells notes", "content_type": "notes", "external_url": "https://example.org/maple-cells",
		"visibility_scope": "global", "class_level": s.s1, "subject": s.biology, "supplementary_topic": "Revision"})
	if official["review_status"] != "published" || official["approved"] != false {
		t.Errorf("an administrator's own item publishes, never approved: %v", official)
	}
}
