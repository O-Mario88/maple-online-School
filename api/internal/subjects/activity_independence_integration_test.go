package subjects

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/mastery"
)

// startAnalytics runs Maple's Python analytics from the repository for the length of a test and answers with its
// address. Without Python on the machine the test is skipped: the measures have their own tests in analytics/tests.
func startAnalytics(t *testing.T) string {
	t.Helper()
	python, err := exec.LookPath("python3")
	if err != nil {
		t.Skip("python3 is not on this machine")
	}
	dir, err := filepath.Abs(filepath.Join("..", "..", "..", "analytics"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "maple_intelligence", "independence.py")); err != nil {
		t.Skipf("the analytics service is not beside the API: %v", err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	_ = listener.Close()
	ctx, cancel := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, python, "-m", "maple_intelligence.server")
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "INTELLIGENCE_HOST=127.0.0.1", fmt.Sprintf("INTELLIGENCE_PORT=%d", port))
	if err := cmd.Start(); err != nil {
		cancel()
		t.Skipf("the analytics service did not start: %v", err)
	}
	t.Cleanup(func() {
		cancel()
		_ = cmd.Wait()
	})
	base := fmt.Sprintf("http://127.0.0.1:%d", port)
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		if res, err := http.Get(base + "/health"); err == nil {
			_ = res.Body.Close()
			return base
		}
	}
	t.Skip("the analytics service did not answer; it needs Python 3.11 or later")
	return ""
}

// independenceWorld is a follow-up world whose class has more activities on the outcome Sharing water fairly
// assesses, each with the support its learners work with.
type independenceWorld struct {
	followUpWorld
	dispatcher *mastery.OutboxDispatcher
}

// activity writes a class activity (or a follow-up task) on the outcome and publishes its guidance.
func (iw independenceWorld) activity(t *testing.T, title, mode string, followUp bool) (int64, [2]int64) {
	t.Helper()
	body := iw.water(true)
	body["title"], body["follow_up_only"] = title, followUp
	code, out := iw.staff(iw.teacher2, http.MethodPost, "", body)
	if code != http.StatusCreated {
		t.Fatalf("write %s = %d %v", title, code, out)
	}
	c := list(out["rubric"].(map[string]any)["criteria"])
	id := num(out["id"])
	iw.guide(t, id, mode)
	return id, [2]int64{num(c[0]["id"]), num(c[1]["id"])}
}

func (iw independenceWorld) guide(t *testing.T, activity int64, mode string) {
	t.Helper()
	guidance := map[string]any{"mode": mode}
	if mode == "guided" {
		guidance["prompts"] = map[string]string{"plan": "List what you know."}
	}
	if code, out := iw.staff(iw.teacher2, http.MethodPost, fmt.Sprintf("%d/guidance/", activity), guidance); code != http.StatusCreated {
		t.Fatalf("guidance = %d %v", code, out)
	}
}

// flush sends everything waiting in the outbox, a batch at a time; other tests' events may be ahead of this one's.
func (iw independenceWorld) flush(t *testing.T) {
	t.Helper()
	for range 200 {
		n, err := iw.dispatcher.FlushOnce(t.Context())
		if err != nil {
			t.Fatalf("flush: %v", err)
		}
		if n == 0 {
			return
		}
	}
	t.Fatal("the outbox never emptied")
}

// read is a teacher's read of the learner's independence on the outcomes a piece of work assesses.
func (iw independenceWorld) read(t *testing.T, attempt int64) (map[string]any, map[string]any) {
	t.Helper()
	code, out := iw.staff(iw.teacher2, http.MethodGet, fmt.Sprintf("attempts/%d/independence/", attempt), nil)
	if code != http.StatusOK {
		t.Fatalf("independence = %d %v", code, out)
	}
	rows := list(out["outcomes"])
	if len(rows) != 1 || num(rows[0]["competency_id"]) != iw.outcomes[0] {
		t.Fatalf("the outcomes = %v", rows)
	}
	return out, rows[0]
}

// fractionOf reads a measure as "numerator/denominator status".
func fractionOf(row map[string]any, name string) string {
	measures, _ := row["measures"].(map[string]any)
	m, _ := measures[name].(map[string]any)
	return fmt.Sprintf("%v/%v %v", m["numerator"], m["denominator"], m["status"])
}

// The brief's golden analytics fixture, from the API through the outbox to Python and back (critical thinking and
// independent learning brief, section 8; docs/learning-framework.md, step 7). Two successful independent items and
// one unsuccessful one are 2/3. A guided success, an unmarked draft and an event delivered again leave it there.
// Correcting the unsuccessful mark makes it 3/3, and the superseded assessment arriving late does not undo that.
// With no follow-up task scored, transfer is insufficient evidence, never zero. Then a follow-up done two weeks on
// is transfer and coverage, and one nobody did shows in coverage without any assessment to say so.
func TestAnActivitysAssessmentsBecomeIndependenceMeasuresThroughPython(t *testing.T) {
	base := startAnalytics(t)
	iw := independenceWorld{followUpWorld: newFollowUpWorld(t)}
	iw.dispatcher = mastery.NewOutboxDispatcher(iw.w.Pool, mastery.NewClient(base))
	iw.flush(t) // whatever other tests left waiting

	iw.guide(t, iw.source, "independent")
	second, secondCrit := iw.activity(t, "Sharing seed fairly", "independent", false)
	third, thirdCrit := iw.activity(t, "Sharing grazing fairly", "exam", false)
	guided, guidedCrit := iw.activity(t, "Sharing tools fairly", "guided", false)
	draft, _ := iw.activity(t, "Sharing fuel fairly", "independent", false)

	first := iw.does(t, iw.learner, iw.source)
	iw.exec(`UPDATE activity_attempts SET submitted_at = submitted_at - interval '15 days' WHERE id = $1`, first)
	iw.assess(t, first, iw.criteria, "demonstrating")

	// Before Python has answered, the teacher is told the assessment is waiting to be counted and no figure is shown.
	waiting, row := iw.read(t, first)
	if waiting["awaiting"] != true || waiting["refreshed_at"] != nil || row["measures"] != nil || row["independent_application_observed"] != false {
		t.Errorf("before analysis = %v", waiting)
	}

	b := iw.does(t, iw.learner, second)
	iw.assess(t, b, secondCrit, "demonstrating")
	c := iw.does(t, iw.learner, third)
	iw.assess(t, c, thirdCrit, "developing")
	d := iw.does(t, iw.learner, guided)
	iw.assess(t, d, guidedCrit, "demonstrating")
	if code, body := iw.as(iw.learner, http.MethodPut, fmt.Sprintf("activities/%d/attempt/", draft), map[string]any{"plan": "Later."}); code != http.StatusOK {
		t.Fatalf("a draft = %d %v", code, body)
	}
	iw.flush(t)

	read, row := iw.read(t, first)
	if got := fractionOf(row, "independent_success"); got != "2/3 measured" {
		t.Errorf("independent success = %s, want 2/3", got)
	}
	if got := fractionOf(row, "transfer"); got != "0/0 insufficient_evidence" {
		t.Errorf("transfer with no follow-up task scored = %s", got)
	}
	evidence, _ := row["evidence"].(map[string]any)
	if read["awaiting"] != false || read["refreshed_at"] == nil || read["current_to"] == nil || read["calculation_version"] != "independence-pilot-2026-12" ||
		num(evidence["assessed"]) != 4 || num(evidence["independent"]) != 3 || num(evidence["guided"]) != 1 || row["last_evidence_on"] == nil ||
		row["description"] != "Compares fractions in a real situation" {
		t.Errorf("the read = %v", read)
	}

	// An event delivered again changes nothing.
	iw.exec(`UPDATE analytics_processing_events SET status = 'pending' WHERE learner_id = $1 AND assessment_id = $2`, iw.learner, fmt.Sprintf("activity-attempt-%d", b))
	iw.flush(t)
	if _, row = iw.read(t, first); fractionOf(row, "independent_success") != "2/3 measured" {
		t.Errorf("after a second delivery = %s", fractionOf(row, "independent_success"))
	}

	// The unsuccessful mark is corrected to a pass.
	if code, body := iw.staff(iw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", c), map[string]any{
		"reason": "The level was entered on the wrong row.", "feedback": "A fair plan.", "criteria": []map[string]any{
			{"criterion_id": thirdCrit[0], "level": "demonstrating"}, {"criterion_id": thirdCrit[1], "level": "developing"}}}); code != http.StatusCreated {
		t.Fatalf("correct = %d %v", code, body)
	}
	if read, _ = iw.read(t, first); read["awaiting"] != true {
		t.Errorf("a correction not yet counted is not shown as waiting: %v", read)
	}
	iw.flush(t)
	if _, row = iw.read(t, first); fractionOf(row, "independent_success") != "3/3 measured" {
		t.Errorf("after the correction = %s, want 3/3", fractionOf(row, "independent_success"))
	}

	// The superseded assessment's event arrives last of all, and the correction stands.
	iw.exec(`UPDATE analytics_processing_events SET status = 'pending', occurred_at = now() + interval '1 minute'
		WHERE learner_id = $1 AND assessment_id = $2 AND revision = 1`, iw.learner, fmt.Sprintf("activity-attempt-%d", c))
	iw.flush(t)
	if _, row = iw.read(t, first); fractionOf(row, "independent_success") != "3/3 measured" {
		t.Errorf("after the superseded assessment arrived late = %s, want 3/3", fractionOf(row, "independent_success"))
	}

	// A follow-up done two weeks after the first work is transfer, coverage, and the pilot's label.
	if code, body := iw.schedule(first, map[string]any{"activity_id": iw.task}); code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, body)
	}
	work := iw.does(t, iw.learner, iw.task)
	iw.assess(t, work, iw.taskCrit, "demonstrating")
	iw.flush(t)
	_, row = iw.read(t, first)
	if fractionOf(row, "transfer") != "1/1 measured" || fractionOf(row, "follow_up_coverage") != "1/1 measured" ||
		fractionOf(row, "independent_success") != "4/4 measured" || row["independent_application_observed"] != true {
		t.Errorf("after the follow-up = %v", row)
	}

	// A follow-up nobody did shows in coverage though no assessment says so.
	spare, _ := iw.activity(t, "Sharing the maize harvest", "independent", true)
	code, scheduled := iw.schedule(b, map[string]any{"activity_id": spare, "opens_at": time.Now().Add(8 * 24 * time.Hour).UTC().Format(time.RFC3339)})
	if code != http.StatusCreated {
		t.Fatalf("schedule the second = %d %v", code, scheduled)
	}
	// Its window closes an hour ago, and the measures were last worked out before that.
	iw.window(num(list(scheduled["follow_ups"])[0]["id"]), "-3 days", "-1 hour")
	iw.exec(`UPDATE learner_independence SET refreshed_at = now() - interval '2 hours' WHERE learner_id = $1`, iw.learner)
	iw.flush(t)
	if _, row = iw.read(t, first); fractionOf(row, "follow_up_coverage") != "1/2 measured" {
		t.Errorf("with a missed follow-up coverage = %s, want 1/2", fractionOf(row, "follow_up_coverage"))
	}

	// Only whoever may assess the work reads it.
	path := fmt.Sprintf("attempts/%d/independence/", first)
	if code, body := iw.staff(iw.outsider, http.MethodGet, path, nil); code != http.StatusNotFound {
		t.Errorf("another school's teacher = %d %v", code, body)
	}
	if code, body := iw.staff(iw.learner, http.MethodGet, path, nil); code == http.StatusOK {
		t.Errorf("the learner reading the staff view = %d %v", code, body)
	}
}
