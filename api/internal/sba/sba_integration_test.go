package sba

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The school-based assessment ledger (docs/kenya-assessment-chain.md, A3): a Kenyan school's teachers record each
// SBA task against the national assessment the class leads to, never KCSE, and against a KICD strand once the
// subject's strands are in Maple.

type kenya struct {
	w                          *testkit.World
	school, learner, teacher   int64
	grade8, grade10, chemistry int64
}

func setUp(t *testing.T) kenya {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	k := kenya{w: w, school: w.School("Nairobi Senior")}
	k.exec(t, `UPDATE institutions_institution SET country_code = 'KE' WHERE id = $1`, k.school)
	k.learner = w.Person("student", "student", k.school)
	k.teacher = w.Person("teacher", "subject_teacher", k.school)
	k.grade8 = k.scalar(t, `SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE' WHERE cl.name = 'Grade 8'`)
	k.grade10 = k.scalar(t, `SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE' WHERE cl.name = 'Grade 10'`)
	k.chemistry = k.scalar(t, `SELECT id FROM curriculum_subject WHERE code = 'KE_CHEM'`)
	t.Cleanup(func() { k.exec(t, `DELETE FROM learner_sba_records WHERE institution_id = $1`, k.school) })
	return k
}

func (k kenya) exec(t *testing.T, q string, args ...any) {
	t.Helper()
	if _, err := k.w.Pool.Exec(context.Background(), q, args...); err != nil {
		t.Fatal(err)
	}
}

func (k kenya) scalar(t *testing.T, q string, args ...any) int64 {
	t.Helper()
	var id int64
	if err := k.w.Pool.QueryRow(context.Background(), q, args...).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func (k kenya) path() string {
	return "/api/v1/schools/" + strconv.FormatInt(k.school, 10) + "/sba-records/"
}

func (k kenya) task(class, subject int64, score float64) map[string]any {
	return map[string]any{"learner_id": k.learner, "class_level_id": class, "subject_id": subject, "academic_year": 2026,
		"term": 2, "assessment_type": "PRACTICAL", "score_percent": score, "rubric_band_code": "ME",
		"evidence_url": "https://evidence.example.test/titration.jpg"}
}

func with(m map[string]any, key string, value any) map[string]any {
	out := map[string]any{key: value}
	for k, v := range m {
		if k != key {
			out[k] = v
		}
	}
	return out
}

func TestATeacherRecordsSBAAgainstTheClasssOwnExam(t *testing.T) {
	k := setUp(t)
	code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), k.task(k.grade10, k.chemistry, 72.5))
	if code != http.StatusCreated || b["exam_code"] != "KCBE" || b["rubric_band_code"] != "ME" || b["score_percent"] != 72.5 {
		t.Fatalf("a Grade 10 practical counts towards KCBE: %d %v", code, b)
	}
	// KJSEA classes take KNEC's eight bands from the score; the teacher's rubric must agree with them.
	code, b = k.w.Call(k.teacher, http.MethodPost, k.path(), with(k.task(k.grade8, k.scalar(t, `SELECT id FROM curriculum_subject WHERE code = 'KE_INT_SCI'`), 80), "rubric_band_code", "EE2"))
	if code != http.StatusCreated || b["exam_code"] != "KJSEA" || b["rubric_band_code"] != "EE2" {
		t.Fatalf("a Grade 8 task counts towards KJSEA in KNEC's bands: %d %v", code, b)
	}
	for name, body := range map[string]map[string]any{
		"KCSE":                          with(k.task(k.grade10, k.chemistry, 60), "target_exam_code", "KCSE"),
		"another class's exam":          with(k.task(k.grade10, k.chemistry, 60), "target_exam_code", "KJSEA"),
		"a band KNEC's table disagrees": with(k.task(k.grade8, k.scalar(t, `SELECT id FROM curriculum_subject WHERE code = 'KE_INT_SCI'`), 80), "rubric_band_code", "EE1"),
		"a score above 100":             k.task(k.grade10, k.chemistry, 100.5),
		"an unknown task type":          with(k.task(k.grade10, k.chemistry, 60), "assessment_type", "QUIZ"),
		"a fourth term":                 with(k.task(k.grade10, k.chemistry, 60), "term", 4),
		"evidence that is not a link":   with(k.task(k.grade10, k.chemistry, 60), "evidence_url", "javascript:alert(1)"),
		"a subject the class lacks":     k.task(k.grade8, k.chemistry, 60),
	} {
		if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		} else if name == "KCSE" && !strings.Contains(b["detail"].(string), "8-4-4") {
			t.Errorf("KCSE's refusal says why: %v", b)
		}
	}
	code, b = k.w.Call(k.teacher, http.MethodGet, k.path()+"?learner="+strconv.FormatInt(k.learner, 10), nil)
	if records, _ := b["records"].([]any); code != http.StatusOK || len(records) != 2 {
		t.Fatalf("the school lists the learner's SBA: %d %v", code, b)
	}
}

func TestTheDatabaseRefusesKCSEAndAnotherClasssExam(t *testing.T) {
	k := setUp(t)
	insert := `INSERT INTO learner_sba_records (account_id, institution_id, class_level_id, subject_id, exam_code,
		academic_year, term, assessment_type, score_percent, rubric_band_code, recorded_by)
		VALUES ($1, $2, $3, $4, $5, 2026, 1, 'WRITTEN', 50, 'ME', $6)`
	for _, exam := range []string{"KCSE", "KJSEA"} {
		if _, err := k.w.Pool.Exec(context.Background(), insert, k.learner, k.school, k.grade10, k.chemistry, exam, k.teacher); err == nil {
			t.Errorf("a Grade 10 record towards %s is refused", exam)
		}
	}
}

func TestOnlyTheSchoolsAssessorsRecordSBA(t *testing.T) {
	k := setUp(t)
	registrar := k.w.Person("teacher", "registrar", k.school)
	elsewhere := k.w.Person("teacher", "subject_teacher", k.w.School("Elsewhere"))
	for name, user := range map[string]int64{"the registrar": registrar, "another school's teacher": elsewhere, "the learner": k.learner} {
		if code, _ := k.w.Call(user, http.MethodPost, k.path(), k.task(k.grade10, k.chemistry, 60)); code != http.StatusForbidden {
			t.Errorf("%s does not record SBA: %d", name, code)
		}
		if code, _ := k.w.Call(user, http.MethodGet, k.path(), nil); code != http.StatusForbidden {
			t.Errorf("%s does not read the school's SBA: %d", name, code)
		}
	}
	stranger := k.w.Person("student", "", 0)
	if code, _ := k.w.Call(k.teacher, http.MethodPost, k.path(), with(k.task(k.grade10, k.chemistry, 60), "learner_id", stranger)); code != http.StatusNotFound {
		t.Errorf("only the school's learners: %d", code)
	}
}

func TestOnceASubjectsStrandsAreInMapleEachTaskNamesOne(t *testing.T) {
	k := setUp(t)
	strand := k.scalar(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, strand)
		VALUES ('Test strand', 1, $1, $2, 'Test strand') RETURNING id`, k.grade10, k.chemistry)
	other := k.scalar(t, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, strand)
		VALUES ('Other strand', 1, $1, (SELECT id FROM curriculum_subject WHERE code = 'KE_PHY'), 'Other') RETURNING id`, k.grade10)
	sub := k.scalar(t, `INSERT INTO curriculum_subtopic (name, topic_id) VALUES ('Test sub-strand', $1) RETURNING id`, strand)
	t.Cleanup(func() {
		k.exec(t, `DELETE FROM learner_sba_records WHERE institution_id = $1`, k.school)
		k.exec(t, `DELETE FROM curriculum_subtopic WHERE id = $1`, sub)
		k.exec(t, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, []int64{strand, other})
	})

	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), k.task(k.grade10, k.chemistry, 60)); code != http.StatusBadRequest {
		t.Errorf("a task without its strand is refused: %d %v", code, b)
	}
	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), with(k.task(k.grade10, k.chemistry, 60), "topic_id", other)); code != http.StatusBadRequest {
		t.Errorf("another subject's strand is refused: %d %v", code, b)
	}
	body := with(with(k.task(k.grade10, k.chemistry, 60), "topic_id", strand), "subtopic_id", sub)
	if code, b := k.w.Call(k.teacher, http.MethodPost, k.path(), body); code != http.StatusCreated || b["strand"] != "Test strand" || b["sub_strand"] != "Test sub-strand" {
		t.Errorf("a task names its strand and sub-strand: %d %v", code, b)
	}
}
