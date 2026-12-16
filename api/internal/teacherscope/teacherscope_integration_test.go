package teacherscope

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// twoSchoolTeacher makes an independent teacher who also teaches at schools a and b.
func twoSchoolTeacher(t *testing.T, w *testkit.World) (teacher, a, b int64) {
	t.Helper()
	a = w.School("Workspace A")
	b = w.School("Workspace B")
	teacher = w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('class_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	return teacher, a, b
}

func TestWorkspacesListsTheTeachersSchoolsAndPersonal(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r

	teacher, a, b := twoSchoolTeacher(t, w)
	other := w.School("Workspace C")
	w.Person("teacher", "subject_teacher", other)

	code, body := w.Call(teacher, http.MethodGet, Path, nil)
	if code != http.StatusOK {
		t.Fatalf("GET workspaces = %d %v", code, body)
	}
	schools, _ := body["schools"].([]any)
	if len(schools) != 2 {
		t.Fatalf("want 2 schools, got %v", body)
	}
	got := map[int64]bool{}
	for _, s := range schools {
		got[int64(s.(map[string]any)["id"].(float64))] = true
	}
	if !got[a] || !got[b] || got[other] {
		t.Fatalf("schools = %v, want %d and %d only", got, a, b)
	}
	if body["personal"] != true {
		t.Fatalf("an independent teacher has a personal workspace: %v", body)
	}

	// A school-only staff member has no personal workspace.
	staff := w.Person("student", "subject_teacher", a)
	code, body = w.Call(staff, http.MethodGet, Path, nil)
	if code != http.StatusOK || body["personal"] != false {
		t.Fatalf("school-only staff = %d %v, want personal false", code, body)
	}

	// Someone who teaches nowhere is refused.
	student := w.Person("student", "", 0)
	if code, _ := w.Call(student, http.MethodGet, Path, nil); code != http.StatusForbidden {
		t.Fatalf("student GET = %d, want 403", code)
	}
}

func TestResolveChecksTheSchoolHeader(t *testing.T) {
	w := testkit.New(t)
	teacher, a, _ := twoSchoolTeacher(t, w)
	other := w.School("Workspace C")
	staffOnly := w.Person("student", "subject_teacher", a)
	q := dbgen.New(w.Pool)
	me := identity.User{ID: teacher, Role: "teacher"}

	cases := []struct {
		name   string
		user   identity.User
		header string
		want   int64
		err    error
	}{
		{"no header means every workspace", me, "", All, nil},
		{"own school", me, strconv.FormatInt(a, 10), a, nil},
		{"personal", me, "personal", Personal, nil},
		{"another school", me, strconv.FormatInt(other, 10), 0, ErrNotYourSchool},
		{"garbage", me, "abc", 0, ErrBadHeader},
		{"negative id", me, "-1", 0, ErrBadHeader},
		{"personal without a personal workspace", identity.User{ID: staffOnly, Role: "student"}, "personal", 0, ErrNoPersonal},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/", nil)
			if tc.header != "" {
				req.Header.Set(Header, tc.header)
			}
			ws, err := Resolve(context.Background(), q, req, tc.user)
			if err != tc.err {
				t.Fatalf("err = %v, want %v", err, tc.err)
			}
			if err == nil && ws.Filter != tc.want {
				t.Fatalf("filter = %d, want %d", ws.Filter, tc.want)
			}
		})
	}
}

func TestClassInWorkspace(t *testing.T) {
	w := testkit.New(t)
	teacher, a, b := twoSchoolTeacher(t, w)
	classA := w.Class(a, teacher)
	classB := w.Class(b, teacher)
	stranger := w.Person("teacher", "subject_teacher", a)
	strangersClass := w.Class(a, stranger)
	q := dbgen.New(w.Pool)
	ctx := context.Background()

	cases := []struct {
		name  string
		ws    Workspace
		class int64
		want  bool
	}{
		{"own class, its school", Workspace{Filter: a}, classA, true},
		{"own class, other school", Workspace{Filter: a}, classB, false},
		{"own class, every workspace", Workspace{Filter: All}, classB, true},
		{"someone else's class", Workspace{Filter: a}, strangersClass, false},
		{"personal workspace has no school classes", Workspace{Filter: Personal}, classA, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ok, err := tc.ws.HasClass(ctx, q, teacher, tc.class)
			if err != nil {
				t.Fatal(err)
			}
			if ok != tc.want {
				t.Fatalf("HasClass = %v, want %v", ok, tc.want)
			}
		})
	}
}
