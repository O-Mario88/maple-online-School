package schoolreportcards_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// image uploads a picture owned by who and returns its id.
func (s world) image(t *testing.T, who int64) string {
	t.Helper()
	id := scalar[string](t, s.World, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 10, md5(random()::text), md5(random()::text)) RETURNING id::text`, who)
	t.Cleanup(func() {
		if _, err := s.Pool.Exec(context.Background(), `DELETE FROM media_files WHERE id = $1::uuid`, id); err != nil {
			t.Errorf("cleanup the picture: %v", err)
		}
	})
	return id
}

func (s world) card(t *testing.T, who, student int64, want int) map[string]any {
	t.Helper()
	return s.call(t, who, http.MethodGet, fmt.Sprintf("cards/%d/?term=%d&class=%d", student, s.term, s.class), nil, want)
}

func TestTheCardPreviewsTheTermBeforeItIsPublished(t *testing.T) {
	s := setup(t)
	s.mark(t, s.maths, s.amy, 92)
	s.mark(t, s.eng, s.amy, 84)
	s.mark(t, s.maths, s.ben, 60)
	c := s.card(t, s.head, s.amy, http.StatusOK)
	if c["average"] != 88.0 || c["grade"] != "A" || c["position"] != 1.0 || c["size"] != 2.0 || c["published"] != false || c["verification"] != "" {
		t.Fatalf("Amy's card before publishing: %v", c)
	}
	if rows := list(t, c["subjects"]); len(rows) != 2 || rows[0]["name"] == "" || rows[0]["grade"] == "" {
		t.Fatalf("the card's subjects: %v", rows)
	}
	if c["learner"].(map[string]any)["admission"] != s.admAmy || c["class"] != "Primary 4A" || c["term"] != "Term 3" {
		t.Fatalf("the card's heading: %v", c)
	}
	code, _ := s.Call(s.outsider, http.MethodGet, s.path(fmt.Sprintf("cards/%d/?term=%d&class=%d", s.amy, s.term, s.class)), nil)
	if code != http.StatusForbidden {
		t.Fatalf("a head at another school: %d", code)
	}
	stranger := s.Person("student", "student", s.school)
	s.card(t, s.head, stranger, http.StatusNotFound)
}

// Audit D-30: a card made for a secondary subject class (titled "English") names the learner's class, S3, not the subject.
func TestACardFromASubjectClassNamesTheLevel(t *testing.T) {
	s := setup(t)
	level := s.ClassLevelNamed("S3")
	subject := scalar[int64](t, s.World, `INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) VALUES ($1, $2, true) RETURNING id`, s.school, s.eng)
	t.Cleanup(func() {
		_, _ = s.Pool.Exec(context.Background(), `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, s.class)
		_, _ = s.Pool.Exec(context.Background(), `DELETE FROM institutions_institutionsubject WHERE id = $1`, subject)
	})
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_class SET title = 'English', class_level_id = $2, institution_subject_id = $3 WHERE id = $1`, s.class, level, subject); err != nil {
		t.Fatal(err)
	}
	s.mark(t, s.eng, s.amy, 84)
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["class"] != "S3" {
		t.Errorf("the card's class: %v, want S3", c["class"])
	}
}

func TestAPublishedCardIsSignedAndAnyoneCanCheckIt(t *testing.T) {
	s := setup(t)
	s.call(t, s.classTeacher, http.MethodPut, "stamps/", map[string]any{"kind": "signature", "media": s.image(t, s.classTeacher)}, http.StatusOK)
	s.call(t, s.classTeacher, http.MethodPut, "stamps/", map[string]any{"kind": "seal", "media": s.image(t, s.classTeacher)}, http.StatusForbidden)
	s.call(t, s.head, http.MethodPut, "stamps/", map[string]any{"kind": "seal", "media": s.image(t, s.head)}, http.StatusOK)
	s.call(t, s.head, http.MethodPut, "stamps/", map[string]any{"kind": "signature", "media": s.image(t, s.classTeacher)}, http.StatusBadRequest) // not theirs
	for _, m := range [][3]any{{s.maths, s.amy, 92.0}, {s.eng, s.amy, 84.0}, {s.maths, s.ben, 60.0}, {s.eng, s.ben, 70.0}} {
		s.mark(t, m[0].(int64), m[1].(int64), m[2].(float64))
	}
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)

	c := s.card(t, s.head, s.amy, http.StatusOK)
	id, _ := c["verification"].(string)
	if c["published"] != true || !strings.HasPrefix(id, "MLP-") || !strings.Contains(c["verify_path"].(string), id) {
		t.Fatalf("Amy's published card: %v", c)
	}
	const primary = "Maple's primary scale, not a national one"
	if c["scale"] != primary {
		t.Errorf("the card says whose scale its grades are on: %v", c["scale"])
	}
	// The school's own scale, in use from next term, does not rename the grades a card was signed with.
	ownScale(t, s, "Our Scale", true)
	if c := s.call(t, s.head, http.MethodGet, fmt.Sprintf("cards/%d/?term=%d&class=%d", s.amy, s.term, s.class), nil, http.StatusOK); c["scale"] != primary {
		t.Errorf("as signed: %v", c["scale"])
	}
	teacher, head := c["teacher"].(map[string]any), c["head"].(map[string]any)
	if teacher["name"] == "" || teacher["date"] == "" || !strings.HasPrefix(teacher["signature"].(string), "/media/") {
		t.Fatalf("the class teacher's signature: %v", teacher)
	}
	if head["name"] == "" || head["signature"] != "" || !strings.HasPrefix(c["seal"].(string), "/media/") {
		t.Fatalf("the head's sign-off and the seal: %v %v", head, c["seal"])
	}

	req, err := http.NewRequest(http.MethodGet, s.path(fmt.Sprintf("cards/%d.pdf?term=%d&class=%d", s.amy, s.term, s.class)), nil)
	if err != nil {
		t.Fatal(err)
	}
	if code, body := s.Raw(s.head, req); code != http.StatusOK || !strings.HasPrefix(body, "%PDF") {
		t.Fatalf("the card's PDF: %d %.40q", code, body)
	}

	check := func(id string, want int) map[string]any {
		t.Helper()
		code, out := s.Call(0, http.MethodGet, "/api/v1/verify/report-cards/"+id+"/", nil)
		if code != want {
			t.Fatalf("check %s: want %d, got %d %v", id, want, code, out)
		}
		return out
	}
	got := check(strings.ToLower(id), http.StatusOK) // as typed, whatever the case
	if got["valid"] != true || got["learner"] == "" || got["average"] != 88.0 || got["scale"] != primary || !strings.HasPrefix(got["school"].(string), "Report Card School") || len(list(t, got["subjects"])) != 2 {
		t.Fatalf("anyone checks the card: %v", got)
	}
	if _, ok := got["comment"]; ok {
		t.Fatalf("the check shows the results, not the teachers' comments: %v", got)
	}
	check("MLP-2026-T3-NOPE", http.StatusNotFound)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE grading_reportcard SET passport = replace(passport, '"average":88', '"average":98') WHERE verification_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if got := check(id, http.StatusOK); got["valid"] != false {
		t.Fatalf("a card changed after signing doesn't check out: %v", got)
	}
}

// A parent downloads the card the school published, even after their child changed class; nobody else does.
func TestAParentDownloadsTheirChildsPublishedCard(t *testing.T) {
	s := setup(t)
	parent, stranger := s.Person("parent", "", 0), s.Person("parent", "", 0)
	s.LinkParent(parent, s.amy, "approved")
	s.LinkParent(stranger, s.amy, "pending")
	for _, m := range [][3]any{{s.maths, s.amy, 92.0}, {s.eng, s.amy, 84.0}, {s.maths, s.ben, 60.0}, {s.eng, s.ben, 70.0}} {
		s.mark(t, m[0].(int64), m[1].(int64), m[2].(float64))
	}
	s.signOff(t, s.head, "moderation", http.StatusOK)
	s.signOff(t, s.classTeacher, "class_teacher", http.StatusOK)
	s.signOff(t, s.head, "head_teacher", http.StatusOK)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	id := scalar[int64](t, s.World, `SELECT id FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, s.amy, s.term)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE classes_classenrollment SET status = 'withdrawn' WHERE student_id = $1`, s.amy); err != nil {
		t.Fatal(err)
	}
	get := func(who int64) (int, string) {
		req, err := http.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/family/report-cards/%d.pdf", id), nil)
		if err != nil {
			t.Fatal(err)
		}
		return s.Raw(who, req)
	}
	for name, who := range map[string]int64{"the linked parent": parent, "the learner": s.amy} {
		if code, body := get(who); code != http.StatusOK || !strings.HasPrefix(body, "%PDF") {
			t.Errorf("%s: %d %.80q", name, code, body)
		}
	}
	for name, who := range map[string]int64{"a parent whose link isn't approved": stranger, "another learner": s.ben, "a head elsewhere": s.outsider} {
		if code, _ := get(who); code != http.StatusNotFound {
			t.Errorf("%s: %d", name, code)
		}
	}
	if _, err := s.Pool.Exec(t.Context(), `UPDATE grading_reportcard SET is_published = false WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if code, _ := get(parent); code != http.StatusNotFound {
		t.Errorf("a card that isn't published: %d", code)
	}
}
