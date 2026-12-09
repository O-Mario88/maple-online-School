package command_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const curriculaPath = "/api/v1/command/curricula/"

// framework adds an active framework for the test and answers its code.
func framework(t *testing.T, w *testkit.World, short string, version int) string {
	t.Helper()
	code := fmt.Sprintf("t%d", time.Now().UnixNano())
	sample(t, w, `INSERT INTO command_curriculum_frameworks (code, short, name, board, crest_key, grades, grade_range, schools, teachers, papers, paper_years, region, description, version, active, position)
		VALUES ($1, $2, $2 || ' – Testland', 'Testland Examinations Board', 'curricula/crest-test.jpg', 13, 'P1 – S6', 100, 50, 300, '1990 – 2024', 'East Africa', 'A test framework.', $3, true, 999)`,
		`DELETE FROM command_curriculum_frameworks WHERE code = $1`, code, short, version)
	return code
}

func curriculaPage(t *testing.T, w *testkit.World, admin int64) map[string]any {
	t.Helper()
	code, page := w.Call(admin, http.MethodGet, curriculaPath, nil)
	if code != http.StatusOK {
		t.Fatalf("curricula: %d %v", code, page)
	}
	return page
}

func frameworkOn(page map[string]any, code string) map[string]any {
	for _, f := range page["frameworks"].([]any) {
		if f.(map[string]any)["code"] == code {
			return f.(map[string]any)
		}
	}
	return nil
}

func figure(page map[string]any, key string) float64 {
	return page["figures"].(map[string]any)[key].(float64)
}

func TestTheCurriculaPageListsFrameworksSubjectsVersionsAndWhatWasBroughtForward(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	before := curriculaPage(t, w, admin)

	code := framework(t, w, "TEB", 3)
	var id int64
	if err := w.Pool.QueryRow(t.Context(), `SELECT id FROM command_curriculum_frameworks WHERE code = $1`, code).Scan(&id); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`INSERT INTO command_framework_subjects (framework_id, name, category, levels, resources, papers, about, topics, schools, teachers, position)
		 VALUES ($1, 'Mathematics', 'STEM', 'P1 – S6', 1240, 3520, 'Numbers and more.', '{Trigonometry,Vectors}', 12480, 18560, 1)`,
		`INSERT INTO command_framework_subjects (framework_id, name, category, levels, position) VALUES ($1, 'Physics', 'STEM', 'S1 – S6', 2)`,
		`INSERT INTO command_framework_subjects (framework_id, name, category, levels, position, retired_at) VALUES ($1, 'Latin', 'Languages', 'S1 – S4', 3, now())`,
		`INSERT INTO command_framework_versions (framework_id, version, published_on, published_by, note) VALUES ($1, 2, '2025-01-10', 'Curriculum Team', 'Added 2024 past papers')`,
		`INSERT INTO command_framework_versions (framework_id, version, published_on, published_by, note) VALUES ($1, 3, '2026-02-02', 'Curriculum Team', 'Competency update')`,
		`INSERT INTO command_template_clones (framework_id, school, copy_name, version) VALUES ($1, 'Gulu High', 'Gulu High – TEB (v3)', 3)`,
	} {
		if _, err := w.Pool.Exec(t.Context(), q, id); err != nil {
			t.Fatal(err)
		}
	}
	for _, m := range []struct {
		measure string
		amount  int
	}{{"subjects:" + code, 22}, {"clones:" + code, 40}} {
		sample(t, w, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ('curricula', $1, 'all', $2)`,
			`DELETE FROM maple_brought_forward WHERE page = 'curricula' AND measure = $1`, m.measure, m.amount)
	}

	page := curriculaPage(t, w, admin)
	f := frameworkOn(page, code)
	if f == nil || f["short"] != "TEB" || f["name"] != "TEB – Testland" || f["subjects"].(float64) != 24 || f["clones"].(float64) != 41 ||
		f["schools"].(float64) != 100 || f["teachers"].(float64) != 50 || f["papers"].(float64) != 300 || f["version"].(float64) != 3 ||
		f["active"] != true || f["region"] != "East Africa" || !strings.HasSuffix(fmt.Sprint(f["crest"]), "curricula/crest-test.jpg") {
		t.Fatalf("the framework carries its records and what was brought forward: %v", f)
	}
	subjects := f["subject_list"].([]any)
	maths := subjects[0].(map[string]any)
	if len(subjects) != 2 || maths["name"] != "Mathematics" || maths["resources"].(float64) != 1240 || maths["schools"].(float64) != 12480 ||
		fmt.Sprint(maths["topics"]) != "[Trigonometry Vectors]" || subjects[1].(map[string]any)["schools"] != nil {
		t.Fatalf("the subjects still taught, in order, with what is known about them: %v", subjects)
	}
	versions := f["versions"].([]any)
	if len(versions) != 2 || versions[0].(map[string]any)["version"].(float64) != 3 || versions[0].(map[string]any)["published_on"] != "2026-02-02" {
		t.Fatalf("the versions, newest first: %v", versions)
	}
	if figure(page, "frameworks") != figure(before, "frameworks")+1 || figure(page, "papers") != figure(before, "papers")+300 ||
		figure(page, "subjects") != figure(before, "subjects")+2 || figure(page, "schools_using") != figure(before, "schools_using")+1 {
		t.Fatalf("the tiles count the records: %v then %v", before["figures"], page["figures"])
	}
}

func TestAnAdminAddsEditsAndRetiresASubjectAndClonesATemplate(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	code := framework(t, w, "TEB", 3)
	subjects := curriculaPath + code + "/subjects/"

	status, body := w.Call(admin, http.MethodPost, subjects, map[string]any{"name": " Kiswahili ", "category": "Languages", "levels": "P4 – S4"})
	added, _ := body["subject"].(map[string]any)
	if status != http.StatusCreated || added["name"] != "Kiswahili" || added["levels"] != "P4 – S4" {
		t.Fatalf("add a subject: %d %v", status, body)
	}
	if status, body = w.Call(admin, http.MethodPost, subjects, map[string]any{"name": "kiswahili", "category": "Languages", "levels": "P4 – S4"}); status != http.StatusConflict || body["detail"] != "kiswahili is already in this framework." {
		t.Fatalf("a subject's name is used once in a framework: %d %v", status, body)
	}
	for _, bad := range []map[string]any{
		{"name": "", "category": "STEM", "levels": "S1 – S6"},
		{"name": "Astronomy", "category": "Space", "levels": "S1 – S6"},
		{"name": "Astronomy", "category": "STEM", "levels": "S1 to S6"},
	} {
		if status, body = w.Call(admin, http.MethodPost, subjects, bad); status != http.StatusBadRequest {
			t.Fatalf("%v is refused: %d %v", bad, status, body)
		}
	}
	if status, _ = w.Call(admin, http.MethodPost, curriculaPath+"nosuch/subjects/", map[string]any{"name": "Art", "category": "Arts", "levels": "P1 – P7"}); status != http.StatusNotFound {
		t.Fatalf("an unknown framework: %d", status)
	}

	one := fmt.Sprintf("%s%d/", subjects, int64(added["id"].(float64)))
	if status, body = w.Call(admin, http.MethodPatch, one, map[string]any{"category": "Humanities", "levels": "S1 – S4"}); status != http.StatusOK || body["subject"].(map[string]any)["category"] != "Humanities" {
		t.Fatalf("move a subject between categories: %d %v", status, body)
	}
	if status, _ = w.Call(admin, http.MethodPatch, fmt.Sprintf("%s%d/", curriculaPath+"other/subjects/", int64(added["id"].(float64))), map[string]any{"category": "STEM", "levels": "S1 – S4"}); status != http.StatusNotFound {
		t.Fatalf("a subject is changed only through its own framework: %d", status)
	}
	if status, body = w.Call(admin, http.MethodPatch, one, map[string]any{"category": "Humanities", "levels": "S1 – S4", "retired": true}); status != http.StatusOK {
		t.Fatalf("retire a subject: %d %v", status, body)
	}
	if f := frameworkOn(curriculaPage(t, w, admin), code); f["subjects"].(float64) != 0 || len(f["subject_list"].([]any)) != 0 {
		t.Fatalf("a retired subject leaves the template: %v", f)
	}

	before := curriculaPage(t, w, admin)
	status, body = w.Call(admin, http.MethodPost, curriculaPath+code+"/clone/", map[string]any{"school": " St. Mary's College Kisubi "})
	if status != http.StatusCreated || body["copy_name"] != "St. Mary's College Kisubi – TEB (v3)" || body["clones"].(float64) != 1 {
		t.Fatalf("clone the template for a school: %d %v", status, body)
	}
	if figure(curriculaPage(t, w, admin), "schools_using") != figure(before, "schools_using")+1 {
		t.Fatal("a school's copy counts as a school using the templates")
	}
	if status, _ = w.Call(admin, http.MethodPost, curriculaPath+code+"/clone/", map[string]any{"school": "  "}); status != http.StatusBadRequest {
		t.Fatalf("a copy needs the school's name: %d", status)
	}
}

func TestAnAdminAddsACurriculumAndPublishesIt(t *testing.T) {
	w := commandWorld(t)
	admin := w.Person("admin", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `UPDATE accounts_user SET full_name = 'Grace Admin' WHERE id = $1`, admin); err != nil {
		t.Fatal(err)
	}
	short := fmt.Sprintf("CBC%d", time.Now().UnixNano()%1_000_000)
	code := strings.ToLower(short)
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM command_curriculum_frameworks WHERE code = $1`, code)
	})

	status, body := w.Call(admin, http.MethodPost, curriculaPath, map[string]any{
		"short": short, "name": "CBC – Kenya", "board": "Kenya Institute of Curriculum Development", "region": "East Africa", "grade_range": "Grade 1 – Grade 12",
	})
	f, _ := body["framework"].(map[string]any)
	if status != http.StatusCreated || f["code"] != code || f["active"] != false || f["version"].(float64) != 1 || f["subjects"].(float64) != 0 {
		t.Fatalf("a new curriculum starts as a draft: %d %v", status, body)
	}
	if status, body = w.Call(admin, http.MethodPost, curriculaPath, map[string]any{"short": short, "name": "Again", "region": "East Africa"}); status != http.StatusConflict {
		t.Fatalf("a curriculum is added once: %d %v", status, body)
	}
	if status, _ = w.Call(admin, http.MethodPost, curriculaPath, map[string]any{"short": "", "name": "Nameless", "region": "East Africa"}); status != http.StatusBadRequest {
		t.Fatalf("a curriculum needs its short name: %d", status)
	}

	publish := curriculaPath + code + "/publish/"
	if status, _ = w.Call(admin, http.MethodPost, publish, map[string]any{"note": " "}); status != http.StatusBadRequest {
		t.Fatalf("a version says what changed: %d", status)
	}
	status, body = w.Call(admin, http.MethodPost, publish, map[string]any{"note": "First published template"})
	if status != http.StatusOK || body["version"].(float64) != 1 {
		t.Fatalf("publishing a draft makes it live at v1: %d %v", status, body)
	}
	if status, body = w.Call(admin, http.MethodPost, publish, map[string]any{"note": "Added the 2024 papers"}); status != http.StatusOK || body["version"].(float64) != 2 {
		t.Fatalf("publishing again is the next version: %d %v", status, body)
	}
	f = frameworkOn(curriculaPage(t, w, admin), code)
	versions := f["versions"].([]any)
	latest := versions[0].(map[string]any)
	if f["active"] != true || f["version"].(float64) != 2 || len(versions) != 2 || latest["published_by"] != "Grace Admin" || latest["note"] != "Added the 2024 papers" {
		t.Fatalf("the published versions: %v", f)
	}
}

func TestOnlyMaplesAdminsSeeTheCurricula(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Mbale Hill School")
	teacher := w.Person("teacher", "subject_teacher", school)
	if status, _ := w.Call(teacher, http.MethodGet, curriculaPath, nil); status != http.StatusForbidden {
		t.Fatalf("a teacher: %d", status)
	}
}
