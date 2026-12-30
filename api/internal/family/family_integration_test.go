package family

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const linksURL = "/api/v1/family/links/"

type families struct {
	w                                     *testkit.World
	school, other                         int64
	registrar, head, teacher, otherHead   int64
	parent, student, outsiderParent, kid2 int64
	link, otherLink                       int64
}

func familyRouter(w *testkit.World, store *PostgresStore) chi.Router {
	r := chi.NewRouter()
	NewHandler(store, w.Auth.RequireUser).Mount(r)
	return r
}

func newFamilies(t *testing.T) families {
	w := testkit.New(t)
	w.Router = familyRouter(w, NewPostgresStore(w.Pool))
	f := families{w: w, school: w.School("Family School"), other: w.School("Other Family School")}
	f.registrar = w.Person("teacher", "registrar", f.school)
	f.head = w.Person("teacher", "headteacher", f.school)
	f.teacher = w.Person("teacher", "subject_teacher", f.school)
	f.otherHead = w.Person("teacher", "headteacher", f.other)
	f.student = w.Person("student", "student", f.school)
	f.kid2 = w.Person("student", "student", f.other)
	f.parent = w.Person("parent", "", 0)
	f.outsiderParent = w.Person("parent", "", 0)
	f.link = w.LinkParent(f.parent, f.student, "pending")
	f.otherLink = w.LinkParent(f.outsiderParent, f.kid2, "pending")
	return f
}

func (f families) decide(user, link int64, action string) (int, map[string]any) {
	return f.w.Call(user, http.MethodPost, linksURL+strconv.FormatInt(link, 10)+"/"+action+"/", nil)
}

// end ends an approved link, saying why.
func (f families) end(user, link int64, reason string) (int, map[string]any) {
	return f.w.Call(user, http.MethodPost, linksURL+strconv.FormatInt(link, 10)+"/decline/", map[string]any{"reason": reason})
}

func TestSchoolStaffSeeOnlyTheirSchoolsLinks(t *testing.T) {
	f := newFamilies(t)

	code, page := f.w.Call(f.registrar, http.MethodGet, linksURL+"?status=pending", nil)
	if code != http.StatusOK {
		t.Fatalf("list: %d %v", code, page)
	}
	ids := testkit.IDs(page)
	if !testkit.Contains(ids, f.link) || testkit.Contains(ids, f.otherLink) {
		t.Errorf("registrar should see only their school's link, got %v", ids)
	}
	row := page["results"].([]any)[0].(map[string]any)
	if row["status"] != "pending" || row["parent"].(map[string]any)["email"] == "" {
		t.Errorf("row should carry status and the parent's contact: %v", row)
	}

	if _, page := f.w.Call(f.teacher, http.MethodGet, linksURL, nil); len(testkit.IDs(page)) != 0 {
		t.Errorf("a subject teacher doesn't handle admissions: %v", testkit.IDs(page))
	}
	if _, page := f.w.Call(f.parent, http.MethodGet, linksURL, nil); !slices.Equal(testkit.IDs(page), []int64{f.link}) {
		t.Errorf("a parent sees only their own links: %v", testkit.IDs(page))
	}
}

func TestRegistrarApprovesAndTheParentGetsAccess(t *testing.T) {
	f := newFamilies(t)

	code, body := f.decide(f.registrar, f.link, "approve")
	if code != http.StatusOK || body["status"] != "approved" {
		t.Fatalf("approve: %d %v", code, body)
	}
	if n := f.approvedChildren(t); n != 1 {
		t.Errorf("parent should now have one approved child, got %d", n)
	}
	if n := f.decisions(t, f.link); n != 1 {
		t.Errorf("the decision should be recorded once, got %d", n)
	}
	if n := f.w.Notes(f.parent, "family_link"); n != 1 {
		t.Errorf("the parent should be told once, got %d", n)
	}

	// Approving again changes nothing and records nothing.
	if code, _ := f.decide(f.head, f.link, "approve"); code != http.StatusOK {
		t.Errorf("repeat approve: %d", code)
	}
	if n := f.decisions(t, f.link); n != 1 {
		t.Errorf("a repeat should not add a decision, got %d", n)
	}

	// Declining an approved link takes access away again.
	if code, body := f.end(f.head, f.link, "The guardian changed."); code != http.StatusOK || body["status"] != "declined" {
		t.Fatalf("decline: %d %v", code, body)
	}
	if n := f.approvedChildren(t); n != 0 {
		t.Errorf("a declined link must not grant access, got %d", n)
	}
	if n := f.w.Notes(f.parent, "family_link"); n != 2 {
		t.Errorf("the parent should be told about the change too, got %d", n)
	}
}

func TestOnlyAdmissionsStaffAtTheChildsSchoolDecide(t *testing.T) {
	f := newFamilies(t)

	if code, _ := f.decide(f.teacher, f.link, "approve"); code != http.StatusForbidden {
		t.Errorf("subject teacher: want 403, got %d", code)
	}
	if code, _ := f.decide(f.otherHead, f.link, "approve"); code != http.StatusNotFound {
		t.Errorf("another school's head: want 404, got %d", code)
	}
	if code, _ := f.decide(f.parent, f.link, "approve"); code != http.StatusForbidden {
		t.Errorf("the parent: want 403, got %d", code)
	}
	if code, _ := f.decide(f.registrar, f.link, "delete"); code != http.StatusMethodNotAllowed {
		t.Errorf("unknown action: want 405, got %d", code)
	}
	if n := f.approvedChildren(t); n != 0 {
		t.Errorf("nothing should have been approved, got %d", n)
	}
}

func (f families) approvedChildren(t *testing.T) int {
	t.Helper()
	var n int
	err := f.w.Pool.QueryRow(context.Background(), `
		SELECT count(*) FROM parent_portal_parentstudentlink l
		JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		WHERE pp.user_id = $1 AND l.consent_status = 'approved'`, f.parent).Scan(&n)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func (f families) decisions(t *testing.T, link int64) int {
	t.Helper()
	var n int
	if err := f.w.Pool.QueryRow(context.Background(), `SELECT count(*) FROM family_link_decisions WHERE link_id = $1`, link).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// A school ends a link it had confirmed (audit A73): it says why, the reason stays with the school, and the parent is
// told the link ended, where they were told the school "didn't confirm" it. They lose the child's messages too.
func TestASchoolEndsAParentsLinkAndSaysWhy(t *testing.T) {
	f := newFamilies(t)
	if code, body := f.decide(f.registrar, f.link, "approve"); code != http.StatusOK {
		t.Fatalf("approve: %d %v", code, body)
	}
	for _, reason := range []string{"", "   "} {
		if code, body := f.end(f.registrar, f.link, reason); code != http.StatusBadRequest {
			t.Errorf("no reason: %d %v, want 400", code, body)
		}
	}
	if code, _ := f.end(f.teacher, f.link, "Mine to end"); code != http.StatusForbidden {
		t.Errorf("a teacher: want 403, got %d", code)
	}
	if n := f.approvedChildren(t); n != 1 {
		t.Fatalf("the link should still stand, %d approved", n)
	}
	if code, body := f.end(f.registrar, f.link, "The guardian changed. The new guardian brought a letter."); code != http.StatusOK || body["status"] != "declined" {
		t.Fatalf("end: %d %v", code, body)
	}
	var reason, title, note string
	if err := f.w.Pool.QueryRow(t.Context(), `SELECT reason FROM family_link_decisions WHERE link_id = $1 ORDER BY id DESC LIMIT 1`, f.link).Scan(&reason); err != nil || reason != "The guardian changed. The new guardian brought a letter." {
		t.Errorf("kept reason %q %v", reason, err)
	}
	if err := f.w.Pool.QueryRow(t.Context(), `SELECT title, body FROM inbox_notifications WHERE user_id = $1 AND kind = 'family_link' ORDER BY id DESC LIMIT 1`, f.parent).Scan(&title, &note); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(title, "ended your link to") || strings.Contains(title+note, "guardian changed") {
		t.Errorf("told %q %q", title, note)
	}
	if readers, err := dbgen.New(f.w.Pool).LinkedParents(t.Context(), f.student); err != nil || slices.Contains(readers, f.parent) {
		t.Errorf("the parent still reads the child's messages: %v %v", readers, err)
	}
	// Turning down a link that was never confirmed needs no reason, and says it wasn't confirmed.
	if code, body := f.decide(f.otherHead, f.otherLink, "decline"); code != http.StatusOK {
		t.Fatalf("decline: %d %v", code, body)
	}
	if err := f.w.Pool.QueryRow(t.Context(), `SELECT title FROM inbox_notifications WHERE user_id = $1 AND kind = 'family_link' ORDER BY id DESC LIMIT 1`, f.outsiderParent).Scan(&title); err != nil || !strings.Contains(title, "didn't confirm your link") {
		t.Errorf("told %q %v", title, err)
	}
}
