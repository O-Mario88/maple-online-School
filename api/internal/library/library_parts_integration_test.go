package library

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

// The parts a Maple learner's book chapter and teacher's guide chapter confirm (docs/curriculum-ncdc.md, N6b).
var (
	allChapterParts = []any{"key_words", "competency_outcomes", "introduction", "activities", "exercises", "self_assessment",
		"practical_work", "integration", "summary"}
	allGuideParts = []any{"background", "outcomes", "preparation", "new_terms", "methods", "materials", "time", "procedure",
		"assessment", "follow_up", "references", "differentiation", "answers"}
)

func mapleBook(title, contentType string, parts []any) map[string]any {
	body := map[string]any{"title": title, "content_type": contentType, "external_url": "https://example.org/" + contentType, "visibility_scope": "global"}
	if parts != nil {
		body["parts"] = parts
	}
	return body
}

func TestAMapleBookChapterIsSubmittedWithItsParts(t *testing.T) {
	s := newShelf(t)
	refused := map[string]map[string]any{
		"no parts":         mapleBook("Cells", "textbook", nil),
		"a part missing":   mapleBook("Cells", "textbook", allChapterParts[1:]),
		"an unknown part":  mapleBook("Cells", "textbook", append(slices.Clone(allChapterParts), "poems")),
		"a guide's parts":  mapleBook("Cells", "textbook", allGuideParts),
		"a guide unproven": mapleBook("Cells guide", "teacher_guide", allGuideParts[2:]),
	}
	for name, body := range refused {
		code, res := s.w.Call(s.teacher, http.MethodPost, itemsURL, s.placed(body))
		if code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d %v", name, code, res)
		}
	}
	_, res := s.w.Call(s.teacher, http.MethodPost, itemsURL, s.placed(mapleBook("Cells", "textbook", allChapterParts[1:])))
	if detail, _ := res["detail"].(string); !strings.Contains(detail, "key words") {
		t.Errorf("the refusal names the part still to confirm: %v", res)
	}

	book := s.add(t, s.teacher, mapleBook("Cells", "textbook", append(slices.Clone(allChapterParts), "glossary")))
	if parts, _ := book["parts"].([]any); len(parts) != len(allChapterParts)+1 || book["companion_book"] != nil {
		t.Errorf("the chapter keeps its confirmed parts: %v", book)
	}
	school := s.add(t, s.teacher, map[string]any{"title": "Our cells", "content_type": "textbook", "external_url": "https://example.org/s",
		"visibility_scope": "institution", "owner_institution": s.school})
	if parts, _ := school["parts"].([]any); len(parts) != 0 {
		t.Errorf("a school's book keeps 6c's one review and confirms no parts: %v", school)
	}

	notes := idOf(s.add(t, s.teacher, map[string]any{"title": "Cell notes", "content_type": "notes", "external_url": "https://example.org/n"}))
	wrong := mapleBook("Cells guide", "teacher_guide", allGuideParts)
	wrong["companion_book"] = notes
	if code, res := s.w.Call(s.teacher, http.MethodPost, itemsURL, s.placed(wrong)); code != http.StatusBadRequest {
		t.Errorf("a teacher's guide goes with a learner's book, not notes: %d %v", code, res)
	}
	guideBody := mapleBook("Cells guide", "teacher_guide", allGuideParts)
	guideBody["companion_book"] = idOf(book)
	guide := s.add(t, s.teacher, guideBody)
	if guide["companion_book"] != idOf(book) {
		t.Errorf("the guide names its learner's book: %v", guide)
	}

	code, edited := s.w.Call(s.teacher, http.MethodPatch, itemsURL+idOf(guide)+"/", map[string]any{"title": "Cells: teacher's guide"})
	if parts, _ := edited["parts"].([]any); code != http.StatusOK || len(parts) != len(allGuideParts) || edited["companion_book"] != idOf(book) {
		t.Errorf("an edit that sends no parts keeps them: %d %v", code, edited)
	}
	if code, res := s.w.Call(s.teacher, http.MethodPatch, itemsURL+idOf(guide)+"/", map[string]any{"parts": allGuideParts[1:]}); code != http.StatusBadRequest {
		t.Errorf("an edit can't leave a part unconfirmed: %d %v", code, res)
	}
}

func TestLearnersAndParentsNeverSeeTeachersGuides(t *testing.T) {
	s := newShelf(t)
	parent := s.w.Person("parent", "", 0)
	s.w.LinkParent(parent, s.student, "approved")
	guide := idOf(s.add(t, s.admin, mapleBook("Cells guide", "teacher_guide", allGuideParts)))
	book := idOf(s.add(t, s.admin, mapleBook("Cells", "textbook", allChapterParts)))
	s.publish(t, guide) // Maple's books are reviewed in four stages (N6c); this test is about who sees them after
	s.publish(t, book)

	for name, user := range map[string]int64{"teacher": s.teacher, "head": s.head, "admin": s.admin} {
		if code, _ := s.w.Call(user, http.MethodGet, itemsURL+guide+"/", nil); code != http.StatusOK {
			t.Errorf("a %s opens the teacher's guide: %d", name, code)
		}
		_, page := s.w.Call(user, http.MethodGet, itemsURL+"?content_type=teacher_guide", nil)
		if !slices.Contains(ids(page), guide) {
			t.Errorf("a %s finds the teacher's guide in the library: %v", name, page)
		}
	}
	for name, user := range map[string]int64{"student": s.student, "parent": parent} {
		if code, _ := s.w.Call(user, http.MethodGet, itemsURL+guide+"/", nil); code != http.StatusNotFound {
			t.Errorf("a %s can't open the teacher's guide: %d", name, code)
		}
		_, page := s.w.Call(user, http.MethodGet, itemsURL+"?q=Cells", nil)
		if got := ids(page); slices.Contains(got, guide) || !slices.Contains(got, book) || page["count"] != float64(1) {
			t.Errorf("a %s finds the learner's book and never the guide: %v", name, page)
		}
		if code, _ := s.w.Call(user, http.MethodGet, itemsURL+guide+"/related/", nil); code != http.StatusNotFound {
			t.Errorf("a %s can't reach the guide through related items: %d", name, code)
		}
	}
	_, related := s.w.Call(s.student, http.MethodGet, itemsURL+book+"/related/", nil)
	if slices.Contains(ids(related), guide) {
		t.Errorf("the learner's book never offers its guide to a learner: %v", related)
	}

	class := s.w.Class(s.school, s.teacher)
	s.w.Enrol(class, s.student)
	own := idOf(s.add(t, s.teacher, map[string]any{"title": "Our guide", "content_type": "teacher_guide", "external_url": "https://example.org/g"}))
	if code, res := s.w.Call(s.teacher, http.MethodPost, itemsURL+own+"/share/", map[string]any{"class": class}); code != http.StatusBadRequest {
		t.Errorf("a teacher's guide is never shared with a class's learners: %d %v", code, res)
	}
}
