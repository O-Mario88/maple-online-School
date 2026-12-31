package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// coverageFixture is two S1 Biology topics with outcomes, and Maple's resources on them in every state the coverage
// matrix tells apart (docs/curriculum-cbc.md, 7a).
type coverageFixture struct {
	w                      *testkit.World
	admin                  int64
	s1, biology, chemistry int64
	version                int64
	cells, membrane        int64 // topics
	otherTopic             int64 // a Chemistry topic
	a1, a2, b1             int64 // outcomes: a1 and a2 of Cells, b1 of Membranes
	items                  []string
	paper                  int64
	exercise, activity     int64
	rubric                 int64
	summaryPath, path      string
}

func (f *coverageFixture) scalar(query string, args ...any) int64 {
	f.w.T.Helper()
	var id int64
	if err := f.w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		f.w.T.Fatalf("fixture %q: %v", query, err)
	}
	return id
}

func (f *coverageFixture) exec(query string, args ...any) {
	f.w.T.Helper()
	if _, err := f.w.Pool.Exec(context.Background(), query, args...); err != nil {
		f.w.T.Fatalf("fixture %q: %v", query, err)
	}
}

// item adds a library item of the type, scope and publication status, on the topic when one is given.
func (f *coverageFixture) item(title, kind, scope, status string, topic int64) string {
	f.w.T.Helper()
	var id string
	var topicID any
	if topic != 0 {
		topicID = topic
	}
	if err := f.w.Pool.QueryRow(context.Background(), `INSERT INTO resources_contentitem (id, title, description, content_type,
		owner_type, school_level, visibility_scope, publication_status, moderation_status, rejection_reason, external_url,
		mime_type, vimeo_video_id, vimeo_upload_status, language, version, is_featured, created_at, updated_at,
		class_level_id, subject_id, topic_id, uploaded_by_id)
		VALUES (gen_random_uuid(), $1, '', $2, 'platform', 'secondary', $3, $4, 'approved', '', '', '', '', 'none', 'en', 1,
		false, now(), now(), $5, $6, $7, $8) RETURNING id::text`,
		title+" (coverage test)", kind, scope, status, f.s1, f.biology, topicID, f.admin).Scan(&id); err != nil {
		f.w.T.Fatal(err)
	}
	f.items = append(f.items, id)
	return id
}

// align records a curriculum review of an item (phase 3) and maps it to the topic with the outcomes.
func (f *coverageFixture) align(item, status string, topic int64, outcomes ...int64) {
	f.w.T.Helper()
	f.exec(`INSERT INTO resource_alignments (content_item_id, curriculum_version_id, status, reviewed_by, reviewed_at)
		VALUES ($1::uuid, $2, $3, $4, now()) ON CONFLICT (content_item_id) DO UPDATE SET status = EXCLUDED.status`,
		item, f.version, status, f.admin)
	f.mapTo("content_item_id", item, topic, outcomes...)
}

func (f *coverageFixture) mapTo(column string, ref any, topic int64, outcomes ...int64) {
	f.w.T.Helper()
	cast := ""
	if column == "content_item_id" {
		cast = "::uuid"
	}
	m := f.scalar(`INSERT INTO resource_curriculum_mappings (`+column+`, curriculum_version_id, class_level_id, subject_id,
		topic_id, part_kind, part_label) VALUES ($1`+cast+`, $2, $3, $4, $5, 'chapter', 'A chapter') RETURNING id`,
		ref, f.version, f.s1, f.biology, topic)
	for _, o := range outcomes {
		f.exec(`INSERT INTO resource_mapping_competencies (mapping_id, competency_id) VALUES ($1, $2)`, m, o)
	}
}

// place records a 6c placement of an item on its topic with the outcomes, approved or still waiting.
func (f *coverageFixture) place(item string, approved bool, outcomes ...int64) {
	f.w.T.Helper()
	var review any
	if approved {
		review = f.scalar(`INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision)
			VALUES ($1::uuid, $2, 'maple', 'approved') RETURNING id`, item, f.admin)
	}
	f.exec(`INSERT INTO library_item_placements (item_id, curriculum_version_id, approved_review_id) VALUES ($1::uuid, $2, $3)`,
		item, f.version, review)
	for _, o := range outcomes {
		f.exec(`INSERT INTO library_item_outcomes (item_id, competency_id) VALUES ($1::uuid, $2)`, item, o)
	}
}

func newCoverageFixture(t *testing.T) *coverageFixture {
	t.Helper()
	w := setupWorld(t)
	f := &coverageFixture{w: w, admin: w.Person("admin", "", 0)}
	af := &alignmentFixture{w: w}
	f.s1 = af.classID("S1")
	f.biology, f.chemistry = af.offered(f.s1, "BIO"), af.offered(f.s1, "CHE")
	f.version = f.scalar(`SELECT cv.id FROM curriculum_classlevel cl
		JOIN curriculum_curriculumversion cv ON cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
		WHERE cl.id = $1 ORDER BY (cv.status = 'active') DESC, cv.is_active DESC, cv.id DESC LIMIT 1`, f.s1)
	t.Cleanup(func() { f.cleanup(t) })
	f.cells = f.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Cells (coverage test)', 900, $1, $2) RETURNING id`, f.s1, f.biology)
	f.membrane = f.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Membranes (coverage test)', 901, $1, $2) RETURNING id`, f.s1, f.biology)
	f.otherTopic = f.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Matter (coverage test)', 902, $1, $2) RETURNING id`, f.s1, f.chemistry)
	outcome := func(topic int64, text string) int64 {
		return f.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
			VALUES ($1, '', $2, $3) RETURNING id`, text+" (coverage test)", f.version, topic)
	}
	f.a1, f.a2 = outcome(f.cells, "Names the parts of a cell"), outcome(f.cells, "Compares plant and animal cells")
	f.b1 = outcome(f.membrane, "Explains diffusion")
	f.rubric = f.scalar(`INSERT INTO assessment_rubrics (title, origin, created_by) VALUES ('Coverage test rubric', 'maple_formative', $1) RETURNING id`, f.admin)
	f.summaryPath = fmt.Sprintf("/api/v1/curriculum/coverage/classes/%d/", f.s1)
	f.path = fmt.Sprintf("%ssubjects/%d/", f.summaryPath, f.biology)
	return f
}

func (f *coverageFixture) cleanup(t *testing.T) {
	ctx := context.Background()
	topics := []int64{f.cells, f.membrane, f.otherTopic}
	steps := []struct {
		sql  string
		args []any
	}{
		{`DELETE FROM coverage_exemptions WHERE created_by = $1`, []any{f.admin}},
		{`DELETE FROM resources_contentitem WHERE id::text = ANY($1)`, []any{f.items}},
		{`DELETE FROM past_papers WHERE id = $1`, []any{f.paper}},
		{`DELETE FROM exercises WHERE topic_id = ANY($1)`, []any{topics}},
		{`DELETE FROM learning_activities WHERE rubric_id = $1`, []any{f.rubric}},
		{`DELETE FROM assessment_rubrics WHERE id = $1`, []any{f.rubric}},
		{`DELETE FROM resource_curriculum_mappings WHERE topic_id = ANY($1)`, []any{topics}},
		{`DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`, []any{topics}},
		{`DELETE FROM curriculum_topic WHERE id = ANY($1)`, []any{topics}},
	}
	for _, s := range steps {
		if _, err := f.w.Pool.Exec(ctx, s.sql, s.args...); err != nil {
			t.Errorf("cleanup %q: %v", s.sql, err)
		}
	}
}

// matrix reads the subject's coverage and returns its topics by id.
func (f *coverageFixture) matrix() map[int64]map[string]any {
	f.w.T.Helper()
	code, b := f.w.Call(f.admin, http.MethodGet, f.path, nil)
	if code != http.StatusOK {
		f.w.T.Fatalf("the subject's coverage: %d %v", code, b)
	}
	topics := map[int64]map[string]any{}
	for _, t := range b["topics"].([]any) {
		m := t.(map[string]any)
		topics[int64(m["id"].(float64))] = m
	}
	return topics
}

func cell(topic map[string]any, kind string) map[string]any {
	for _, c := range topic["cells"].([]any) {
		if m := c.(map[string]any); m["kind"] == kind {
			return m
		}
	}
	return nil
}

func outcomeRow(topic map[string]any, id int64) map[string]any {
	for _, o := range topic["outcomes"].([]any) {
		if m := o.(map[string]any); m["id"] == float64(id) {
			return m
		}
	}
	return nil
}

func TestOnlyPlatformAdminsReadCoverage(t *testing.T) {
	f := newCoverageFixture(t)
	teacher, leader := f.w.Person("teacher", "", 0), f.w.Person("institution", "", 0)
	for _, who := range []int64{teacher, leader} {
		if code, _ := f.w.Call(who, http.MethodGet, f.summaryPath, nil); code != http.StatusForbidden {
			t.Errorf("only Maple's platform admins read Maple's coverage: %d", code)
		}
		if code, _ := f.w.Call(who, http.MethodPost, "/api/v1/curriculum/coverage/exemptions/", map[string]any{
			"class_level_id": f.s1, "subject_id": f.biology, "kind": "practicals", "reason": "No practicals here"}); code != http.StatusForbidden {
			t.Errorf("nor mark a kind not applicable: %d", code)
		}
	}
	// Nursery is no longer taught (NR6) and has no curriculum recorded.
	topClass := (&alignmentFixture{w: f.w}).classID("Top Class")
	if code, _ := f.w.Call(f.admin, http.MethodGet, fmt.Sprintf("/api/v1/curriculum/coverage/classes/%d/", topClass), nil); code != http.StatusNotFound {
		t.Errorf("a class whose level has no curriculum has no coverage: %d", code)
	}
	if code, _ := f.w.Call(f.admin, http.MethodGet, fmt.Sprintf("%ssubjects/%d/", f.summaryPath, f.biology+1_000_000), nil); code != http.StatusNotFound {
		t.Errorf("a subject the class doesn't take: %d", code)
	}
}

func TestEveryTopicIsListedAndNothingCountsBeforeItIsReviewed(t *testing.T) {
	f := newCoverageFixture(t)
	topics := f.matrix()
	cells, membrane := topics[f.cells], topics[f.membrane]
	if cells == nil || membrane == nil {
		t.Fatalf("every topic of the class and subject is listed, with or without resources: %v", topics)
	}
	if topics[f.otherTopic] != nil {
		t.Error("another subject's topic is not")
	}
	for _, c := range cells["cells"].([]any) {
		if s := c.(map[string]any)["status"]; s != "missing" {
			t.Errorf("a topic with nothing is missing every kind: %v", c)
		}
	}
	if cells["applicable"] != float64(10) || cells["available"] != float64(0) || len(cells["cells"].([]any)) != 10 {
		t.Errorf("ten kinds of resource apply and none is available: %v", cells)
	}
	if o := outcomeRow(cells, f.a1); o == nil || o["missing"] != true || o["resources"] != float64(0) {
		t.Errorf("an outcome nothing covers is missing: %v", o)
	}

	// A Maple-wide book nobody has reviewed, a worksheet waiting for academic review and a draft video do not count.
	book := f.item("Biology Book", "textbook", "global", "published", f.cells)
	f.mapTo("content_item_id", book, f.cells, f.a1)
	sheet := f.item("Cell worksheet", "worksheet", "global", "under_review", f.cells)
	f.place(sheet, false, f.a2)
	f.item("Cells video", "video", "global", "draft", f.cells)
	// A school's approved notes count for that school, never for Maple's coverage (7e).
	school := f.item("School notes", "notes", "institution", "published", f.cells)
	f.place(school, true, f.a1)

	cells = f.matrix()[f.cells]
	if c := cell(cells, "books"); c["status"] != "under_review" || c["counted"] != float64(0) || c["pending"] != float64(1) {
		t.Errorf("an unreviewed book is under review, not available: %v", c)
	}
	if c := cell(cells, "assignments"); c["status"] != "under_review" || c["counted"] != float64(0) {
		t.Errorf("a worksheet waiting for review doesn't count: %v", c)
	}
	if c := cell(cells, "videos"); c["status"] != "draft" {
		t.Errorf("a draft video is a draft: %v", c)
	}
	if c := cell(cells, "notes"); c["status"] != "missing" {
		t.Errorf("a school's notes are not Maple's: %v", c)
	}
	if o := outcomeRow(cells, f.a2); o["resources"] != float64(0) || o["needs_review"] != true || o["missing"] != true {
		t.Errorf("an outcome only unreviewed content names needs review and is still missing: %v", o)
	}
}

func TestCoverageCountsOutcomesNotResources(t *testing.T) {
	f := newCoverageFixture(t)
	// One book, reviewed as aligned, with a chapter on each outcome of Cells and one on Membranes.
	book := f.item("Biology Book", "textbook", "global", "published", 0)
	f.align(book, "aligned", f.cells, f.a1)
	f.mapTo("content_item_id", book, f.cells, f.a2)
	f.mapTo("content_item_id", book, f.membrane, f.b1)
	// Three videos, all on the first outcome; one later archived.
	var videos []string
	for i := range 3 {
		v := f.item(fmt.Sprintf("Cells video %d", i), "video", "global", "published", 0)
		f.align(v, "aligned", f.cells, f.a1)
		videos = append(videos, v)
	}
	// Notes placed on Cells and approved in academic review (6c).
	notes := f.item("Cell notes", "notes", "global", "published", f.cells)
	f.place(notes, true, f.a1, f.a2)
	// A slide deck reviewed as legacy, and a paper reviewed as partially aligned.
	slides := f.item("Old slides", "slides", "global", "published", 0)
	f.align(slides, "legacy", f.membrane, f.b1)
	f.paper = f.scalar(`INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, flag, total_marks,
		duration, questions, files, formulae, free_question, published, updated_at)
		VALUES ('uneb-uce', $1, 2020, 'Biology Paper 1 (coverage test)', 'UNEB', 'UCE (S4)', 'Biology', 'UCE (S4)', '', 100,
		'2 hours', 10, '', '{}', '{}', true, now()) RETURNING id`, fmt.Sprintf("coverage-test-%d", f.admin))
	f.exec(`INSERT INTO resource_alignments (past_paper_id, curriculum_version_id, status) VALUES ($1, $2, 'partially_aligned')`, f.paper, f.version)
	f.mapTo("past_paper_id", f.paper, f.cells, f.a1)

	topics := f.matrix()
	cells, membrane := topics[f.cells], topics[f.membrane]
	if c := cell(cells, "books"); c["status"] != "available" || c["counted"] != float64(1) {
		t.Errorf("a book whose chapters cover every outcome is available, and counted once: %v", c)
	}
	if c := cell(membrane, "books"); c["status"] != "available" || c["counted"] != float64(1) {
		t.Errorf("a book mapped to several topics counts once in each: %v", c)
	}
	if c := cell(cells, "videos"); c["status"] != "partial" || c["counted"] != float64(3) {
		t.Errorf("three videos on one of two outcomes only partly cover the topic: %v", c)
	}
	if c := cell(cells, "notes"); c["status"] != "available" {
		t.Errorf("notes approved in academic review count: %v", c)
	}
	if c := cell(membrane, "notes"); c["status"] != "requires_update" {
		t.Errorf("slides reviewed as legacy need updating: %v", c)
	}
	if c := cell(cells, "paper_questions"); c["status"] != "partial" {
		t.Errorf("a partially aligned paper only partly covers: %v", c)
	}
	if cells["available"] != float64(2) {
		t.Errorf("Cells has books and notes available: %v", cells["available"])
	}
	a1, a2 := outcomeRow(cells, f.a1), outcomeRow(cells, f.a2)
	if a1["resources"] != float64(5) || a1["practice"] != float64(1) || a1["missing"] != false {
		t.Errorf("the first outcome has the book, three videos and the notes, and a paper to practise: %v", a1)
	}
	if a2["resources"] != float64(2) || a2["practice"] != float64(0) {
		t.Errorf("the second has the book and the notes: %v", a2)
	}
	if b1 := outcomeRow(membrane, f.b1); b1["resources"] != float64(1) || b1["needs_review"] != true {
		t.Errorf("diffusion has the book, and the legacy slides need review: %v", b1)
	}

	// The summary counts outcomes: adding more videos on a covered outcome changes nothing.
	before := biologySummary(t, f)
	extra := f.item("Another cells video", "video", "global", "published", 0)
	f.align(extra, "aligned", f.cells, f.a1)
	after := biologySummary(t, f)
	if after["outcomes_with_resources"] != before["outcomes_with_resources"] {
		t.Errorf("more resources on a covered outcome don't add coverage: %v then %v", before, after)
	}

	// Archiving a video takes it out at once.
	f.exec(`UPDATE resources_contentitem SET archived_at = now() WHERE id::text = $1`, videos[0])
	if c := cell(f.matrix()[f.cells], "videos"); c["counted"] != float64(3) {
		t.Errorf("an archived video no longer counts: %v", c)
	}
}

func biologySummary(t *testing.T, f *coverageFixture) map[string]any {
	t.Helper()
	code, b := f.w.Call(f.admin, http.MethodGet, f.summaryPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the class's coverage: %d %v", code, b)
	}
	if b["class"].(map[string]any)["name"] != "S1" || b["curriculum"].(map[string]any)["short_name"] == "" {
		t.Errorf("the class and its curriculum: %v %v", b["class"], b["curriculum"])
	}
	for _, s := range b["subjects"].([]any) {
		if m := s.(map[string]any); m["id"] == float64(f.biology) {
			if m["topics"].(float64) < 2 || m["outcomes"].(float64) < 3 || m["cells"].(map[string]any)["missing"] == nil {
				t.Errorf("Biology's topics, outcomes and cells: %v", m)
			}
			return m
		}
	}
	t.Fatalf("Biology is in S1's coverage: %v", b["subjects"])
	return nil
}

func TestPublishingAnExerciseOrActivityRefreshesCoverage(t *testing.T) {
	f := newCoverageFixture(t)
	f.exercise = f.scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, outcome_id,
		difficulty, origin, created_by) VALUES ('Cell parts (coverage test)', $1, $2, $3, $4, $5, 'standard', 'maple', $6) RETURNING id`,
		f.version, f.s1, f.biology, f.cells, f.a2, f.admin)
	f.activity = f.scalar(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id,
		rubric_id, origin, created_by) VALUES ('integration', 'Cells at school (coverage test)', $1, $2, $3, $4, 'maple', $5) RETURNING id`,
		f.version, f.s1, f.biology, f.rubric, f.admin)
	f.exec(`INSERT INTO learning_activity_topics (activity_id, topic_id) VALUES ($1, $2)`, f.activity, f.cells)
	f.exec(`INSERT INTO learning_activity_competencies (activity_id, competency_id) VALUES ($1, $2)`, f.activity, f.a1)

	cells := f.matrix()[f.cells]
	if c := cell(cells, "exercises"); c["status"] != "draft" {
		t.Errorf("a draft exercise is a draft: %v", c)
	}
	if c := cell(cells, "integration"); c["status"] != "draft" {
		t.Errorf("a draft Activity of Integration is a draft: %v", c)
	}

	f.exec(`UPDATE exercises SET status = 'published', published_at = now() WHERE id = $1`, f.exercise)
	f.exec(`UPDATE learning_activities SET status = 'published', published_at = now() WHERE id = $1`, f.activity)
	cells = f.matrix()[f.cells]
	if c := cell(cells, "exercises"); c["status"] != "partial" || c["counted"] != float64(1) {
		t.Errorf("a published exercise on one of two outcomes partly covers the topic: %v", c)
	}
	if c := cell(cells, "integration"); c["status"] != "partial" {
		t.Errorf("a published activity counts: %v", c)
	}
	if a2 := outcomeRow(cells, f.a2); a2["practice"] != float64(1) || a2["missing"] != false {
		t.Errorf("the exercise practises the second outcome: %v", a2)
	}
	if a1 := outcomeRow(cells, f.a1); a1["assessments"] != float64(1) || a1["learners_with_evidence"] != float64(0) {
		t.Errorf("the activity assesses the first outcome; no learner has evidence yet: %v", a1)
	}

	f.exec(`UPDATE learning_activities SET status = 'archived' WHERE id = $1`, f.activity)
	if c := cell(f.matrix()[f.cells], "integration"); c["status"] != "missing" {
		t.Errorf("an archived activity no longer counts: %v", c)
	}
}

func TestAKindThatDoesNotApplyIsNeverMissing(t *testing.T) {
	f := newCoverageFixture(t)
	post := func(body map[string]any) (int, map[string]any) {
		return f.w.Call(f.admin, http.MethodPost, "/api/v1/curriculum/coverage/exemptions/", body)
	}
	bad := []struct {
		name string
		body map[string]any
	}{
		{"an unknown kind", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "kind": "posters", "reason": "Not used here"}},
		{"no reason", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "kind": "practicals", "reason": " "}},
		{"a topic of another subject", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.otherTopic, "kind": "practicals", "reason": "Not used here"}},
		{"a subject the class doesn't take", map[string]any{"class_level_id": f.s1, "subject_id": f.biology + 1_000_000, "kind": "practicals", "reason": "Not used here"}},
	}
	for _, c := range bad {
		if code, b := post(c.body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", c.name, code, b)
		}
	}

	code, b := post(map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.cells, "kind": "practicals",
		"reason": "Cells has no practical in the syllabus"})
	if code != http.StatusCreated {
		t.Fatalf("a kind is marked not applicable for a topic: %d %v", code, b)
	}
	if code, _ := post(map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.cells, "kind": "practicals",
		"reason": "Again"}); code != http.StatusConflict {
		t.Errorf("only once: %d", code)
	}
	if code, b = post(map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "kind": "projects",
		"reason": "Project Work is set across subjects"}); code != http.StatusCreated {
		t.Fatalf("or for the class's whole subject: %d %v", code, b)
	}
	var subjectWide float64
	for _, e := range b["exemptions"].([]any) {
		if m := e.(map[string]any); m["kind"] == "projects" {
			subjectWide = m["id"].(float64)
			if m["topic_id"] != nil || m["reason"] != "Project Work is set across subjects" || m["created_by_name"] == "" {
				t.Errorf("the exemption, its reason and who set it: %v", m)
			}
		}
	}

	topics := f.matrix()
	cells, membrane := topics[f.cells], topics[f.membrane]
	if c := cell(cells, "practicals"); c["status"] != "not_applicable" || c["exemption"].(map[string]any)["reason"] != "Cells has no practical in the syllabus" {
		t.Errorf("practicals don't apply to Cells: %v", c)
	}
	if c := cell(membrane, "practicals"); c["status"] != "missing" {
		t.Errorf("but still apply to Membranes: %v", c)
	}
	if c := cell(membrane, "projects"); c["status"] != "not_applicable" {
		t.Errorf("projects apply to no Biology topic: %v", c)
	}
	if cells["applicable"] != float64(8) || membrane["applicable"] != float64(9) {
		t.Errorf("a kind that doesn't apply isn't counted: %v %v", cells["applicable"], membrane["applicable"])
	}

	if code, _ := f.w.Call(f.admin, http.MethodDelete, fmt.Sprintf("/api/v1/curriculum/coverage/exemptions/%d/", int64(subjectWide)), nil); code != http.StatusOK {
		t.Fatalf("an exemption can be undone: %d", code)
	}
	if c := cell(f.matrix()[f.membrane], "projects"); c["status"] != "missing" {
		t.Errorf("projects apply again: %v", c)
	}
	if code, _ := f.w.Call(f.admin, http.MethodDelete, fmt.Sprintf("/api/v1/curriculum/coverage/exemptions/%d/", int64(subjectWide)), nil); code != http.StatusNotFound {
		t.Errorf("an exemption already undone: %d", code)
	}
}

// coverageCentre reads the Coverage Centre: every class Maple teaches, P4 to S6, summed.
func coverageCentre(t *testing.T, f *coverageFixture) (map[string]any, map[string]map[string]any, map[string]float64) {
	t.Helper()
	code, b := f.w.Call(f.admin, http.MethodGet, "/api/v1/curriculum/coverage/", nil)
	if code != http.StatusOK {
		t.Fatalf("the coverage centre: %d %v", code, b)
	}
	classes := map[string]map[string]any{}
	var names []string
	for _, c := range b["classes"].([]any) {
		m := c.(map[string]any)
		classes[m["name"].(string)] = m
		names = append(names, m["name"].(string))
	}
	if want := []string{"P4", "P5", "P6", "P7", "S1", "S2", "S3", "S4", "S5", "S6"}; fmt.Sprint(names) != fmt.Sprint(want) {
		t.Fatalf("the centre lists the ten classes Maple teaches in order: %v", names)
	}
	gaps := map[string]float64{}
	for _, g := range b["gaps"].([]any) {
		m := g.(map[string]any)
		gaps[m["kind"].(string)] = m["missing"].(float64)
	}
	return b, classes, gaps
}

// The Coverage Centre covers one curriculum at a time, Uganda's unless another is named by its code or an old name, so
// Kenya's grades never sit among Uganda's classes.
func TestTheCoverageCentreCoversOneCurriculumAtATime(t *testing.T) {
	f := newCoverageFixture(t)
	names := func(path string) []string {
		t.Helper()
		code, b := f.w.Call(f.admin, http.MethodGet, path, nil)
		if code != http.StatusOK {
			t.Fatalf("%s: %d %v", path, code, b)
		}
		var out []string
		for _, c := range b["classes"].([]any) {
			out = append(out, c.(map[string]any)["name"].(string))
		}
		return out
	}
	uganda := []string{"P4", "P5", "P6", "P7", "S1", "S2", "S3", "S4", "S5", "S6"}
	if got := names("/api/v1/curriculum/coverage/?curriculum=UG_NCDC"); fmt.Sprint(got) != fmt.Sprint(uganda) {
		t.Errorf("Uganda's curriculum by its old name: %v", got)
	}
	if got := names("/api/v1/curriculum/coverage/?curriculum=KE_KICD_CBE"); fmt.Sprint(got) != fmt.Sprint([]string{"Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"}) {
		t.Errorf("Kenya's open grades, and only Kenya's: %v", got)
	}
	if code, _ := f.w.Call(f.admin, http.MethodGet, "/api/v1/curriculum/coverage/?curriculum=NOPE", nil); code != http.StatusNotFound {
		t.Errorf("a curriculum Maple doesn't have: %d", code)
	}
}

// The Coverage Centre (docs/curriculum-ncdc.md) sums each class's coverage by learning outcomes, never resources, and
// counts the topics still missing each kind of resource, so the academic team sees where content is needed.
func TestTheCoverageCentreSumsEveryClassMapleTeaches(t *testing.T) {
	f := newCoverageFixture(t)
	teacher := f.w.Person("teacher", "", 0)
	if code, _ := f.w.Call(teacher, http.MethodGet, "/api/v1/curriculum/coverage/", nil); code != http.StatusForbidden {
		t.Errorf("only platform admins read the centre: %d", code)
	}

	before, classes, gaps := coverageCentre(t, f)
	s1 := classes["S1"]
	if s1["has_curriculum"] != true || s1["topics"].(float64) < 3 || s1["outcomes"].(float64) < 3 {
		t.Errorf("S1 has its curriculum, the fixture's topics and outcomes: %v", s1)
	}
	var topics, outcomes float64
	for _, c := range classes {
		topics += c["topics"].(float64)
		outcomes += c["outcomes"].(float64)
	}
	if before["topics"] != topics || before["outcomes"] != outcomes {
		t.Errorf("the totals are the classes' sums: %v topics, %v outcomes; classes sum to %v and %v", before["topics"], before["outcomes"], topics, outcomes)
	}
	if gaps["books"] < 3 {
		t.Errorf("the three fixture topics have no books yet: %v", gaps)
	}

	// An aligned book, a mock exam and an exercise on one outcome of Cells cover it; the book alone fills
	// that topic's book gap and covers nothing.
	book := f.item("Centre Book", "textbook", "global", "published", 0)
	f.align(book, "aligned", f.cells, f.a1)
	if _, c, _ := coverageCentre(t, f); c["S1"]["outcomes_covered"] != s1["outcomes_covered"] {
		t.Errorf("a book alone covers nothing: %v", c["S1"])
	}
	f.align(f.item("Centre mock", "mock_exam", "global", "published", 0), "aligned", f.cells, f.a1)
	f.exec(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, outcome_id, difficulty, origin, status, published_at, created_by)
		VALUES ('Centre practice (coverage test)', $1, $2, $3, $4, $5, 'standard', 'maple', 'published', now(), $6)`, f.version, f.s1, f.biology, f.cells, f.a1, f.admin)
	after, classesAfter, gapsAfter := coverageCentre(t, f)
	if got := classesAfter["S1"]["outcomes_covered"].(float64) - s1["outcomes_covered"].(float64); got != 1 {
		t.Errorf("one more S1 outcome is covered, got %v more", got)
	}
	if after["outcomes_covered"].(float64)-before["outcomes_covered"].(float64) != 1 {
		t.Errorf("the total follows: %v then %v", before["outcomes_covered"], after["outcomes_covered"])
	}
	if gaps["books"]-gapsAfter["books"] != 1 {
		t.Errorf("Cells no longer misses books: %v then %v", gaps["books"], gapsAfter["books"])
	}
	// More resources on a covered outcome add nothing.
	again := f.item("Centre Book 2", "textbook", "global", "published", 0)
	f.align(again, "aligned", f.cells, f.a1)
	if _, c, _ := coverageCentre(t, f); c["S1"]["outcomes_covered"] != classesAfter["S1"]["outcomes_covered"] {
		t.Errorf("a second book on the same outcome adds no coverage: %v", c["S1"])
	}
}
