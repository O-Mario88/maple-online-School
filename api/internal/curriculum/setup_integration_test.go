package curriculum

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// setupWorld mounts the set-up routes on a test world.
func setupWorld(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewSetupHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

// ugandaClass finds a Uganda class level by name and the first two subjects it offers, from the seeded curriculum.
func ugandaClass(t *testing.T, w *testkit.World, class string) (track, level int64, subjects []int64) {
	t.Helper()
	ctx := context.Background()
	err := w.Pool.QueryRow(ctx, `
		SELECT t.id, cl.id FROM curriculum_classlevel cl
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		JOIN curriculum_country c ON c.id = t.country_id
		WHERE c.code = 'UG' AND cl.name = $1`, class).Scan(&track, &level)
	if err != nil {
		t.Fatalf("class %s: %v", class, err)
	}
	rows, err := w.Pool.Query(ctx, `SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1 ORDER BY subject_id LIMIT 2`, level)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		subjects = append(subjects, id)
	}
	return track, level, subjects
}

// Audit J01g: a learner a school had put in S1 was offered Kenya's Grade 4 to begin with.
func TestALearnersSetUpBeginsAtTheirSchoolsClass(t *testing.T) {
	w := setupWorld(t)
	school := w.School("Set-up School")
	learner := w.Person("student", "student", school)
	track, s1, _ := ugandaClass(t, w, "S1")
	begins := func() map[string]any {
		code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
		if code != http.StatusOK {
			t.Fatalf("set-up: %d %v", code, b)
		}
		at, _ := b["school_class"].(map[string]any)
		return at
	}
	if at := begins(); at == nil || at["track_id"] != float64(track) || at["class_level_id"] != nil {
		t.Errorf("in no class yet, it begins on the school's curriculum: %v", at)
	}
	class := w.Class(school, w.Person("teacher", "class_teacher", school))
	if _, err := w.Pool.Exec(t.Context(), `UPDATE classes_class SET class_level_id = $2 WHERE id = $1`, class, s1); err != nil {
		t.Fatal(err)
	}
	w.Enrol(class, learner)
	if at := begins(); at == nil || at["track_id"] != float64(track) || at["class_level_id"] != float64(s1) {
		t.Errorf("then on their class: %v", at)
	}
	independent := w.Person("student", "", 0)
	if _, b := w.Call(independent, http.MethodGet, "/api/v1/curriculum/setup/", nil); b["school_class"] != nil {
		t.Errorf("an independent learner has no school: %v", b["school_class"])
	}
}

func TestAnAccountSetsUpItsCurriculumClassAndSubjects(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("student", "", 0)
	track, p7, subjects := ugandaClass(t, w, "P7")

	code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK {
		t.Fatalf("a signed-in learner reads their set-up: %d %v", code, b)
	}
	if b["role"] != "student" || b["setup"] != nil {
		t.Errorf("nothing is set up yet, and the page knows the account's role: %v", b)
	}
	countries := b["countries"].([]any)
	if !slices.ContainsFunc(countries, func(c any) bool {
		return c.(map[string]any)["code"] == "UG" && c.(map[string]any)["name"] == "Uganda"
	}) {
		t.Errorf("the countries Maple has a curriculum for: %v", countries)
	}

	choice := map[string]any{"country": "UG", "track_id": track, "class_level_id": p7, "subject_ids": subjects}
	code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice)
	if code != http.StatusOK {
		t.Fatalf("saving the set-up: %d %v", code, b)
	}
	code, b = w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK || b["setup"] == nil {
		t.Fatalf("the saved set-up reads back: %d %v", code, b)
	}
	s := b["setup"].(map[string]any)
	if s["country"] != "UG" || s["track_id"] != float64(track) || s["class_level_id"] != float64(p7) {
		t.Errorf("country, curriculum and class: %v", s)
	}
	if got := s["subject_ids"].([]any); len(got) != 2 || got[0] != float64(subjects[0]) || got[1] != float64(subjects[1]) {
		t.Errorf("subjects: %v", got)
	}

	// Changing it replaces the subjects rather than adding to them.
	choice["subject_ids"] = subjects[:1]
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Fatalf("changing the set-up: %d %v", code, b)
	}
	if got := b["setup"].(map[string]any)["subject_ids"].([]any); len(got) != 1 {
		t.Errorf("the new subjects replace the old: %v", got)
	}
}

func TestASetupMustComeFromTheCurriculum(t *testing.T) {
	w := setupWorld(t)
	teacher := w.Person("teacher", "", 0)
	track, p7, _ := ugandaClass(t, w, "P7")
	_, s1, _ := ugandaClass(t, w, "S1")
	_, p3, p3Subjects := ugandaClass(t, w, "P3")
	_, topClass, _ := ugandaClass(t, w, "Top Class")
	var notInP7 int64
	err := w.Pool.QueryRow(context.Background(), `SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $1
		AND subject_id NOT IN (SELECT subject_id FROM curriculum_subjectcombination WHERE class_level_id = $2) LIMIT 1`, s1, p7).Scan(&notInP7)
	if err != nil {
		t.Fatalf("an S1 subject P7 doesn't offer: %v", err)
	}

	cases := []struct {
		name string
		body map[string]any
	}{
		{"a curriculum the class isn't in", map[string]any{"track_id": track + 1000, "class_level_id": p7, "subject_ids": []int64{}}},
		{"a class from no curriculum", map[string]any{"country": "UG", "track_id": track, "class_level_id": int64(0), "subject_ids": []int64{}}},
		{"a subject the class doesn't offer", map[string]any{"country": "UG", "track_id": track, "class_level_id": p7, "subject_ids": []int64{notInP7}}},
		{"P3, which Maple does not teach", map[string]any{"country": "UG", "track_id": track, "class_level_id": p3, "subject_ids": p3Subjects}},
		{"a Nursery class", map[string]any{"country": "UG", "track_id": track, "class_level_id": topClass, "subject_ids": []int64{}}},
	}
	for _, tc := range cases {
		if code, b := w.Call(teacher, http.MethodPut, "/api/v1/curriculum/setup/", tc.body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", tc.name, code, b)
		}
	}
	if code, _ := w.Call(0, http.MethodGet, "/api/v1/curriculum/setup/", nil); code != http.StatusUnauthorized {
		t.Errorf("visitors have no set-up: %d", code)
	}
	if code, b := w.Call(teacher, http.MethodGet, "/api/v1/curriculum/setup/", nil); code != http.StatusOK || b["setup"] != nil {
		t.Errorf("nothing refused was saved: %d %v", code, b)
	}
}

// classSubjects is a Uganda class's offered subject ids by code, from the seeded curriculum.
func classSubjects(t *testing.T, w *testkit.World, class string) (track, level int64, byCode map[string]int64, compulsory []int64) {
	t.Helper()
	track, level, _ = ugandaClass(t, w, class)
	rows, err := w.Pool.Query(context.Background(), `SELECT s.code, s.id, sc.is_core FROM curriculum_subjectcombination sc
		JOIN curriculum_subject s ON s.id = sc.subject_id WHERE sc.class_level_id = $1`, level)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	byCode = map[string]int64{}
	for rows.Next() {
		var code string
		var id int64
		var core bool
		if err := rows.Scan(&code, &id, &core); err != nil {
			t.Fatal(err)
		}
		byCode[code] = id
		if core {
			compulsory = append(compulsory, id)
		}
	}
	return track, level, byCode, compulsory
}

// Senior 2 keeps Senior 1's rule of one elective and Senior 4 Senior 3's of one or two, each checked by the
// server when a learner saves their set-up (CBC-03, CBC-05; NCDC 2019, pp. 11–12).
func TestSeniorTwoAndSeniorFourFollowTheirClassRules(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("student", "", 0)
	save := func(track, level int64, ids []int64) (int, map[string]any) {
		return w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"country": "UG", "track_id": track, "class_level_id": level, "subject_ids": ids})
	}
	plus := func(core []int64, extra ...int64) []int64 { return append(append([]int64{}, core...), extra...) }

	track, s2, s2Subjects, s2Core := classSubjects(t, w, "S2")
	if len(s2Core) != 11 {
		t.Fatalf("S2 has eleven compulsory subjects, got %d", len(s2Core))
	}
	if code, b := save(track, s2, plus(s2Core, s2Subjects["FRE"])); code != http.StatusOK {
		t.Errorf("eleven compulsory subjects and one elective at S2 (CBC-03): %d %v", code, b)
	}
	for name, ids := range map[string][]int64{
		"no elective at S2":             s2Core,
		"two electives at S2":           plus(s2Core, s2Subjects["FRE"], s2Subjects["AGR"]),
		"a compulsory subject left out": plus(s2Core[1:], s2Subjects["FRE"]),
	} {
		if code, b := save(track, s2, ids); code != http.StatusBadRequest {
			t.Errorf("%s is refused (CBC-03): %d %v", name, code, b)
		}
	}

	_, s4, s4Subjects, s4Core := classSubjects(t, w, "S4")
	if len(s4Core) != 7 {
		t.Fatalf("S4 has seven compulsory subjects, got %d", len(s4Core))
	}
	for _, ids := range [][]int64{plus(s4Core, s4Subjects["ICT"]), plus(s4Core, s4Subjects["ICT"], s4Subjects["KIS"])} {
		if code, b := save(track, s4, ids); code != http.StatusOK {
			t.Errorf("seven compulsory subjects and one or two electives at S4 (CBC-05): %d %v", code, b)
		}
	}
	for name, ids := range map[string][]int64{
		"no elective at S4":     s4Core,
		"three electives at S4": plus(s4Core, s4Subjects["ICT"], s4Subjects["KIS"], s4Subjects["AGR"]),
	} {
		if code, b := save(track, s4, ids); code != http.StatusBadRequest {
			t.Errorf("%s is refused (CBC-05): %d %v", name, code, b)
		}
	}
}

// A learner's own set-up follows the framework's subject rules (NCDC 2019, pp. 11–12), checked by the server.
func TestALearnersSubjectsFollowTheLowerSecondaryRules(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("student", "", 0)
	track, s1, s1Subjects, s1Core := classSubjects(t, w, "S1")
	if len(s1Core) != 11 {
		t.Fatalf("S1 has eleven compulsory subjects, got %d", len(s1Core))
	}
	save := func(level int64, ids ...int64) (int, map[string]any) {
		return w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"country": "UG", "track_id": track, "class_level_id": level, "subject_ids": ids})
	}
	plus := func(core []int64, extra ...int64) []int64 { return append(append([]int64{}, core...), extra...) }

	if code, b := save(s1, plus(s1Core, s1Subjects["FRE"])...); code != http.StatusOK {
		t.Fatalf("eleven compulsory subjects and one elective (CBC-02): %d %v", code, b)
	}
	refused := []struct {
		name string
		ids  []int64
	}{
		{"a compulsory subject left out", plus(s1Core[1:], s1Subjects["FRE"])},
		{"two electives at S1", plus(s1Core, s1Subjects["FRE"], s1Subjects["AGR"])},
		{"General Science without an approved accommodation (CBC-07)", plus(s1Core, s1Subjects["FRE"], s1Subjects["GSC"])},
	}
	for _, tc := range refused {
		if code, b := save(s1, tc.ids...); code != http.StatusBadRequest {
			t.Errorf("%s is refused (CBC-06): %d %v", tc.name, code, b)
		}
	}

	_, s3, s3Subjects, s3Core := classSubjects(t, w, "S3")
	if len(s3Core) != 7 {
		t.Fatalf("S3 has seven compulsory subjects, got %d", len(s3Core))
	}
	if code, b := save(s3, plus(s3Core, s3Subjects["ICT"], s3Subjects["KIS"])...); code != http.StatusOK {
		t.Errorf("seven compulsory subjects and two electives at S3 (CBC-04): %d %v", code, b)
	}
	if code, b := save(s3, plus(s3Core, s3Subjects["ICT"], s3Subjects["KIS"], s3Subjects["AGR"])...); code != http.StatusBadRequest {
		t.Errorf("three electives at S3 are refused: %d %v", code, b)
	}

	// Teachers choose the subjects they teach; the learner rules don't apply to them.
	teacher := w.Person("teacher", "", 0)
	if code, b := w.Call(teacher, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"country": "UG", "track_id": track, "class_level_id": s1, "subject_ids": []int64{s1Subjects["MATH"]}}); code != http.StatusOK {
		t.Errorf("a teacher's set-up is any offered subjects: %d %v", code, b)
	}
}

// Where a learner lives and the curriculum they study are separate choices: a learner in Kenya may study Uganda's.
func TestALearnerAnywhereMayStudyUgandasCurriculum(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("teacher", "", 0)
	track, p7, subjects := ugandaClass(t, w, "P7")

	code, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	if code != http.StatusOK {
		t.Fatalf("the set-up: %d %v", code, b)
	}
	var lives []string
	for _, c := range b["home_countries"].([]any) {
		lives = append(lives, c.(map[string]any)["code"].(string))
	}
	if !slices.Contains(lives, "UG") || !slices.Contains(lives, "KE") || !slices.Contains(lives, "GB") {
		t.Errorf("the countries a learner may live in go beyond those with a curriculum: %v", lives)
	}

	choice := map[string]any{"home_country": "KE", "country": "UG", "track_id": track, "class_level_id": p7, "subject_ids": subjects}
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Fatalf("living in Kenya and studying Uganda's curriculum: %d %v", code, b)
	}
	s := b["setup"].(map[string]any)
	if s["home_country"] != "KE" || s["country"] != "UG" || s["track_id"] != float64(track) {
		t.Errorf("both choices are kept: %v", s)
	}

	choice["home_country"] = "ZZ"
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusBadRequest {
		t.Errorf("a country that isn't on the list is refused: %d %v", code, b)
	}
	delete(choice, "home_country")
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK || b["setup"].(map[string]any)["home_country"] != "KE" {
		t.Errorf("saving the curriculum again never moves the learner to the curriculum's country: %d %v", code, b)
	}
	var residence string
	if err := w.Pool.QueryRow(context.Background(), `SELECT country_code FROM accounts_user WHERE id = $1`, learner).Scan(&residence); err != nil || residence != "KE" {
		t.Errorf("where the learner lives is kept on their account, apart from the curriculum: %q %v", residence, err)
	}
}

func TestATimeZoneIsKeptApartFromTheCurriculum(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("teacher", "", 0)
	track, p7, subjects := ugandaClass(t, w, "P7")
	choice := map[string]any{"home_country": "CA", "time_zone": "America/Toronto", "track_id": track, "class_level_id": p7, "subject_ids": subjects}
	code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice)
	if code != http.StatusOK {
		t.Fatalf("a Canadian learner studying Uganda's curriculum, with no curriculum country sent: %d %v", code, b)
	}
	s := b["setup"].(map[string]any)
	if s["time_zone"] != "America/Toronto" || s["home_country"] != "CA" || s["country"] != "UG" {
		t.Errorf("the time zone and residence are the learner's, the curriculum's country is Uganda's: %v", s)
	}
	choice["time_zone"] = "Mars/Olympus"
	if code, b = w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusBadRequest {
		t.Errorf("a time zone that doesn't exist is refused: %d %v", code, b)
	}
}

// draftCurriculum adds an unpublished curriculum with one class level offering one subject.
func draftCurriculum(t *testing.T, w *testkit.World) (track, level int64) {
	t.Helper()
	ctx := context.Background()
	err := w.Pool.QueryRow(ctx, `
		WITH c AS (INSERT INTO curriculum_country (code, name, active) VALUES ('ZZ', 'Testland', true) RETURNING id),
		     t AS (INSERT INTO curriculum_curriculumtrack (name, display_name, code, status, country_id)
		           SELECT 'Test board', 'Testland curriculum', 'ZZ_TEST', 'draft', id FROM c RETURNING id),
		     el AS (INSERT INTO curriculum_educationlevel (name, track_id, is_primary) SELECT 'Upper Primary', id, true FROM t RETURNING id),
		     cl AS (INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade) SELECT 'Grade 4', id, 4 FROM el RETURNING id)
		SELECT (SELECT id FROM t), (SELECT id FROM cl)`).Scan(&track, &level)
	if err != nil {
		t.Fatalf("draft curriculum: %v", err)
	}
	t.Cleanup(func() {
		// The curriculum tables are shared by every test on the database, so the draft goes when the test ends.
		_, err := w.Pool.Exec(context.Background(), `
			WITH s AS (DELETE FROM account_setups WHERE track_id = $1),
			     sc AS (DELETE FROM curriculum_subjectcombination WHERE class_level_id = $2)
			SELECT 1`, track, level)
		if err == nil {
			_, err = w.Pool.Exec(context.Background(), `
				WITH cl AS (DELETE FROM curriculum_classlevel WHERE id = $2),
				     el AS (DELETE FROM curriculum_educationlevel WHERE track_id = $1)
				SELECT 1`, track, level)
		}
		if err == nil {
			_, err = w.Pool.Exec(context.Background(), `DELETE FROM curriculum_jurisdictions WHERE track_id = $1`, track)
		}
		if err == nil {
			_, err = w.Pool.Exec(context.Background(), `
				WITH t AS (DELETE FROM curriculum_curriculumtrack WHERE id = $1 RETURNING country_id)
				DELETE FROM curriculum_country WHERE id IN (SELECT country_id FROM t)`, track)
		}
		if err != nil {
			t.Errorf("removing the draft curriculum: %v", err)
		}
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id)
		SELECT true, $1, id FROM curriculum_subject ORDER BY id LIMIT 1`, level); err != nil {
		t.Fatal(err)
	}
	return track, level
}

func TestOnlyPublishedCurriculaAreOffered(t *testing.T) {
	w := setupWorld(t)
	learner := w.Person("teacher", "", 0)
	track, level := draftCurriculum(t, w)

	_, b := w.Call(learner, http.MethodGet, "/api/v1/curriculum/setup/", nil)
	for _, c := range b["countries"].([]any) {
		if c.(map[string]any)["code"] == "ZZ" {
			t.Errorf("a country whose only curriculum is a draft is not offered: %v", b["countries"])
		}
	}
	choice := map[string]any{"home_country": "GB", "track_id": track, "class_level_id": level, "subject_ids": []int64{}}
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusBadRequest {
		t.Errorf("a draft curriculum can't be chosen by sending its id: %d %v", code, b)
	}
	if _, err := w.Pool.Exec(context.Background(), `UPDATE curriculum_curriculumtrack SET status = 'published' WHERE id = $1`, track); err != nil {
		t.Fatal(err)
	}
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/curriculum/setup/", choice); code != http.StatusOK {
		t.Errorf("once published, it can be chosen: %d %v", code, b)
	}
}

func TestACurriculumIsKnownByItsCodeAndOldNames(t *testing.T) {
	w := setupWorld(t)
	ctx := context.Background()
	var byCode, byAlias int64
	if err := w.Pool.QueryRow(ctx, `SELECT id FROM curriculum_curriculumtrack WHERE code = 'UG_CBC' AND status = 'published'`).Scan(&byCode); err != nil {
		t.Fatalf("Uganda's curriculum has the stable code UG_CBC and is published: %v", err)
	}
	if err := w.Pool.QueryRow(ctx, `SELECT track_id FROM curriculum_track_aliases WHERE alias = 'UG_NCDC'`).Scan(&byAlias); err != nil || byAlias != byCode {
		t.Errorf("its old code resolves to the same curriculum: %d %v", byAlias, err)
	}
	var places []string
	if err := w.Pool.QueryRow(ctx, `SELECT array_agg(country_code) FROM curriculum_jurisdictions WHERE track_id = $1`, byCode).Scan(&places); err != nil || !slices.Equal(places, []string{"UG"}) {
		t.Errorf("Uganda is its jurisdiction, recorded apart from any learner's residence: %v %v", places, err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO curriculum_curriculumtrack (name, code, status, country_id) VALUES ('x', 'UG_CBC', 'draft', NULL)`); err == nil {
		t.Errorf("two curricula can't share a code")
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `INSERT INTO curriculum_curriculumtrack (name, display_name, code, status) VALUES ('IB', 'International Baccalaureate', 'IB', 'draft')`); err != nil {
		t.Errorf("a curriculum may belong to no single country: %v", err)
	}
}

func TestSettingUpWhereMapleIsNotOpenYetJoinsTheWaitingListOnce(t *testing.T) {
	w := setupWorld(t)
	abroad, home := w.Person("student", "", 0), w.Person("student", "", 0)
	track, p7, subjects := ugandaClass(t, w, "P7")
	waiting := func(user int64) (n int, curriculum string) {
		t.Helper()
		if err := w.Pool.QueryRow(context.Background(), `SELECT count(*), COALESCE(max(country || ' ' || curriculum), '') FROM launch_waitlist WHERE account_id = $1`, user).Scan(&n, &curriculum); err != nil {
			t.Fatal(err)
		}
		return
	}
	for user, country := range map[int64]string{abroad: "TZ", home: "UG"} {
		for range 2 {
			if code, b := w.Call(user, http.MethodPut, "/api/v1/curriculum/setup/", map[string]any{"home_country": country, "track_id": track, "class_level_id": p7, "subject_ids": subjects}); code != http.StatusOK {
				t.Fatalf("set-up in %s: %d %v", country, code, b)
			}
		}
	}
	if n, what := waiting(abroad); n != 1 || what != "TZ NECTA" {
		t.Errorf("someone in Tanzania waits %d times for %q, want once for TZ NECTA", n, what)
	}
	if n, _ := waiting(home); n != 0 {
		t.Errorf("someone in Uganda, which is open, waits %d times", n)
	}
}
