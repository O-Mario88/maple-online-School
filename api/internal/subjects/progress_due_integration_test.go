package subjects

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What is due follows the curriculum's calendar: a topic of a term that has begun, or one the curriculum gives no term.
func TestTopicsToComeAreThoseOfATermThatHasNotBegun(t *testing.T) {
	aw := newActivityWorld(t)
	subject := aw.scalar(`SELECT subject_id FROM curriculum_topic WHERE id = $1`, aw.topics[0])
	level := aw.scalar(`SELECT class_level_id FROM curriculum_topic WHERE id = $1`, aw.topics[0])
	track := aw.scalar(`SELECT el.track_id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $1`, level)
	const year = 2001
	for n, start := range []string{"2001-02-01", "2001-06-01"} {
		aw.exec(`INSERT INTO curriculum_terms (track_id, year, number, name, starts_on, ends_on, source)
			VALUES ($1, $2, $3, 'Term', $4::date, $4::date + 60, 'test')`, track, year, n+1, start)
	}
	t.Cleanup(func() { aw.exec(`DELETE FROM curriculum_terms WHERE track_id = $1 AND year = $2`, track, year) })
	aw.exec(`UPDATE curriculum_topic SET term = 2 WHERE id = $1`, aw.topics[1])

	toCome := func(day string) string {
		at, err := time.Parse(time.DateOnly, day)
		if err != nil {
			t.Fatal(err)
		}
		ids, err := dbgen.New(aw.w.Pool).ProgressTopicsToCome(t.Context(), dbgen.ProgressTopicsToComeParams{
			ClassLevelID: level, SubjectID: subject, Today: pgtype.Date{Time: at, Valid: true}})
		if err != nil {
			t.Fatal(err)
		}
		return fmt.Sprint(ids)
	}
	if got, want := toCome("2001-05-31"), fmt.Sprint([]int64{aw.topics[1]}); got != want {
		t.Errorf("the day before Term 2 = %s, want %s", got, want)
	}
	if got := toCome("2001-06-01"); got != "[]" {
		t.Errorf("on Term 2's first day = %s, want none", got)
	}
}

// An outcome shown again on unfamiliar work comes from what the analytics kept of the learner's follow-ups.
func TestProgressCountsOutcomesShownAgainOnUnfamiliarWork(t *testing.T) {
	aw := newActivityWorld(t)
	aw.doWater(t, "demonstrating", "Clear.")
	due := func() map[string]any {
		code, page := aw.progress(aw.learner)
		if code != http.StatusOK {
			t.Fatalf("progress = %d %v", code, page)
		}
		return measure(measure(subjectNamed(page, fmt.Sprintf("class-%d", aw.class)), "outcomes"), "due")
	}
	if d := due(); num(d["of"]) != 2 || num(d["assessed"]) != 1 || num(d["demonstrating"]) != 1 || num(d["transfer_verified"]) != 0 {
		t.Errorf("before any follow-up = %v", d)
	}
	outcome := aw.scalar(`SELECT competency_id FROM competency_evidence WHERE learner_id = $1 AND superseded_at IS NULL LIMIT 1`, aw.learner)
	aw.exec(`INSERT INTO learner_independence (learner_id, calculation_version, events, source_watermark) VALUES ($1, 'test', 1, now()) ON CONFLICT DO NOTHING`, aw.learner)
	aw.exec(`INSERT INTO learner_independence_outcomes (learner_id, competency_id, evidence, measures)
		VALUES ($1, $2, '{}', '{"transfer": {"numerator": 1, "denominator": 1}}')`, aw.learner, outcome)
	t.Cleanup(func() {
		aw.exec(`DELETE FROM learner_independence_outcomes WHERE learner_id = $1`, aw.learner)
		aw.exec(`DELETE FROM learner_independence WHERE learner_id = $1`, aw.learner)
	})
	if d := due(); num(d["demonstrating"]) != 1 || num(d["transfer_verified"]) != 1 {
		t.Errorf("after a follow-up done alone = %v", d)
	}
}
