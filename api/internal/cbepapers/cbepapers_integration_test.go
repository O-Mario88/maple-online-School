package cbepapers

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// Kenya's past papers (docs/kenya-assessment-chain.md, A7; Edwin's specification of 16 Dec 2026). A CBE learner's
// papers are those of the national assessment their grade leads to. KCSE papers are the legacy 8-4-4 archive:
// offered only as optional revision suggested for a strand, never as the learner's exam.

type papers struct {
	w                        *testkit.World
	learner                  int64
	kpsea, kjsea, kcbe, kcse string
	grade8Strand, g10Strand  int64
}

func setUp(t *testing.T) papers {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	p := papers{w: w, learner: w.Person("student", "", 0)}
	grade := func(n int) int64 {
		return scalar(`SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
			JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE' WHERE cl.internal_canonical_grade = $1`, n)
	}
	scalar(`INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, $2 FROM curriculum_curriculumtrack t WHERE t.code = 'KE_KICD_CBE' RETURNING account_id`, p.learner, grade(8))
	tag := strconv.FormatInt(time.Now().UnixNano(), 36)
	var ids []int64
	for _, board := range []string{"kpsea", "kjsea", "kcbe", "kcse"} {
		subject := "test-" + board + "-" + tag
		ids = append(ids, scalar(`INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name,
			total_marks, questions, free_question) VALUES ($1, $2, 2025, $3, 'KNEC', upper($1), 'Science', 100, 20, '{}')
			RETURNING id`, board, subject, strings.ToUpper(board)+" Science 2025"))
		switch board {
		case "kpsea":
			p.kpsea = subject
		case "kjsea":
			p.kjsea = subject
		case "kcbe":
			p.kcbe = subject
		case "kcse":
			p.kcse = subject
		}
	}
	science := scalar(`SELECT id FROM curriculum_subject WHERE code = 'KE_INT_SCI'`)
	p.grade8Strand = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, strand)
		VALUES ('Test mixtures', 1, $1, $2, 'Test mixtures') RETURNING id`, grade(8), science)
	p.g10Strand = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id, strand)
		VALUES ('Test acids', 1, $1, (SELECT id FROM curriculum_subject WHERE code = 'KE_CHEM'), 'Test acids') RETURNING id`, grade(10))
	if _, err := w.Pool.Exec(ctx, `INSERT INTO legacy_paper_strand_suggestions (past_paper_id, topic_id) VALUES ($1, $2)`, ids[3], p.grade8Strand); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{
			`DELETE FROM legacy_paper_strand_suggestions WHERE topic_id = ANY($1)`,
			`DELETE FROM curriculum_topic WHERE id = ANY($1)`,
		} {
			if _, err := w.Pool.Exec(ctx, q, []int64{p.grade8Strand, p.g10Strand}); err != nil {
				t.Error(err)
			}
		}
		if _, err := w.Pool.Exec(ctx, `DELETE FROM past_papers WHERE id = ANY($1)`, ids); err != nil {
			t.Error(err)
		}
	})
	return p
}

func subjects(b map[string]any) []string {
	var out []string
	for _, x := range b["papers"].([]any) {
		out = append(out, x.(map[string]any)["subject"].(string))
	}
	return out
}

func has(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

func TestACBELearnerSeesTheirGradesNationalAssessmentPapersOnly(t *testing.T) {
	p := setUp(t)
	code, b := p.w.Call(p.learner, http.MethodGet, "/api/v1/past-papers?system=CBE_26333", nil)
	if code != http.StatusOK || b["exam_code"] != "KJSEA" {
		t.Fatalf("a Grade 8 learner's papers are KJSEA's: %d %v", code, b)
	}
	got := subjects(b)
	if !has(got, p.kjsea) || has(got, p.kpsea) || has(got, p.kcbe) || has(got, p.kcse) {
		t.Errorf("KJSEA's papers only, never KCSE's: %v", got)
	}
	for _, q := range []string{"?system=LEGACY_844", ""} {
		if code, _ := p.w.Call(p.learner, http.MethodGet, "/api/v1/past-papers"+q, nil); code != http.StatusBadRequest {
			t.Errorf("%q is refused: the legacy archive has its own door: %d", q, code)
		}
	}
	other := p.w.Person("student", "", 0)
	if code, b := p.w.Call(other, http.MethodGet, "/api/v1/past-papers?system=CBE_26333", nil); code != http.StatusOK || len(b["papers"].([]any)) != 0 {
		t.Errorf("a learner whose class leads to no Kenyan assessment sees none: %d %v", code, b)
	}
}

func TestKCSEPapersAreOptionalRevisionForAStrandOfTheLearnersClass(t *testing.T) {
	p := setUp(t)
	path := "/api/v1/past-papers/legacy-practice?strand_id="
	code, b := p.w.Call(p.learner, http.MethodGet, path+strconv.FormatInt(p.grade8Strand, 10), nil)
	if code != http.StatusOK || b["practice_only"] != true || !has(subjects(b), p.kcse) {
		t.Fatalf("KCSE papers suggested for the strand, practice only: %d %v", code, b)
	}
	if note, _ := b["note"].(string); !strings.Contains(note, "8-4-4") {
		t.Errorf("the archive says what KCSE is: %v", b["note"])
	}
	if code, _ := p.w.Call(p.learner, http.MethodGet, path+strconv.FormatInt(p.g10Strand, 10), nil); code != http.StatusNotFound {
		t.Errorf("only strands of the learner's own class: %d", code)
	}
	if code, _ := p.w.Call(p.learner, http.MethodGet, path+"x", nil); code != http.StatusBadRequest {
		t.Errorf("a strand is a number: %d", code)
	}
	var kjsea int64
	if err := p.w.Pool.QueryRow(context.Background(), `SELECT id FROM past_papers WHERE subject = $1`, p.kjsea).Scan(&kjsea); err != nil {
		t.Fatal(err)
	}
	if _, err := p.w.Pool.Exec(context.Background(), `INSERT INTO legacy_paper_strand_suggestions (past_paper_id, topic_id) VALUES ($1, $2)`, kjsea, p.grade8Strand); err == nil {
		t.Error("the legacy archive holds legacy 8-4-4 papers only")
	}
}
