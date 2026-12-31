package learning

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

// These tests need a Postgres database migrated by Django. They create their
// own schools and people and delete them afterwards.

type world struct {
	t       *testing.T
	pool    *pgxpool.Pool
	router  http.Handler
	tokens  *identity.TokenIssuer
	created struct{ users, schools []int64 }
}

func newWorld(t *testing.T) *world {
	t.Helper()
	url := os.Getenv("MAPLE_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("MAPLE_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	if err := postgres.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	ids := identity.NewPostgresStore(pool)
	tokens := &identity.TokenIssuer{SigningKey: []byte("test-key-test-key-test-key-test-key"), AccessTTL: time.Hour, RefreshTTL: time.Hour}
	auth := identity.NewHandler(ids, ids, ids, tokens, false)

	r := chi.NewRouter()
	NewHandler(NewPostgresStore(pool), ids, auth.RequireUser).Mount(r)

	w := &world{t: t, pool: pool, router: r, tokens: tokens}
	t.Cleanup(w.cleanup)
	return w
}

func suffix() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (w *world) school(name string) int64 {
	w.t.Helper()
	var id int64
	err := w.pool.QueryRow(context.Background(), `
		INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
		VALUES ($1, '#000000', '#ffffff', 'UG', 'uganda', 'trial', true, now(), '[]', 'secondary', false, now())
		RETURNING id`, name+" "+suffix()).Scan(&id)
	if err != nil {
		w.t.Fatal(err)
	}
	w.created.schools = append(w.created.schools, id)
	return id
}

// person creates a user with a platform role and an active membership in school.
func (w *world) person(role, schoolRole string, school int64) int64 {
	w.t.Helper()
	ctx := context.Background()
	var id int64
	err := w.pool.QueryRow(ctx, `
		INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ('!', false, $1, $2, 'UG', $3, false, true, false, now(), true, now())
		RETURNING id`, role+"."+suffix()+"@learning.test", "Test "+role, role).Scan(&id)
	if err != nil {
		w.t.Fatal(err)
	}
	w.created.users = append(w.created.users, id)
	if school != 0 {
		_, err = w.pool.Exec(ctx, `
			INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
			VALUES ($1, 'active', now(), $2, $3)`, schoolRole, school, id)
		if err != nil {
			w.t.Fatal(err)
		}
	}
	return id
}

// linkParent creates profiles and a guardian link with the given consent status.
func (w *world) linkParent(parent, student int64, consent string) {
	w.t.Helper()
	ctx := context.Background()
	var pp, sp int64
	err := w.pool.QueryRow(ctx, `SELECT id FROM accounts_parentprofile WHERE user_id = $1`, parent).Scan(&pp)
	if err != nil {
		if err := w.pool.QueryRow(ctx, `INSERT INTO accounts_parentprofile (user_id) VALUES ($1) RETURNING id`, parent).Scan(&pp); err != nil {
			w.t.Fatal(err)
		}
	}
	if err := w.pool.QueryRow(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active') RETURNING id`, student).Scan(&sp); err != nil {
		w.t.Fatal(err)
	}
	if _, err := w.pool.Exec(ctx, `
		INSERT INTO parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id)
		VALUES ('mother', $1, now(), $2, $3)`, consent, pp, sp); err != nil {
		w.t.Fatal(err)
	}
}

func (w *world) cleanup() {
	ctx := context.Background()
	stmts := []string{
		`DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE student_id = ANY($1))`,
		`DELETE FROM assessments_submission WHERE student_id = ANY($1)`,
		`DELETE FROM assessments_assessment WHERE created_by_id = ANY($1)`,
		`DELETE FROM classes_classenrollment WHERE student_id = ANY($1)`,
		`DELETE FROM teacher_class_spaces WHERE teacher_id = ANY($1)`,
		`DELETE FROM classes_class WHERE teacher_id = ANY($1)`,
		`DELETE FROM parent_portal_parentstudentlink WHERE parent_profile_id IN (SELECT id FROM accounts_parentprofile WHERE user_id = ANY($1))`,
		`DELETE FROM accounts_parentprofile WHERE user_id = ANY($1)`,
		`DELETE FROM accounts_studentprofile WHERE user_id = ANY($1)`,
		`DELETE FROM institutions_institutionmembership WHERE user_id = ANY($1)`,
		`DELETE FROM accounts_user WHERE id = ANY($1)`,
	}
	for _, s := range stmts {
		if _, err := w.pool.Exec(ctx, s, w.created.users); err != nil {
			w.t.Errorf("cleanup: %v", err)
		}
	}
	if _, err := w.pool.Exec(ctx, `DELETE FROM institutions_institution WHERE id = ANY($1)`, w.created.schools); err != nil {
		w.t.Errorf("cleanup schools: %v", err)
	}
	w.pool.Close()
}

// class makes a class the teacher teaches with these learners in it, and the teacher's class space for
// it; it returns the space, which is what a teacher picks when setting work.
func (w *world) class(teacher, school int64, learners ...int64) int64 {
	w.t.Helper()
	ctx := context.Background()
	var class, space int64
	if err := w.pool.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
		VALUES ('Class ' || $1, 'institution', true, now(), (SELECT min(id) FROM curriculum_classlevel), $2, $3) RETURNING id`,
		suffix(), school, teacher).Scan(&class); err != nil {
		w.t.Fatal(err)
	}
	for _, l := range learners {
		if _, err := w.pool.Exec(ctx, `INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)`, class, l); err != nil {
			w.t.Fatal(err)
		}
	}
	if err := w.pool.QueryRow(ctx, `INSERT INTO teacher_class_spaces (teacher_id, class_id, title, join_code) VALUES ($1, $2, 'Space', $3) RETURNING id`,
		teacher, class, suffix()[:6]).Scan(&space); err != nil {
		w.t.Fatal(err)
	}
	return space
}

// setFor is an assignment body set for the given class spaces.
func setFor(body map[string]any, spaces ...int64) map[string]any {
	out := map[string]any{"builder_config": map[string]any{"class_ids": spaces}}
	for k, v := range body {
		out[k] = v
	}
	return out
}

func (w *world) call(user int64, method, path string, body any) (int, map[string]any) {
	w.t.Helper()
	pair, err := w.tokens.IssuePair(user)
	if err != nil {
		w.t.Fatal(err)
	}
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	w.router.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func ids(page map[string]any) []int64 {
	var out []int64
	results, _ := page["results"].([]any)
	for _, r := range results {
		row, _ := r.(map[string]any)
		f, _ := row["id"].(float64)
		out = append(out, int64(f))
	}
	return out
}

func idOf(body map[string]any) int64 {
	f, _ := body["id"].(float64)
	return int64(f)
}

const (
	assessmentsURL = "/api/v1/assessments/assessment/"
	submissionsURL = "/api/v1/assessments/submission/"
	gradesURL      = "/api/v1/grading/records/"
)

func TestAssignmentLoopEndToEnd(t *testing.T) {
	w := newWorld(t)
	school := w.school("Loop School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)
	classmate := w.person("student", "student", school)
	space := w.class(teacher, school, student, classmate)

	// Teacher publishes an assignment for the class.
	code, created := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Essay 1", "instructions": "Two paragraphs on squares.", "type": "assignment",
		"max_score": "100", "is_published": true,
	}, space))
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, created)
	}
	assessment := idOf(created)
	if created["max_score"] != "100.00" {
		t.Errorf("max_score should keep DRF's decimal string format, got %v", created["max_score"])
	}

	// Student sees it.
	code, page := w.call(student, http.MethodGet, assessmentsURL, nil)
	if code != http.StatusOK || !contains(ids(page), assessment) {
		t.Fatalf("student list: %d %v", code, page)
	}

	// Student submits, once.
	code, sub := w.call(student, http.MethodPost, submissionsURL, map[string]any{
		"assessment": assessment, "answers_data": map[string]any{"essay": "My answer."},
	})
	if code != http.StatusCreated || sub["status"] != "submitted" {
		t.Fatalf("submit: %d %v", code, sub)
	}
	submission := idOf(sub)
	code, _ = w.call(student, http.MethodPost, submissionsURL, map[string]any{
		"assessment": assessment, "answers_data": map[string]any{"essay": "Again."},
	})
	if code != http.StatusConflict {
		t.Fatalf("second submission: want 409, got %d", code)
	}

	// Teacher sees the submission and grades it.
	code, subs := w.call(teacher, http.MethodGet, submissionsURL, nil)
	if code != http.StatusOK || !contains(ids(subs), submission) {
		t.Fatalf("teacher submissions: %d %v", code, subs)
	}
	code, grade := w.call(teacher, http.MethodPost, gradesURL, map[string]any{
		"submission": submission, "score": "85", "teacher_feedback": "Clear argument.",
	})
	if code != http.StatusCreated || grade["score"] != "85.00" {
		t.Fatalf("grade: %d %v", code, grade)
	}

	// Student reads their grade; the classmate sees nothing.
	code, mine := w.call(student, http.MethodGet, gradesURL, nil)
	if code != http.StatusOK || !contains(ids(mine), idOf(grade)) {
		t.Fatalf("student grades: %d %v", code, mine)
	}
	_, theirs := w.call(classmate, http.MethodGet, gradesURL, nil)
	if len(ids(theirs)) != 0 {
		t.Fatalf("classmate must not see another student's grade: %v", theirs)
	}

	// The submission is now marked graded.
	_, subs = w.call(student, http.MethodGet, submissionsURL, nil)
	results, _ := subs["results"].([]any)
	if len(results) != 1 || results[0].(map[string]any)["status"] != "graded" {
		t.Fatalf("submission should be graded: %v", subs)
	}
}

func TestDraftsAreHiddenFromStudents(t *testing.T) {
	w := newWorld(t)
	school := w.school("Draft School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)
	space := w.class(teacher, school, student)

	_, draft := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Draft", "instructions": "Not yet.", "max_score": "10", "is_published": false,
	}, space))
	_, page := w.call(student, http.MethodGet, assessmentsURL, nil)
	if contains(ids(page), idOf(draft)) {
		t.Fatal("students must not see drafts")
	}
	if code, _ := w.call(student, http.MethodGet, fmt.Sprintf("%s%d/", assessmentsURL, idOf(draft)), nil); code != http.StatusNotFound {
		t.Fatalf("draft detail for student: want 404, got %d", code)
	}
	if code, _ := w.call(student, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(draft), "answers_data": map[string]any{}}); code != http.StatusNotFound {
		t.Fatalf("submitting to a draft: want 404, got %d", code)
	}
}

func TestStudentsCannotCreateOrGrade(t *testing.T) {
	w := newWorld(t)
	school := w.school("Rules School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)

	if code, _ := w.call(student, http.MethodPost, assessmentsURL, map[string]any{"title": "Mine", "instructions": "x", "max_score": "10"}); code != http.StatusForbidden {
		t.Fatalf("student create: want 403, got %d", code)
	}
	_, a := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "A", "instructions": "x", "max_score": "10", "is_published": true}, w.class(teacher, school, student)))
	_, s := w.call(student, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}})
	if code, _ := w.call(student, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": "10"}); code != http.StatusForbidden {
		t.Fatalf("student grading: want 403, got %d", code)
	}
}

func TestGradeMustFitTheAssignment(t *testing.T) {
	w := newWorld(t)
	school := w.school("Score School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)

	_, a := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "Quiz", "instructions": "x", "max_score": "20", "is_published": true}, w.class(teacher, school, student)))
	_, s := w.call(student, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}})
	for _, score := range []string{"21", "-1", "abc"} {
		if code, _ := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": score}); code != http.StatusBadRequest {
			t.Errorf("score %s: want 400, got %d", score, code)
		}
	}
}

func TestOtherSchoolsSeeNothing(t *testing.T) {
	w := newWorld(t)
	home := w.school("Home School")
	away := w.school("Away School")
	teacher := w.person("teacher", "subject_teacher", home)
	student := w.person("student", "student", home)
	outsider := w.person("teacher", "subject_teacher", away)
	outsideStudent := w.person("student", "student", away)

	_, a := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "Private", "instructions": "x", "max_score": "10", "is_published": true}, w.class(teacher, home, student)))
	_, s := w.call(student, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}})
	_, g := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": "7"})

	if _, page := w.call(outsider, http.MethodGet, assessmentsURL, nil); contains(ids(page), idOf(a)) {
		t.Error("another school's teacher can see the assignment")
	}
	if _, page := w.call(outsider, http.MethodGet, submissionsURL, nil); contains(ids(page), idOf(s)) {
		t.Error("another school's teacher can see the submission")
	}
	if _, page := w.call(outsider, http.MethodGet, gradesURL, nil); contains(ids(page), idOf(g)) {
		t.Error("another school's teacher can see the grade")
	}
	if code, _ := w.call(outsider, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": "1"}); code != http.StatusNotFound {
		t.Errorf("another school's teacher grading: want 404, got %d", code)
	}
	if code, _ := w.call(outsideStudent, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}}); code != http.StatusNotFound {
		t.Errorf("another school's student submitting: want 404, got %d", code)
	}
}

func TestParentsSeeOnlyApprovedChildrensGrades(t *testing.T) {
	w := newWorld(t)
	school := w.school("Family School")
	teacher := w.person("teacher", "subject_teacher", school)
	child := w.person("student", "student", school)
	pendingChild := w.person("student", "student", school)
	parent := w.person("parent", "parent", school)
	w.linkParent(parent, child, "approved")
	w.linkParent(parent, pendingChild, "pending")

	_, a := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "Homework", "instructions": "x", "max_score": "10", "is_published": true}, w.class(teacher, school, child, pendingChild)))
	_, s1 := w.call(child, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}})
	_, s2 := w.call(pendingChild, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{}})
	_, g1 := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s1), "score": "9"})
	_, g2 := w.call(teacher, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s2), "score": "4"})

	_, page := w.call(parent, http.MethodGet, gradesURL, nil)
	got := ids(page)
	if !contains(got, idOf(g1)) || contains(got, idOf(g2)) {
		t.Fatalf("parent should see only the approved child's grade, got %v", got)
	}
	if code, _ := w.call(parent, http.MethodGet, gradesURL+"?student="+strconv.FormatInt(pendingChild, 10), nil); code != http.StatusForbidden {
		t.Fatalf("asking for an unapproved child's grades: want 403, got %d", code)
	}
}

func TestUnsupportedMethodsAreNotForwardedToDjango(t *testing.T) {
	w := newWorld(t)
	school := w.school("Method School")
	teacher := w.person("teacher", "subject_teacher", school)
	if code, _ := w.call(teacher, http.MethodPut, assessmentsURL+"1/", nil); code != http.StatusMethodNotAllowed {
		t.Fatalf("PUT on an owned path: want 405, got %d", code)
	}
}

func contains(list []int64, id int64) bool {
	for _, v := range list {
		if v == id {
			return true
		}
	}
	return false
}

func TestAssignmentsCarryTheirDueDate(t *testing.T) {
	w := newWorld(t)
	school := w.school("Due School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)

	due := time.Now().Add(72 * time.Hour).UTC().Truncate(time.Second)
	code, a := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "Essay", "instructions": "Write 300 words.", "is_published": true, "due_at": due.Format(time.RFC3339)}, w.class(teacher, school, student)))
	if code != http.StatusCreated {
		t.Fatalf("create with a due date: %d %v", code, a)
	}
	got, err := time.Parse(time.RFC3339, fmt.Sprint(a["due_at"]))
	if err != nil || !got.Equal(due) {
		t.Errorf("the assignment keeps its due date: %v", a["due_at"])
	}
	_, page := w.call(student, http.MethodGet, assessmentsURL, nil)
	results, _ := page["results"].([]any)
	if len(results) == 0 || results[0].(map[string]any)["due_at"] == nil {
		t.Errorf("learners see when work is due: %v", results)
	}

	past := time.Now().Add(-48 * time.Hour).Format(time.RFC3339)
	if code, body := w.call(teacher, http.MethodPost, assessmentsURL, map[string]any{"title": "Late", "instructions": "x", "due_at": past}); code != http.StatusBadRequest {
		t.Errorf("a due date in the past is refused: %d %v", code, body)
	}
	if code, _ := w.call(teacher, http.MethodPost, assessmentsURL, map[string]any{"title": "Bad", "instructions": "x", "due_at": "next Friday"}); code != http.StatusBadRequest {
		t.Errorf("an unreadable due date is refused: %d", code)
	}
	if code, body := w.call(teacher, http.MethodPost, assessmentsURL, map[string]any{"title": "Open", "instructions": "x"}); code != http.StatusCreated || body["due_at"] != nil {
		t.Errorf("an assignment may have no due date: %d %v", code, body["due_at"])
	}
}

func TestLearnersSeeOnlyWorkSetForTheirOwnClasses(t *testing.T) {
	w := newWorld(t)
	school := w.school("Classes School")
	teacher := w.person("teacher", "subject_teacher", school)
	inClass := w.person("student", "student", school)
	otherClass := w.person("student", "student", school)
	noClass := w.person("student", "student", school)
	parent := w.person("parent", "", 0)
	w.linkParent(parent, inClass, "approved")
	space := w.class(teacher, school, inClass)
	w.class(teacher, school, otherClass)

	code, set := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "For 3A", "instructions": "x", "max_score": "10", "is_published": true,
	}, space))
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, set)
	}
	_, unset := w.call(teacher, http.MethodPost, assessmentsURL, map[string]any{
		"title": "For nobody yet", "instructions": "x", "max_score": "10", "is_published": false,
	})
	// Published work for no class can't be made any more, but older work like it exists.
	if _, err := w.pool.Exec(context.Background(), `UPDATE assessments_assessment SET is_published = true WHERE id = $1`, idOf(unset)); err != nil {
		t.Fatal(err)
	}
	detail := func(id int64) string { return fmt.Sprintf("%s%d/", assessmentsURL, id) }

	// The learner in the class sees it and can hand it in; work set for no class reaches no learner.
	_, page := w.call(inClass, http.MethodGet, assessmentsURL, nil)
	if !contains(ids(page), idOf(set)) || contains(ids(page), idOf(unset)) {
		t.Errorf("the class's learner sees its work only: %v", ids(page))
	}
	if code, _ := w.call(inClass, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(set), "answers_data": map[string]any{}}); code != http.StatusCreated {
		t.Errorf("handing it in: %d", code)
	}
	// Learners at the same school outside the class see nothing of it.
	for name, learner := range map[string]int64{"another class": otherClass, "no class": noClass} {
		_, page := w.call(learner, http.MethodGet, assessmentsURL, nil)
		if len(ids(page)) != 0 {
			t.Errorf("%s: sees %v", name, ids(page))
		}
		if code, _ := w.call(learner, http.MethodGet, detail(idOf(set)), nil); code != http.StatusNotFound {
			t.Errorf("%s: detail %d", name, code)
		}
		if code, _ := w.call(learner, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(set), "answers_data": map[string]any{}}); code != http.StatusNotFound {
			t.Errorf("%s: handing it in %d", name, code)
		}
	}
	// A learner who joined a teacher's own class space, with no school class behind it, sees work set for it.
	joined := w.person("student", "student", 0)
	var personal int64
	if err := w.pool.QueryRow(context.Background(), `INSERT INTO teacher_class_spaces (teacher_id, title, join_code, personal) VALUES ($1, 'Tutoring', $2, true) RETURNING id`,
		teacher, suffix()[:6]).Scan(&personal); err != nil {
		t.Fatal(err)
	}
	if _, err := w.pool.Exec(context.Background(), `INSERT INTO teacher_class_space_members (space_id, student_id) VALUES ($1, $2)`, personal, joined); err != nil {
		t.Fatal(err)
	}
	_, tutoring := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Tutoring work", "instructions": "x", "max_score": "10", "is_published": true,
	}, personal))
	if _, page := w.call(joined, http.MethodGet, assessmentsURL, nil); !contains(ids(page), idOf(tutoring)) || contains(ids(page), idOf(set)) {
		t.Errorf("the space's member sees its work only: %v", ids(page))
	}

	// A parent sees the work set for their child's classes.
	if _, page := w.call(parent, http.MethodGet, assessmentsURL, nil); !contains(ids(page), idOf(set)) || contains(ids(page), idOf(unset)) {
		t.Errorf("the parent sees their child's class work: %v", ids(page))
	}
	// The teacher still sees both.
	if _, page := w.call(teacher, http.MethodGet, assessmentsURL, nil); !contains(ids(page), idOf(set)) || !contains(ids(page), idOf(unset)) {
		t.Errorf("the teacher sees their work: %v", ids(page))
	}
}

func TestTeachersSetWorkOnlyForTheirOwnClasses(t *testing.T) {
	w := newWorld(t)
	school := w.school("Own Classes School")
	teacher := w.person("teacher", "subject_teacher", school)
	colleague := w.person("teacher", "subject_teacher", school)
	theirs := w.class(colleague, school)
	body := map[string]any{"title": "Mine", "instructions": "x", "max_score": "10", "is_published": true}
	for name, spaces := range map[string][]int64{"a colleague's class": {theirs}, "no such class": {theirs + 100000}} {
		if code, _ := w.call(teacher, http.MethodPost, assessmentsURL, setFor(body, spaces...)); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d", name, code)
		}
	}
}

func TestAssignmentsKeepTheSupportTheirTeacherChose(t *testing.T) {
	w := newWorld(t)
	school := w.school("Support School")
	teacher := w.person("teacher", "subject_teacher", school)
	space := w.class(teacher, school, w.person("student", "student", school))
	set := func(guidance any) (int, map[string]any) {
		body := setFor(map[string]any{"title": "Garden", "instructions": "x", "max_score": "10", "is_published": true}, space)
		body["builder_config"].(map[string]any)["guidance"] = guidance
		return w.call(teacher, http.MethodPost, assessmentsURL, body)
	}
	if code, body := set(map[string]any{"mode": "guided", "prompts": map[string]string{"plan": "Which shapes will you try?"}}); code != http.StatusCreated {
		t.Errorf("guided work = %d %v", code, body)
	}
	for name, bad := range map[string]any{
		"no such support":       map[string]any{"mode": "lots"},
		"prompts under exam":    map[string]any{"mode": "exam", "prompts": map[string]string{"plan": "Try a square."}},
		"a step nobody has":     map[string]any{"mode": "guided", "prompts": map[string]string{"guess": "x"}},
		"words, not guidance":   "guided",
		"a prompt far too long": map[string]any{"mode": "guided", "prompts": map[string]string{"plan": strings.Repeat("a", 301)}},
	} {
		if code, _ := set(bad); code != http.StatusBadRequest {
			t.Errorf("%s = %d, want 400", name, code)
		}
	}
}

func TestTeachersCanListOnlyTheWorkTheySet(t *testing.T) {
	w := newWorld(t)
	school := w.school("Mine School")
	teacher := w.person("teacher", "subject_teacher", school)
	colleague := w.person("teacher", "subject_teacher", school)
	head := w.person("teacher", "headteacher", school)
	student := w.person("student", "student", school)
	mySpace := w.class(teacher, school, student)
	theirSpace := w.class(colleague, school, student)

	_, mine := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Mine", "instructions": "Mine.", "max_score": "10", "is_published": true,
	}, mySpace))
	_, theirs := w.call(colleague, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Theirs", "instructions": "Theirs.", "max_score": "10", "is_published": true,
	}, theirSpace))

	// Without ?mine a teacher still sees no colleague's class work (A87); the head teacher sees the school's.
	_, all := w.call(teacher, http.MethodGet, assessmentsURL, nil)
	if !contains(ids(all), idOf(mine)) || contains(ids(all), idOf(theirs)) {
		t.Fatalf("a teacher sees the work of the classes they teach: %v", ids(all))
	}
	_, led := w.call(head, http.MethodGet, assessmentsURL, nil)
	if !contains(ids(led), idOf(mine)) || !contains(ids(led), idOf(theirs)) {
		t.Fatalf("the head teacher sees the school's work: %v", ids(led))
	}
	_, own := w.call(teacher, http.MethodGet, assessmentsURL+"?mine=1", nil)
	if !contains(ids(own), idOf(mine)) || contains(ids(own), idOf(theirs)) {
		t.Fatalf("?mine=1 should list only the teacher's own work: %v", ids(own))
	}
	if count, _ := own["count"].(float64); int(count) != 1 {
		t.Fatalf("?mine=1 count: want 1, got %v", own["count"])
	}
}

// A hand-in keeps what the learner wrote and nothing the server alone may say about it. The audit of 24 December 2026
// (F-07) handed in a wrong answer with ai_suggested_score beside it and the teacher's queue showed the work as scored.
func TestAHandInKeepsNoFieldTheServerOwns(t *testing.T) {
	w := newWorld(t)
	school := w.school("Hand-in School")
	teacher := w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)
	space := w.class(teacher, school, student)
	code, created := w.call(teacher, http.MethodPost, assessmentsURL, setFor(map[string]any{
		"title": "Profit and loss", "instructions": "Work out the profit.", "type": "assignment", "max_score": "20", "is_published": true,
	}, space))
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, created)
	}
	code, sub := w.call(student, http.MethodPost, submissionsURL, map[string]any{
		"assessment":   idOf(created),
		"answers_data": map[string]any{"text": "Profit is 50%", "ai_suggested_score": 20, "avatar_key": "teacher-grading/amina.png"},
	})
	if code != http.StatusCreated {
		t.Fatalf("submit: %d %v", code, sub)
	}
	var kept map[string]any
	var raw []byte
	if err := w.pool.QueryRow(context.Background(), `SELECT answers_data FROM assessments_submission WHERE id = $1`, idOf(sub)).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &kept); err != nil {
		t.Fatal(err)
	}
	if kept["text"] != "Profit is 50%" {
		t.Errorf("the learner's own answer was not kept: %v", kept)
	}
	for _, key := range []string{"ai_suggested_score", "avatar_key"} {
		if _, ok := kept[key]; ok {
			t.Errorf("the hand-in kept %q, which only the server may write", key)
		}
	}
	if answers, _ := sub["answers_data"].(map[string]any); answers["ai_suggested_score"] != nil {
		t.Errorf("the answer to the hand-in still carries the score: %v", answers)
	}
}

// A colleague reads another teacher's assignment, its hand-ins and its marks only when they teach its subject to the
// class or lead the school (acceptance audit A87).
func TestAColleagueReadsOnlyTheWorkOfClassesTheyTeachOrLead(t *testing.T) {
	w := newWorld(t)
	school := w.school("Staff Room School")
	author, colleague := w.person("teacher", "subject_teacher", school), w.person("teacher", "subject_teacher", school)
	head, partner := w.person("teacher", "headteacher", school), w.person("teacher", "subject_teacher", school)
	student := w.person("student", "student", school)
	space := w.class(author, school, student)
	_, draft := w.call(author, http.MethodPost, assessmentsURL, map[string]any{"title": "Draft", "instructions": "x", "max_score": "10", "is_published": false})
	_, a := w.call(author, http.MethodPost, assessmentsURL, setFor(map[string]any{"title": "Fractions", "instructions": "x", "max_score": "10", "is_published": true}, space))
	_, s := w.call(student, http.MethodPost, submissionsURL, map[string]any{"assessment": idOf(a), "answers_data": map[string]any{"essay": "Mine."}})
	_, g := w.call(author, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": "7"})

	// The partner takes the class over on the timetable's word: it is their subject class now.
	if _, err := w.pool.Exec(t.Context(), `UPDATE classes_class SET teacher_id = $1 WHERE id = (SELECT class_id FROM teacher_class_spaces WHERE id = $2)`, partner, space); err != nil {
		t.Fatal(err)
	}
	for who, may := range map[int64]bool{author: true, colleague: false, head: true, partner: true} {
		one := http.StatusNotFound
		if may {
			one = http.StatusOK
		}
		if code, _ := w.call(who, http.MethodGet, fmt.Sprintf("%s%d/", assessmentsURL, idOf(a)), nil); code != one {
			t.Errorf("person %d opens the assignment = %d, want %d", who, code, one)
		}
		for url, id := range map[string]int64{assessmentsURL: idOf(a), submissionsURL: idOf(s), gradesURL: idOf(g)} {
			if _, page := w.call(who, http.MethodGet, url, nil); contains(ids(page), id) != may {
				t.Errorf("person %d finds it at %s = %v, want %v", who, url, !may, may)
			}
		}
		if code, _ := w.call(who, http.MethodGet, fmt.Sprintf("%s%d/", assessmentsURL, idOf(draft)), nil); (code == http.StatusOK) != (who == author) {
			t.Errorf("person %d opens a draft = %d", who, code)
		}
	}
	if code, _ := w.call(colleague, http.MethodPost, gradesURL, map[string]any{"submission": idOf(s), "score": "1"}); code != http.StatusNotFound {
		t.Errorf("a colleague marks work they don't teach = %d", code)
	}
}
