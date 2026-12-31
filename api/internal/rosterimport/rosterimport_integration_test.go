package rosterimport_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/family"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/rosterimport"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// sentInvites records the invitation emails instead of sending them.
type sentInvites struct{ to []string }

func (s *sentInvites) SendInvite(_ context.Context, who institutions.Invitee, _, _ string) {
	s.to = append(s.to, who.Email)
}

func rosterWorld(t *testing.T) (*testkit.World, *sentInvites) {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	w.Auth.Mount(r)
	invites := &sentInvites{}
	rosterimport.NewHandler(w.Pool, w.Auth.RequireUser, institutions.NewPostgresStore(w.Pool), invites, family.NewPostgresStore(w.Pool)).Mount(r)
	w.Router = r
	return w, invites
}

func base(school int64) string { return fmt.Sprintf("/api/v1/schools/%d/roster-imports/", school) }

// upload sends a roster file as the page does: the file and who it lists.
func upload(t *testing.T, w *testkit.World, user, school int64, audience, name, body string) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	if err := form.WriteField("audience", audience); err != nil {
		t.Fatal(err)
	}
	f, err := form.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.Write([]byte(body)); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, base(school), &buf)
	req.Header.Set("Content-Type", form.FormDataContentType())
	code, raw := w.Raw(user, req)
	var out map[string]any
	_ = json.Unmarshal([]byte(raw), &out)
	return code, out
}

func page(t *testing.T, w *testkit.World, user, school int64) map[string]any {
	t.Helper()
	code, out := w.Call(user, http.MethodGet, base(school), nil)
	if code != http.StatusOK {
		t.Fatalf("roster page: %d %v", code, out)
	}
	return out
}

func openImport(t *testing.T, w *testkit.World, user, school int64) map[string]any {
	t.Helper()
	open, _ := page(t, w, user, school)["open"].(map[string]any)
	if open == nil {
		t.Fatal("no open import")
	}
	return open
}

func summary(open map[string]any) map[string]int {
	out := map[string]int{}
	for k, v := range open["summary"].(map[string]any) {
		out[k] = int(v.(float64))
	}
	return out
}

// statuses is each listed row's status by its first name.
func statuses(open map[string]any) map[string]string {
	out := map[string]string{}
	for _, r := range open["rows"].([]any) {
		row := r.(map[string]any)
		out[row["first"].(string)] = row["status"].(string)
	}
	return out
}

func rowNumber(t *testing.T, open map[string]any, first string) float64 {
	t.Helper()
	for _, r := range open["rows"].([]any) {
		if row := r.(map[string]any); row["first"] == first {
			return row["n"].(float64)
		}
	}
	t.Fatalf("no row for %s", first)
	return 0
}

const header = "First Name,Last Name,Date of Birth,Gender,Class,Parent Phone,Parent Email\n"

// school makes a verified school, its headteacher, and a learner already there (Peter Opio, born 14 September 2014).
func school(t *testing.T, w *testkit.World) (int64, int64) {
	t.Helper()
	id := w.School("Roster School")
	head := w.Person("teacher", "headteacher", id)
	peter := w.Person("student", "student", id)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE accounts_user SET full_name = 'Peter Opio', date_of_birth = '2014-09-14' WHERE id = $1`, peter); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = w.Pool.Exec(context.Background(), `DELETE FROM sms_outbox WHERE school_id = $1`, id) })
	return id, head
}

const sampleFile = header +
	"Daniel,Okello,2015-03-12,Male,P4A,+256 772 123 456,daniel.okello@gmail.com\n" +
	"John,Achieng,2015-11-05,Male,P4B,+256 701 234 567,\n" +
	"Peter,Opio,14/09/2014,M,P4C,+256 700 112 233,peter.opio@gmail.com\n" +
	",Akello,2015-01-01,Female,P4A,,\n" +
	"Grace,Akol,2015-06-18,Female,P4C,+256 778 998 877,grace.akol@gmail.com\n"

func TestAnUploadedFileIsMappedReadAndSummedUp(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	code, out := upload(t, w, head, id, "students", "Primary 4 Students.csv", sampleFile)
	if code != http.StatusCreated {
		t.Fatalf("upload: %d %v", code, out)
	}
	open := openImport(t, w, head, id)
	if open["file_name"] != "Primary 4 Students.csv" || open["audience"] != "students" || int(open["file_bytes"].(float64)) != len(sampleFile) {
		t.Errorf("file: %v %v %v", open["file_name"], open["audience"], open["file_bytes"])
	}
	mapping := open["mapping"].([]any)
	if len(mapping) != 7 || mapping[4].(map[string]any)["column"] != "Class" || mapping[4].(map[string]any)["field"] != rosterimport.FieldClass {
		t.Errorf("mapping: %v", mapping)
	}
	want := map[string]int{"total": 5, "ready": 2, "review": 1, "duplicates": 1, "missing": 1}
	if got := summary(open); !maps(got, want) {
		t.Errorf("summary: %v", got)
	}
	// The row with no first name is counted, not listed.
	wantStatus := map[string]string{"Daniel": "ready", "John": "missing_email", "Peter": "duplicate", "Grace": "ready"}
	if got := statuses(open); !maps(got, wantStatus) {
		t.Errorf("statuses: %v", got)
	}
	fields := page(t, w, head, id)["fields"].([]any)
	if len(fields) != len(rosterimport.Fields) {
		t.Errorf("fields: %v", fields)
	}
}

func maps[K comparable, V comparable](a, b map[K]V) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if b[k] != v {
			return false
		}
	}
	return true
}

func TestUploadsMapleCantReadAreRefused(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	if code, out := upload(t, w, head, id, "students", "notes.txt", "hello"); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "CSV") {
		t.Errorf("a text file: %d %v", code, out)
	}
	if code, out := upload(t, w, head, id, "pupils", "a.csv", sampleFile); code != http.StatusBadRequest {
		t.Errorf("an unknown audience: %d %v", code, out)
	}
}

func TestFixingAnEmailMakesARowReadyAndRemovingAProblemRowCountsAnError(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	upload(t, w, head, id, "students", "p4.csv", sampleFile)
	open := openImport(t, w, head, id)
	path := fmt.Sprintf("%s%v/rows/%v/", base(id), open["id"], rowNumber(t, open, "John"))
	if code, out := w.Call(head, http.MethodPatch, path, map[string]any{"fixes": map[string]string{rosterimport.FieldEmail: "not-an-email"}}); code != http.StatusOK {
		t.Fatalf("a bad fix: %d %v", code, out)
	}
	if got := statuses(openImport(t, w, head, id))["John"]; got != "check" {
		t.Errorf("a bad email made the row %s", got)
	}
	if code, out := w.Call(head, http.MethodPatch, path, map[string]any{"fixes": map[string]string{rosterimport.FieldEmail: "J.Achieng@Gmail.com"}}); code != http.StatusOK {
		t.Fatalf("fix: %d %v", code, out)
	}
	open = openImport(t, w, head, id)
	if statuses(open)["John"] != "ready" || summary(open)["ready"] != 3 || summary(open)["review"] != 0 {
		t.Errorf("after the fix: %v %v", statuses(open), summary(open))
	}
	if code, out := w.Call(head, http.MethodPatch, path, map[string]any{"fixes": map[string]string{"Favourite Colour": "red"}}); code != http.StatusBadRequest {
		t.Errorf("an unknown field: %d %v", code, out)
	}

	peter := rowNumber(t, open, "Peter")
	code, out := w.Call(head, http.MethodPost, fmt.Sprintf("%s%v/remove/", base(id), open["id"]), map[string]any{"rows": []float64{peter}})
	if code != http.StatusOK || out["removed"].(float64) != 1 {
		t.Fatalf("remove: %d %v", code, out)
	}
	open = openImport(t, w, head, id)
	if _, listed := statuses(open)["Peter"]; listed || summary(open)["duplicates"] != 0 {
		t.Errorf("after removing: %v %v", statuses(open), summary(open))
	}
	var errs int
	if err := w.Pool.QueryRow(t.Context(), `SELECT error_count FROM roster_imports WHERE id = $1`, int64(open["id"].(float64))).Scan(&errs); err != nil || errs != 1 {
		t.Errorf("errors counted: %d %v", errs, err)
	}
}

func TestChangingTheMappingRereadsTheRowsAndResetGoesBack(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	upload(t, w, head, id, "students", "p4.csv", sampleFile)
	open := openImport(t, w, head, id)
	mapping := func(o map[string]any) []string {
		var out []string
		for _, m := range o["mapping"].([]any) {
			out = append(out, m.(map[string]any)["field"].(string))
		}
		return out
	}
	changed := mapping(open)
	changed[6] = rosterimport.FieldSkip
	path := fmt.Sprintf("%s%v/mapping/", base(id), open["id"])
	if code, out := w.Call(head, http.MethodPut, path, map[string]any{"mapping": changed}); code != http.StatusOK {
		t.Fatalf("map: %d %v", code, out)
	}
	open = openImport(t, w, head, id)
	if s := summary(open); s["ready"] != 0 || s["review"] != 3 {
		t.Errorf("with no email column: %v", s)
	}
	twice := slices.Clone(changed)
	twice[6] = rosterimport.FieldFirst
	if code, out := w.Call(head, http.MethodPut, path, map[string]any{"mapping": twice}); code != http.StatusBadRequest {
		t.Errorf("a field filled twice: %d %v", code, out)
	}
	if code, out := w.Call(head, http.MethodPut, path, map[string]any{"reset": true}); code != http.StatusOK {
		t.Fatalf("reset: %d %v", code, out)
	}
	if got := mapping(openImport(t, w, head, id)); got[6] != rosterimport.FieldEmail {
		t.Errorf("after reset: %v", got)
	}
}

func TestImportingLearnersAddsThemToTheSchoolAndTheirClassThenTheImportIsDone(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	class := w.Class(id, head)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE classes_class SET title = 'Primary 4A' WHERE id = $1`, class); err != nil {
		t.Fatal(err)
	}
	upload(t, w, head, id, "students", "Primary 4 Students.csv", sampleFile)
	open := openImport(t, w, head, id)
	importPath := fmt.Sprintf("%s%v/import/", base(id), open["id"])
	daniel, john := rowNumber(t, open, "Daniel"), rowNumber(t, open, "John")
	code, out := w.Call(head, http.MethodPost, importPath, map[string]any{"rows": []float64{daniel, john}})
	if code != http.StatusOK || out["imported"].(float64) != 1 || out["skipped"].(float64) != 1 {
		t.Fatalf("import: %d %v", code, out)
	}
	var learner int64
	var name, dob, role string
	var enrolled bool
	err := w.Pool.QueryRow(t.Context(), `SELECT u.id, u.full_name, u.date_of_birth::text, m.role,
			EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.student_id = u.id AND e.enrolled_class_id = $2)
		FROM roster_import_rows r JOIN accounts_user u ON u.id = r.person_id
		JOIN institutions_institutionmembership m ON m.user_id = u.id AND m.institution_id = $3
		WHERE r.import_id = $1 AND r.state = 'imported'`, int64(open["id"].(float64)), class, id).Scan(&learner, &name, &dob, &role, &enrolled)
	if err != nil {
		t.Fatal(err)
	}
	w.Track(learner)
	if name != "Daniel Okello" || dob != "2015-03-12" || role != "student" || !enrolled {
		t.Errorf("learner: %s %s %s enrolled=%v", name, dob, role, enrolled)
	}
	// The number the row gives is the one the school later asks the parent to pay on (Edwin, 31 December 2026).
	var phone string
	if err := w.Pool.QueryRow(t.Context(), `SELECT phone FROM school_parent_phones WHERE school_id = $1 AND learner_id = $2`, id, learner).Scan(&phone); err != nil || phone != "+256772123456" {
		t.Errorf("the parent's number = %q (%v), want +256772123456", phone, err)
	}
	if o := openImport(t, w, head, id); summary(o)["ready"] != 1 || o["imported"].(float64) != 1 {
		t.Errorf("after one: %v %v", summary(o), o["imported"])
	}

	grace := rowNumber(t, openImport(t, w, head, id), "Grace")
	if _, out := w.Call(head, http.MethodPost, importPath, map[string]any{"rows": []float64{grace}}); out["imported"].(float64) != 1 {
		t.Fatalf("import Grace: %v", out)
	}
	trackImported(t, w, int64(open["id"].(float64)))
	// John (no email) and Peter (already here) are left; removing them finishes the import. Its errors are those two
	// and the row with no first name, which could never be imported.
	peter := rowNumber(t, openImport(t, w, head, id), "Peter")
	w.Call(head, http.MethodPost, fmt.Sprintf("%s%v/remove/", base(id), open["id"]), map[string]any{"rows": []float64{john, peter}})
	after := page(t, w, head, id)
	if after["open"] != nil {
		t.Fatalf("the import is still open: %v", after["open"])
	}
	recent := after["recent"].([]any)
	if len(recent) != 1 {
		t.Fatalf("recent: %v", recent)
	}
	done := recent[0].(map[string]any)
	if done["file_name"] != "Primary 4 Students.csv" || done["imported"].(float64) != 2 || done["errors"].(float64) != 3 {
		t.Errorf("finished import: %v", done)
	}
}

// Audit J01e: a file naming a class the school calls something else, or doesn't have, left its learners in no class and
// said nothing about it.
func TestImportedLearnersJoinTheClassesOfTheirStreamAndTheSchoolHearsWhoHasNone(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	class := func(title, level string, stream int64) int64 {
		var made int64
		if err := w.Pool.QueryRow(t.Context(), `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, description, is_stream, stream_id, institution_subject_id)
			SELECT $1, 'institution', true, now(), l.id, $2, $3, '', $4::bigint = 0, NULLIF($4::bigint, 0),
			       CASE WHEN $4::bigint <> 0 THEN (SELECT s.id FROM institutions_institutionsubject s WHERE s.institution_id = $2) END
			  FROM curriculum_classlevel l WHERE l.name = $5 RETURNING id`, title, id, head, stream, level).Scan(&made); err != nil {
			t.Fatal(err)
		}
		return made
	}
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		SELECT true, '', $1, s.id FROM curriculum_subject s JOIN curriculum_subjectcombination x ON x.subject_id = s.id
		  JOIN curriculum_classlevel l ON l.id = x.class_level_id WHERE s.name = 'Mathematics' AND l.name = 'S1'`, id); err != nil {
		t.Fatal(err)
	}
	blue := class("S1 Blue", "S1", 0)
	maths := class("Mathematics S1 Blue", "S1", blue)
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM classes_classenrollment WHERE enrolled_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM classes_class WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`,
		} {
			if _, err := w.Pool.Exec(context.Background(), q, id); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	upload(t, w, head, id, "students", "New learners.csv", header+
		"Moses,Kato,2013-03-12,Male,Senior 1,,moses.kato@gmail.com\n"+
		"Ruth,Apio,2012-11-05,Female,S2,,ruth.apio@gmail.com\n"+
		"Tom,Okot,2012-11-06,Male,,,tom.okot@gmail.com\n")
	open := openImport(t, w, head, id)
	rows := []float64{rowNumber(t, open, "Moses"), rowNumber(t, open, "Ruth"), rowNumber(t, open, "Tom")}
	code, out := w.Call(head, http.MethodPost, fmt.Sprintf("%s%v/import/", base(id), open["id"]), map[string]any{"rows": rows})
	trackImported(t, w, int64(open["id"].(float64)))
	if code != http.StatusOK || out["imported"] != 3.0 || out["no_class"] != 2.0 {
		t.Fatalf("import: %d %v", code, out)
	}
	if want := "Imported 3 students. 2 are in no class yet: your school has no class called S2. Put them in one from Learners in your school."; out["detail"] != want {
		t.Errorf("the school hears who was left out:\n %v\n want %s", out["detail"], want)
	}
	var in []int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT array_agg(e.enrolled_class_id ORDER BY e.enrolled_class_id) FROM classes_classenrollment e
		JOIN accounts_user u ON u.id = e.student_id JOIN roster_import_rows r ON r.person_id = u.id
		WHERE r.import_id = $1 AND e.status = 'active'`, int64(open["id"].(float64))).Scan(&in); err != nil {
		t.Fatal(err)
	}
	if len(in) != 2 || in[0] != blue || in[1] != maths {
		t.Errorf("Senior 1 is the school's only S1 class, with its core subjects: %v, want %v", in, []int64{blue, maths})
	}
}

// trackImported removes the accounts an import made when the test ends.
func trackImported(t *testing.T, w *testkit.World, imp int64) {
	t.Helper()
	rows, err := w.Pool.Query(t.Context(), `SELECT person_id FROM roster_import_rows WHERE import_id = $1 AND person_id IS NOT NULL`, imp)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		w.Track(id)
	}
}

func TestParentClaimCodesForImportedLearnersArePrintedOrTexted(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	upload(t, w, head, id, "students", "p4.csv", sampleFile)
	open := openImport(t, w, head, id)
	imp := int64(open["id"].(float64))
	codesPath := fmt.Sprintf("%s%d/claim-codes/", base(id), imp)
	if code, out := w.Call(head, http.MethodPost, codesPath, map[string]any{"send": "print"}); code != http.StatusConflict {
		t.Errorf("codes before anyone is imported: %d %v", code, out)
	}
	daniel, grace := rowNumber(t, open, "Daniel"), rowNumber(t, open, "Grace")
	w.Call(head, http.MethodPost, fmt.Sprintf("%s%d/import/", base(id), imp), map[string]any{"rows": []float64{daniel, grace}})
	trackImported(t, w, imp)

	code, out := w.Call(head, http.MethodPost, codesPath, map[string]any{"send": "print", "rows": []float64{daniel}})
	if code != http.StatusOK {
		t.Fatalf("print: %d %v", code, out)
	}
	cards := out["codes"].([]any)
	if len(cards) != 1 {
		t.Fatalf("cards: %v", cards)
	}
	card := cards[0].(map[string]any)
	if card["learner"] != "Daniel Okello" || len(card["code"].(string)) != 9 || card["phone"] != "+256 772 123 456" {
		t.Errorf("card: %v", card)
	}

	// Printing the card again ends the lost one (acceptance audit A104), and says so.
	live := func() (n int) {
		t.Helper()
		if err := w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM parent_claim_codes WHERE school_id = $1 AND claimed_at IS NULL AND expires_at > now()`, id).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if out["detail"] != "Parent Claim cards ready for 1 family." || live() != 1 {
		t.Errorf("the first card: %v, %d live codes", out["detail"], live())
	}
	if _, out = w.Call(head, http.MethodPost, codesPath, map[string]any{"send": "print", "rows": []float64{daniel}}); live() != 1 ||
		out["detail"] != "Parent Claim cards ready for 1 family. The codes they had before no longer work." {
		t.Errorf("the card printed again: %v, %d live codes", out["detail"], live())
	}

	// A text beside the card ends nothing: two parents can hold a code each.
	defer func() {
		if live() != 3 {
			t.Errorf("a printed code and two texted ones: %d", live())
		}
	}()
	code, out = w.Call(head, http.MethodPost, codesPath, map[string]any{"send": "sms"})
	if code != http.StatusOK || out["sent"].(float64) != 2 {
		t.Fatalf("sms: %d %v", code, out)
	}
	var texts int
	var body string
	if err := w.Pool.QueryRow(t.Context(), `SELECT count(*), max(body) FROM sms_outbox WHERE school_id = $1 AND purpose = 'claim_code'`, id).Scan(&texts, &body); err != nil {
		t.Fatal(err)
	}
	if texts != 2 || !strings.Contains(body, "claim code") {
		t.Errorf("texts: %d %q", texts, body)
	}
}

func TestANewFileReplacesTheOpenImport(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	upload(t, w, head, id, "students", "first.csv", sampleFile)
	first := openImport(t, w, head, id)["id"]
	upload(t, w, head, id, "students", "second.csv", header+"Mary,Atim,2015-07-21,Female,P4A,+256 704 987 321,mary.atim@gmail.com\n")
	open := openImport(t, w, head, id)
	if open["id"] == first || open["file_name"] != "second.csv" || summary(open)["total"] != 1 {
		t.Errorf("open: %v", open)
	}
}

func TestAddingSomeoneByHandAddsARowToTheImport(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	// With no file open, the row starts an import of its own.
	code, out := w.Call(head, http.MethodPost, base(id)+"rows/", map[string]any{"audience": "students", "fields": map[string]string{
		rosterimport.FieldFirst: "Sarah", rosterimport.FieldLast: "Nabwire", rosterimport.FieldEmail: "sarah.nabwire@gmail.com",
	}})
	if code != http.StatusCreated {
		t.Fatalf("add: %d %v", code, out)
	}
	open := openImport(t, w, head, id)
	if statuses(open)["Sarah"] != "ready" || summary(open)["total"] != 1 || open["file_name"] != "Added by hand" {
		t.Errorf("open: %v", open)
	}
	if code, out := w.Call(head, http.MethodPost, base(id)+"rows/", map[string]any{"audience": "students", "fields": map[string]string{rosterimport.FieldFirst: "Ann"}}); code != http.StatusBadRequest {
		t.Errorf("no last name: %d %v", code, out)
	}
}

func TestTeachersAreInvitedByEmail(t *testing.T) {
	w, invites := rosterWorld(t)
	id, head := school(t, w)
	email := "new.teacher." + fmt.Sprint(id) + "@example.ug"
	upload(t, w, head, id, "teachers", "staff.csv", "First Name,Last Name,Email\nRuth,Namaganda,"+email+"\n")
	open := openImport(t, w, head, id)
	code, out := w.Call(head, http.MethodPost, fmt.Sprintf("%s%v/import/", base(id), open["id"]), map[string]any{"rows": []float64{rowNumber(t, open, "Ruth")}})
	if code != http.StatusOK || out["imported"].(float64) != 1 {
		t.Fatalf("import: %d %v", code, out)
	}
	trackImported(t, w, int64(open["id"].(float64)))
	if !slices.Contains(invites.to, email) {
		t.Errorf("invited: %v", invites.to)
	}
	var role, status, name string
	if err := w.Pool.QueryRow(t.Context(), `SELECT m.role, m.status, u.full_name FROM institutions_institutionmembership m JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND u.email = $2`, id, email).Scan(&role, &status, &name); err != nil {
		t.Fatal(err)
	}
	if role != "subject_teacher" || status != "pending" || name != "Ruth Namaganda" {
		t.Errorf("membership: %s %s %s", role, status, name)
	}
}

func TestOnlyTheSchoolsAdmissionsStaffUseTheRosterManager(t *testing.T) {
	w, _ := rosterWorld(t)
	id, _ := school(t, w)
	teacher := w.Person("teacher", "class_teacher", id)
	if code, _ := w.Call(teacher, http.MethodGet, base(id), nil); code != http.StatusForbidden {
		t.Errorf("a teacher read the roster: %d", code)
	}
	other := w.School("Other School")
	otherHead := w.Person("teacher", "headteacher", other)
	if code, _ := upload(t, w, otherHead, id, "students", "p4.csv", sampleFile); code != http.StatusForbidden {
		t.Errorf("another school's head uploaded: %d", code)
	}
	registrar := w.Person("teacher", "registrar", id)
	if code, _ := w.Call(registrar, http.MethodGet, base(id), nil); code != http.StatusOK {
		t.Errorf("the registrar was refused: %d", code)
	}
}

// Every wrong detail of a row is said, and the row isn't imported until it is put right (acceptance audit A14): a birthday
// that is no date and a class there is none of were dropped without a word.
func TestARowWithAWrongBirthdayOrClassIsRefusedAndSaysWhy(t *testing.T) {
	w, _ := rosterWorld(t)
	id, head := school(t, w)
	upload(t, w, head, id, "students", "New learners.csv", header+
		"Moses,Kato,31/02/2007,Male,S9,,\n"+
		"Ruth,Apio,2012-11-05,Female,S40,,ruth.apio@gmail.com\n"+
		"Tom,Okot,2912-11-06,Male,P4 Blue,,tom.okot@gmail.com\n")
	open := openImport(t, w, head, id)
	if got := statuses(open); !maps(got, map[string]string{"Moses": "check", "Ruth": "check", "Tom": "check"}) {
		t.Fatalf("statuses: %v", got)
	}
	if summary(open)["review"] != 3 {
		t.Errorf("all three need review: %v", summary(open))
	}
	want := map[string]string{
		"Moses": "Date of Birth: 31/02/2007 is not a date. Write it like 2014-09-14.; Class / Grade: There is no class called S9.; Parent Email: Needs a parent email before it can be imported.; ",
		"Ruth":  "Class / Grade: There is no class called S40.; ",
		"Tom":   "Date of Birth: 2912-11-06 can't be a birthday.; ",
	}
	for _, r := range open["rows"].([]any) {
		row, said := r.(map[string]any), ""
		for _, p := range row["problems"].([]any) {
			said += fmt.Sprintf("%v: %v; ", p.(map[string]any)["field"], p.(map[string]any)["why"])
		}
		if first := row["first"].(string); said != want[first] {
			t.Errorf("%s:\n got %s\nwant %s", first, said, want[first])
		}
	}
	rows := []float64{rowNumber(t, open, "Moses"), rowNumber(t, open, "Ruth"), rowNumber(t, open, "Tom")}
	if _, out := w.Call(head, http.MethodPost, fmt.Sprintf("%s%v/import/", base(id), open["id"]), map[string]any{"rows": rows}); out["imported"] != 0.0 {
		t.Errorf("none is imported: %v", out)
	}
	path := fmt.Sprintf("%s%v/rows/%v/", base(id), open["id"], rowNumber(t, open, "Ruth"))
	w.Call(head, http.MethodPatch, path, map[string]any{"fixes": map[string]string{rosterimport.FieldClass: "Senior 1"}})
	if got := statuses(openImport(t, w, head, id))["Ruth"]; got != "ready" {
		t.Errorf("with a class there is: %s", got)
	}
}
