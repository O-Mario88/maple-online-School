package teachercourses_test

import (
	"fmt"
	"net/http"
	"testing"
)

// cover is the start of a PNG image, enough for Maple to know it as one.
var cover = append([]byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), make([]byte, 64)...)

func TestACourseKeepsItsPricingAccessCompletionAndCover(t *testing.T) {
	s := setup(t)
	c, _ := s.firstLesson(t)
	path := fmt.Sprintf("%d/", c)

	for _, bad := range []map[string]any{
		{"price_kind": "once", "price_ugx": 0},
		{"price_kind": "lease"},
		{"access": "forever"},
		{"enrol": "everyone"},
		{"video_done": 50},
		{"quiz_pass": 0},
		{"certificate": "gold"},
	} {
		s.call(t, s.teacher, http.MethodPatch, path, bad, http.StatusBadRequest)
	}
	got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"price_kind": "once", "price_ugx": 45000, "access": "term",
		"enrol": "my_classes", "video_done": 100, "quiz_pass": 70, "certificate": "final_quiz"}, http.StatusOK)
	if got["price_kind"] != "once" || got["price_ugx"] != 45000.0 || got["access"] != "term" || got["enrol"] != "my_classes" ||
		got["video_done"] != 100.0 || got["quiz_pass"] != 70.0 || got["certificate"] != "final_quiz" {
		t.Fatalf("pricing, access and completion: %v", got)
	}
	if got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"price_kind": "free"}, http.StatusOK); got["price_ugx"] != 0.0 {
		t.Fatalf("a free course has no price: %v", got)
	}

	_, pdf := s.upload(t, s.teacher, c, "worksheet.pdf", worksheet, nil)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": id(t, pdf)}, http.StatusBadRequest)
	_, png := s.upload(t, s.teacher, c, "cover.png", cover, map[string]string{"listed": "false"})
	got = s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": id(t, png)}, http.StatusOK)
	if got["cover_file_id"] != float64(id(t, png)) || got["cover_url"] == nil {
		t.Fatalf("the cover: %v", got)
	}
	if checks, _ := got["checks"].(map[string]any); checks["cover"] != true {
		t.Fatalf("the cover check: %v", got["checks"])
	}
	if got := s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"cover_file_id": 0}, http.StatusOK); got["cover_file_id"] != nil || got["cover_url"] != nil {
		t.Fatalf("the cover is taken off: %v", got)
	}
}

// reviewCase is the Trust Hub case the course went to for its quality check.
func (s world) reviewCase(t *testing.T, course int64) (ref, status string) {
	t.Helper()
	if err := s.Pool.QueryRow(t.Context(), `SELECT k.ref, k.status FROM command_trust_cases k JOIN teacher_courses c ON c.case_id = k.id WHERE c.id = $1`, course).
		Scan(&ref, &status); err != nil {
		t.Fatal(err)
	}
	return ref, status
}

func (s world) decide(t *testing.T, ref, action, note string) {
	t.Helper()
	if code, out := s.Call(s.admin, http.MethodPost, "/api/v1/command/trust/cases/"+ref+"/decide/", map[string]any{"action": action, "note": note}); code != http.StatusOK {
		t.Fatalf("decide %s %s: %d %v", ref, action, code, out)
	}
}

func TestPublishingSendsTheCourseForItsQualityCheckBeforeItIsListed(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	path := fmt.Sprintf("%d/", c)
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "O-Level Mathematics", "board": "O-Level (Cambridge)",
		"subject": "Mathematics", "price_kind": "once", "price_ugx": 45000}, http.StatusOK)

	checks, _ := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)["checks"].(map[string]any)
	if checks["lessons"] != 1.0 || checks["without_content"] != 1.0 || checks["without_notes"] != 1.0 || checks["cover"] != false ||
		checks["priced"] != true || checks["ready"] != true {
		t.Fatalf("a new course's checks: %v", checks)
	}
	// The checks are reminders: the quality check judges the content.
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), map[string]any{"blocks": placeValueBlocks}, http.StatusOK)
	s.call(t, s.other, http.MethodPost, path+"publish/", nil, http.StatusNotFound)
	sent := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if sent["status"] != "review" || sent["item_id"] != nil || sent["published_at"] != nil {
		t.Fatalf("the course waits for its quality check: %v", sent)
	}
	ref, status := s.reviewCase(t, c)
	if status != "Needs Review" {
		t.Fatalf("the Subject Quality case: %s %s", ref, status)
	}
	var tab, title string
	if err := s.Pool.QueryRow(t.Context(), `SELECT tab, title FROM command_trust_cases WHERE ref = $1`, ref).Scan(&tab, &title); err != nil || tab != "Subject Quality" || title != "O-Level Mathematics" {
		t.Fatalf("the case: %s %s %v", tab, title, err)
	}
	s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusConflict) // already waiting

	// The reviewer asks for a fix: the course is the teacher's draft again, with the reviewer's note.
	s.decide(t, ref, "fix", "Add notes to lesson 1.1.")
	back := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)
	if back["status"] != "draft" || back["review_note"] != "Add notes to lesson 1.1." {
		t.Fatalf("returned for a fix: %v", back)
	}
	if n := s.Notes(s.teacher, "course"); n != 1 {
		t.Fatalf("the teacher is told of the fix: %d", n)
	}
	s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if again, status := s.reviewCase(t, c); again != ref || status != "Needs Review" {
		t.Fatalf("sent again on the same case: %s %s", again, status)
	}

	// A course built for a class is listed for that class's curriculum, whatever board its teacher wrote
	// (docs/global-curriculum.md, G4).
	if _, err := s.Pool.Exec(t.Context(), `UPDATE teacher_courses SET class_level_id = (SELECT cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id JOIN curriculum_curriculumtrack k ON k.id = el.track_id
		WHERE k.code = 'KE_KICD_CBE' AND cl.name = 'Grade 7') WHERE id = $1`, c); err != nil {
		t.Fatal(err)
	}
	s.decide(t, ref, "resolve", "")
	published := s.call(t, s.teacher, http.MethodGet, path, nil, http.StatusOK)
	if published["status"] != "published" || published["published_at"] == nil || published["item_id"] == nil || published["review_note"] != "" {
		t.Fatalf("the published course: %v", published)
	}
	if n := s.Notes(s.teacher, "course"); n != 2 {
		t.Fatalf("the teacher is told it is published: %d", n)
	}
	item := int64(published["item_id"].(float64))

	type listing struct {
		kind, title, board, subject string
		price                       int64
		teacher                     int64
		listed                      bool
	}
	read := func() listing {
		var l listing
		if err := s.Pool.QueryRow(t.Context(), `SELECT kind, title, board, subject, price_ugx, teacher_id, published FROM catalogue_items WHERE id = $1`, item).
			Scan(&l.kind, &l.title, &l.board, &l.subject, &l.price, &l.teacher, &l.listed); err != nil {
			t.Fatal(err)
		}
		return l
	}
	if got := read(); got != (listing{"course", "O-Level Mathematics", "O-Level (Cambridge)", "Mathematics", 45000, s.teacher, true}) {
		t.Fatalf("the catalogue item: %+v", got)
	}
	var curriculum string
	if err := s.Pool.QueryRow(t.Context(), `SELECT COALESCE(k.code, '') FROM catalogue_items i
		LEFT JOIN curriculum_curriculumtrack k ON k.id = i.curriculum_id WHERE i.id = $1`, item).Scan(&curriculum); err != nil || curriculum != "KE_KICD_CBE" {
		t.Errorf("listed for its class's curriculum: %q %v", curriculum, err)
	}

	// A new title is checked again before learners see it (acceptance audit A54): until then the listing keeps the old one.
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "O-Level Mathematics: Complete"}, http.StatusOK)
	if waiting := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK); waiting["status"] != "review" {
		t.Fatalf("a changed course is checked again: %v", waiting["status"])
	}
	if got := read(); got.title != "O-Level Mathematics" || !got.listed {
		t.Fatalf("the listing while it is checked: %+v", got)
	}
	ref, _ = s.reviewCase(t, c)
	s.decide(t, ref, "resolve", "")

	// Who may enrol updates the listing at once; a course only for the teacher's classes isn't listed.
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"enrol": "my_classes"}, http.StatusOK)
	again := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusOK)
	if again["item_id"] != float64(item) || again["status"] != "published" {
		t.Fatalf("the same item: %v", again)
	}
	if got := read(); got.title != "O-Level Mathematics: Complete" || got.listed {
		t.Fatalf("the updated item: %+v", got)
	}
	if mine := list(t, s.call(t, s.teacher, http.MethodGet, "", nil, http.StatusOK)["courses"]); mine[0]["status"] != "published" {
		t.Fatalf("the list shows it published: %v", mine)
	}
}

// A course with no title of its own, curriculum or subject isn't sent for its check (acceptance audit A54).
func TestACourseWithNothingSetUpIsNotPublished(t *testing.T) {
	s := setup(t)
	c := id(t, s.call(t, s.teacher, http.MethodPost, "", map[string]any{"title": "New subject"}, http.StatusCreated))
	path := fmt.Sprintf("%d/", c)
	out := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusConflict)
	if out["detail"] != "Before you publish, open Subject Setup and give the course its title, its curriculum and its subject." {
		t.Errorf("what is missing: %v", out["detail"])
	}
	s.call(t, s.teacher, http.MethodPatch, path, map[string]any{"title": "Fractions", "board": "O-Level (UNEB)"}, http.StatusOK)
	if out := s.call(t, s.teacher, http.MethodPost, path+"publish/", nil, http.StatusConflict); out["detail"] != "Before you publish, open Subject Setup and give the course its subject." {
		t.Errorf("only the subject is missing: %v", out["detail"])
	}
}

func TestARemovedCourseGoesBackToItsTeacherUnlisted(t *testing.T) {
	s := setup(t)
	c, l := s.firstLesson(t)
	s.call(t, s.teacher, http.MethodPatch, fmt.Sprintf("%d/", c), map[string]any{"board": "O-Level (Cambridge)", "subject": "Mathematics"}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPut, fmt.Sprintf("lessons/%d/blocks/", l), map[string]any{"blocks": placeValueBlocks}, http.StatusOK)
	s.call(t, s.teacher, http.MethodPost, fmt.Sprintf("%d/publish/", c), nil, http.StatusOK)
	ref, _ := s.reviewCase(t, c)
	s.decide(t, ref, "remove", "The videos are copied from another publisher.")
	got := s.call(t, s.teacher, http.MethodGet, fmt.Sprintf("%d/", c), nil, http.StatusOK)
	if got["status"] != "draft" || got["item_id"] != nil || got["review_note"] != "The videos are copied from another publisher." {
		t.Fatalf("the removed course: %v", got)
	}
}
