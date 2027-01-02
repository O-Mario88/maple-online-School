package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// alignmentFixture is a Lower Secondary book and UCE paper to review, with the ids the tests map them to.
type alignmentFixture struct {
	w                    *testkit.World
	admin, learner       int64
	level, unversioned   int64
	s1, p7               int64
	biology, chemistry   int64
	primarySubject       int64
	topic, otherTopic    int64
	competency, skill    int64
	book                 string
	paper                int64
	bookPath, paperPath  string
	levelPath            string
	unversionedLevelPath string
	bookMappings         string
	paperMappings        string
}

func (f *alignmentFixture) scalar(query string, args ...any) int64 {
	f.w.T.Helper()
	var id int64
	if err := f.w.Pool.QueryRow(context.Background(), query, args...).Scan(&id); err != nil {
		f.w.T.Fatalf("fixture %q: %v", query, err)
	}
	return id
}

func (f *alignmentFixture) levelID(name string) int64 {
	return f.scalar(`SELECT el.id FROM curriculum_educationlevel el JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		JOIN curriculum_country c ON c.id = t.country_id WHERE c.code = 'UG' AND t.name = 'NCDC' AND el.name = $1`, name)
}

func (f *alignmentFixture) classID(name string) int64 {
	return f.scalar(`SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id JOIN curriculum_country c ON c.id = t.country_id
		WHERE c.code = 'UG' AND t.name = 'NCDC' AND cl.name = $1`, name)
}

func (f *alignmentFixture) offered(class int64, code string) int64 {
	return f.scalar(`SELECT s.id FROM curriculum_subjectcombination sc JOIN curriculum_subject s ON s.id = sc.subject_id
		WHERE sc.class_level_id = $1 AND s.code = $2`, class, code)
}

// newAlignmentFixture adds an S1 Biology textbook, a UCE past paper, two S1 topics and an outcome, removed afterwards.
func newAlignmentFixture(t *testing.T) *alignmentFixture {
	t.Helper()
	w := setupWorld(t)
	f := &alignmentFixture{w: w, admin: w.Person("admin", "", 0), learner: w.Person("student", "", 0)}
	f.level, f.unversioned = f.levelID("Lower Secondary"), f.levelID("Nursery")
	f.s1, f.p7 = f.classID("S1"), f.classID("P7")
	f.biology, f.chemistry = f.offered(f.s1, "BIO"), f.offered(f.s1, "CHE")
	f.primarySubject = f.scalar(`SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1
		AND subject_id NOT IN (SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $2) ORDER BY 1 LIMIT 1`, f.p7, f.s1)
	f.topic = f.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Cells (alignment test)', 900, $1, $2) RETURNING id`, f.s1, f.biology)
	f.otherTopic = f.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Matter (alignment test)', 901, $1, $2) RETURNING id`, f.s1, f.chemistry)
	f.competency = f.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		SELECT 'Describes the parts of a cell (alignment test)', '', v.id, $1 FROM curriculum_curriculumversion v
		WHERE v.education_level_id = $2 RETURNING id`, f.topic, f.level)
	f.skill = f.scalar(`SELECT e.id FROM curriculum_framework_elements e JOIN curriculum_curriculumversion v ON v.id = e.version_id
		WHERE v.education_level_id = $1 AND e.kind = 'generic_skill' ORDER BY e.position LIMIT 1`, f.level)
	ctx := context.Background()
	if err := w.Pool.QueryRow(ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		vimeo_upload_status, language, version, is_featured, created_at, updated_at, class_level_id, subject_id,
		education_level_id, uploaded_by_id)
		VALUES (gen_random_uuid(), 'Biology for Senior One (alignment test)', '', 'textbook', 'platform', 'secondary', 'global',
		'published', 'approved', '', '', 'application/pdf', '', 'none', 'en', 1, false, now(), now(), $1, $2, $3, $4)
		RETURNING id::text`, f.s1, f.biology, f.level, f.admin).Scan(&f.book); err != nil {
		t.Fatal(err)
	}
	f.paper = f.scalar(`INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, flag, total_marks,
		duration, questions, files, formulae, free_question, published, updated_at)
		VALUES ('uneb-uce', $1, 2019, 'Biology Paper 1 (alignment test)', 'UNEB', 'UCE (S4)', 'Biology', 'UCE (S4)', '', 100,
		'2 hours', 10, '', '{}', '{}', true, now()) RETURNING id`, fmt.Sprintf("alignment-test-%d", f.admin))
	t.Cleanup(func() { f.cleanup(t) })
	f.levelPath = fmt.Sprintf("/api/v1/curriculum/alignment/levels/%d/", f.level)
	f.unversionedLevelPath = fmt.Sprintf("/api/v1/curriculum/alignment/levels/%d/", f.unversioned)
	f.bookPath = "/api/v1/curriculum/alignment/items/" + f.book + "/"
	f.paperPath = fmt.Sprintf("/api/v1/curriculum/alignment/papers/%d/", f.paper)
	f.bookMappings, f.paperMappings = f.bookPath+"mappings/", f.paperPath+"mappings/"
	return f
}

func (f *alignmentFixture) cleanup(t *testing.T) {
	ctx := context.Background()
	steps := []struct {
		sql  string
		args []any
	}{
		{`DELETE FROM resource_alignment_events WHERE resource_ref = ANY($1)`, []any{[]string{f.book, fmt.Sprint(f.paper)}}},
		{`DELETE FROM resources_contentitem WHERE id::text = $1`, []any{f.book}},
		{`DELETE FROM past_papers WHERE id = $1`, []any{f.paper}},
		{`DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`, []any{[]int64{f.topic, f.otherTopic}}},
		{`DELETE FROM curriculum_topic WHERE id = ANY($1)`, []any{[]int64{f.topic, f.otherTopic}}},
	}
	for _, s := range steps {
		if _, err := f.w.Pool.Exec(ctx, s.sql, s.args...); err != nil {
			t.Errorf("cleanup %q: %v", s.sql, err)
		}
	}
}

func findResource(list []any, id string) map[string]any {
	for _, r := range list {
		if m := r.(map[string]any); m["id"] == id {
			return m
		}
	}
	return nil
}

func TestOnlyPlatformAdminsReviewResourceAlignment(t *testing.T) {
	f := newAlignmentFixture(t)
	teacher := f.w.Person("teacher", "", 0)
	for _, who := range []int64{f.learner, teacher} {
		if code, b := f.w.Call(who, http.MethodGet, f.levelPath, nil); code != http.StatusForbidden {
			t.Errorf("only platform admins review alignment: %d %v", code, b)
		}
		if code, _ := f.w.Call(who, http.MethodPut, f.bookPath, map[string]any{"status": "aligned"}); code != http.StatusForbidden {
			t.Errorf("nor change it: %d", code)
		}
	}
}

func TestALevelsResourcesAndPapersStartUnverified(t *testing.T) {
	f := newAlignmentFixture(t)
	code, b := f.w.Call(f.admin, http.MethodGet, f.levelPath+"?status=unverified", nil)
	if code != http.StatusOK {
		t.Fatalf("the level's review list: %d %v", code, b)
	}
	if lvl := b["level"].(map[string]any); lvl["name"] != "Lower Secondary" || lvl["curriculum"].(map[string]any)["short_name"] != "Uganda Lower Secondary CBC" {
		t.Errorf("the level and its curriculum: %v", lvl)
	}
	if counts := b["counts"].(map[string]any); counts["unverified"].(float64) < 2 || counts["aligned"] == nil || counts["archived"] == nil {
		t.Errorf("every status is counted, and nothing reviewed is unverified: %v", counts)
	}
	list := b["resources"].([]any)
	book := findResource(list, f.book)
	if book == nil || book["kind"] != "items" || book["type"] != "textbook" || book["class_name"] != "S1" ||
		book["subject_name"] != "Biology" || book["status"] != "unverified" || book["mappings"] != float64(0) {
		t.Errorf("the S1 Biology book is waiting for review: %v", book)
	}
	paper := findResource(list, fmt.Sprint(f.paper))
	if paper == nil || paper["kind"] != "papers" || paper["type"] != "past_paper" || paper["paper_label"] != "unclassified" || paper["status"] != "unverified" {
		t.Errorf("a UCE paper is listed with Lower Secondary, never labelled CBC by default: %v", paper)
	}
	if code, _ := f.w.Call(f.admin, http.MethodGet, f.unversionedLevelPath, nil); code != http.StatusNotFound {
		t.Errorf("a level with no curriculum recorded has nothing to align to: %d", code)
	}
	if code, _ := f.w.Call(f.admin, http.MethodGet, f.levelPath+"?status=sparkly", nil); code != http.StatusBadRequest {
		t.Errorf("an unknown status filter is refused: %d", code)
	}
}

func TestAReviewerMapsABookAndItsChapterThenMarksItAligned(t *testing.T) {
	f := newAlignmentFixture(t)
	if code, b := f.w.Call(f.admin, http.MethodPut, f.bookPath, map[string]any{"status": "aligned", "note": ""}); code != http.StatusBadRequest {
		t.Errorf("a resource with no curriculum mapping can't be called aligned: %d %v", code, b)
	}

	whole := map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "whole"}
	if code, b := f.w.Call(f.admin, http.MethodPost, f.bookMappings, whole); code != http.StatusCreated {
		t.Fatalf("the whole book maps to S1 Biology: %d %v", code, b)
	}
	chapter := map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.topic, "part_kind": "chapter",
		"part_label": "Chapter 3: Cells", "pages": "12–30", "competency_ids": []int64{f.competency}, "element_ids": []int64{f.skill}}
	code, b := f.w.Call(f.admin, http.MethodPost, f.bookMappings, chapter)
	if code != http.StatusCreated {
		t.Fatalf("a chapter maps to its topic, outcome and skill: %d %v", code, b)
	}
	maps := b["mappings"].([]any)
	if len(maps) != 2 {
		t.Fatalf("both mappings are on the book, never a copy of it: %v", maps)
	}
	ch := maps[1].(map[string]any)
	if ch["topic_name"] != "Cells (alignment test)" || ch["part_label"] != "Chapter 3: Cells" || ch["pages"] != "12–30" ||
		len(ch["competencies"].([]any)) != 1 || ch["elements"].([]any)[0].(map[string]any)["kind"] != "generic_skill" {
		t.Errorf("the chapter's mapping: %v", ch)
	}

	bad := []struct {
		name string
		body map[string]any
	}{
		{"a class outside the level", map[string]any{"class_level_id": f.p7, "subject_id": f.primarySubject, "part_kind": "whole"}},
		{"a subject the class doesn't offer", map[string]any{"class_level_id": f.s1, "subject_id": f.primarySubject, "part_kind": "whole"}},
		{"a topic of another subject", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.otherTopic, "part_kind": "chapter", "part_label": "Ch 4"}},
		{"an outcome without its topic", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "whole", "competency_ids": []int64{f.competency}}},
		{"a framework element that isn't the curriculum's", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "whole", "element_ids": []int64{-1}}},
		{"a chapter with no name", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "chapter"}},
		{"pages that aren't pages", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "chapter", "part_label": "Ch 5", "pages": "twelve"}},
		{"an unknown part", map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "part_kind": "verse", "part_label": "v1"}},
	}
	for _, tc := range bad {
		if code, b := f.w.Call(f.admin, http.MethodPost, f.bookMappings, tc.body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", tc.name, code, b)
		}
	}

	code, b = f.w.Call(f.admin, http.MethodPut, f.bookPath, map[string]any{"status": "aligned", "note": "Chapters 1–6 checked against the S1 syllabus."})
	if code != http.StatusOK || b["status"] != "aligned" || b["reviewed_by_name"] == "" || b["reviewed_at"] == nil {
		t.Fatalf("the reviewer marks it aligned: %d %v", code, b)
	}
	first := int64(b["mappings"].([]any)[0].(map[string]any)["id"].(float64))
	second := int64(b["mappings"].([]any)[1].(map[string]any)["id"].(float64))
	if code, _ := f.w.Call(f.admin, http.MethodDelete, fmt.Sprintf("%s%d/", f.bookMappings, first), nil); code != http.StatusNoContent {
		t.Errorf("a mapping is removed: %d", code)
	}
	if code, b := f.w.Call(f.admin, http.MethodDelete, fmt.Sprintf("%s%d/", f.bookMappings, second), nil); code != http.StatusBadRequest {
		t.Errorf("an aligned resource keeps at least one mapping: %d %v", code, b)
	}

	code, b = f.w.Call(f.admin, http.MethodGet, f.bookPath, nil)
	if code != http.StatusOK {
		t.Fatalf("the book's review: %d %v", code, b)
	}
	var actions []string
	for _, e := range b["history"].([]any) {
		actions = append(actions, e.(map[string]any)["action"].(string))
	}
	if want := []string{"mapping_removed", "status", "mapping_added", "mapping_added"}; fmt.Sprint(actions) != fmt.Sprint(want) {
		t.Errorf("every change is kept, newest first: got %v, want %v", actions, want)
	}
	_, list := f.w.Call(f.admin, http.MethodGet, f.levelPath+"?status=aligned", nil)
	if r := findResource(list["resources"].([]any), f.book); r == nil || r["mappings"] != float64(1) {
		t.Errorf("the aligned list holds the book and its mapping count: %v", r)
	}
}

func TestAPastPaperIsLabelledOnlyByAReviewer(t *testing.T) {
	f := newAlignmentFixture(t)
	if code, b := f.w.Call(f.admin, http.MethodPut, f.paperPath, map[string]any{"status": "legacy", "paper_label": "legacy", "note": "Set before the CBC."}); code != http.StatusOK || b["paper_label"] != "legacy" {
		t.Errorf("a reviewer labels a paper from the old curriculum: %d %v", code, b)
	}
	if code, b := f.w.Call(f.admin, http.MethodPut, f.paperPath, map[string]any{"status": "supplementary", "note": "Useful practice."}); code != http.StatusOK || b["paper_label"] != "legacy" {
		t.Errorf("changing the status alone keeps the paper's label: %d %v", code, b)
	}
	if code, b := f.w.Call(f.admin, http.MethodPut, f.paperPath, map[string]any{"status": "legacy", "paper_label": "official_uneb", "note": ""}); code != http.StatusBadRequest {
		t.Errorf("an official UNEB label needs a note saying how it was authenticated: %d %v", code, b)
	}
	if code, b := f.w.Call(f.admin, http.MethodPut, f.bookPath, map[string]any{"status": "supplementary", "paper_label": "cbc"}); code != http.StatusBadRequest {
		t.Errorf("only papers carry a paper label: %d %v", code, b)
	}
	question := map[string]any{"class_level_id": f.s1, "subject_id": f.biology, "topic_id": f.topic, "part_kind": "question", "part_label": "Question 4", "marks": 8}
	if code, b := f.w.Call(f.admin, http.MethodPost, f.paperMappings, question); code != http.StatusCreated || b["mappings"].([]any)[0].(map[string]any)["marks"] != float64(8) {
		t.Errorf("a question maps to its topic with its marks: %d %v", code, b)
	}
}

func TestArchivingForReviewKeepsTheResource(t *testing.T) {
	f := newAlignmentFixture(t)
	if code, b := f.w.Call(f.admin, http.MethodPut, f.bookPath, map[string]any{"status": "archived", "note": "Replaced by the 2025 edition."}); code != http.StatusOK || b["status"] != "archived" {
		t.Fatalf("a reviewer archives a resource: %d %v", code, b)
	}
	var status string
	if err := f.w.Pool.QueryRow(context.Background(), `SELECT publication_status FROM resources_contentitem WHERE id::text = $1`, f.book).Scan(&status); err != nil || status != "published" {
		t.Errorf("archiving for review changes nothing about the resource itself: %q %v", status, err)
	}
	if code, _ := f.w.Call(f.admin, http.MethodPut, "/api/v1/curriculum/alignment/items/00000000-0000-0000-0000-000000000000/", map[string]any{"status": "archived"}); code != http.StatusNotFound {
		t.Errorf("an unknown resource: %d", code)
	}
}

// Maple's own exercises stand in the review beside the books, unverified until a person confirms what they teach.
func TestTheReviewListsMaplesExercises(t *testing.T) {
	f := newAlignmentFixture(t)
	id := f.scalar(`INSERT INTO exercises (title, class_level_id, subject_id, topic_id, origin, status, curriculum_version_id, difficulty, published_at)
		SELECT 'AAA cells practice (alignment test)', $1, $2, $3, 'maple', 'published', v.id, 'standard', now() FROM curriculum_curriculumversion v WHERE v.education_level_id = $4 RETURNING id`,
		f.s1, f.biology, f.topic, f.level)
	t.Cleanup(func() {
		if _, err := f.w.Pool.Exec(context.Background(), `DELETE FROM exercises WHERE id = $1`, id); err != nil {
			t.Error(err)
		}
	})
	listed := func(status string) bool {
		t.Helper()
		code, page := f.w.Call(f.admin, http.MethodGet, f.levelPath+"?status="+status, nil)
		if code != http.StatusOK {
			t.Fatalf("list = %d %v", code, page)
		}
		for _, r := range page["resources"].([]any) {
			if x := r.(map[string]any); x["kind"] == "exercises" && x["id"] == fmt.Sprint(id) {
				return true
			}
		}
		return false
	}
	if !listed("unverified") || listed("aligned") {
		t.Error("an exercise nobody has confirmed is unverified")
	}
	f.scalar(`UPDATE exercises SET outcome_id = $2, outcomes_checked_at = now() WHERE id = $1 RETURNING id`, id, f.competency)
	if listed("unverified") || !listed("aligned") {
		t.Error("a confirmed exercise is aligned")
	}
}
