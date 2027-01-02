package assignmentwork

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Edwin, 2 Jan 2027: "bring them back". Time Limit was a choice nothing read. These hold it to what it says.

func newTimed(t *testing.T, config string) room {
	t.Helper()
	r := newRoom(t, config)
	r.run(`UPDATE assessments_assessment SET time_limit_minutes = 45 WHERE id = $1`, r.assessment)
	return r
}

func (r room) start() map[string]any {
	r.T.Helper()
	code, body := r.Call(r.learner, http.MethodPost, r.path+"/start/", nil)
	if code != http.StatusOK {
		r.T.Fatalf("start = %d %v", code, body)
	}
	return body
}

// ago moves the learner's clock on, as if they had started that much earlier.
func (r room) ago(d time.Duration) {
	r.T.Helper()
	r.run(`UPDATE work_sittings SET started_at = started_at - $2::interval, ends_at = ends_at - $2::interval WHERE assessment_id = $1`, r.assessment, d)
}

func timed(body map[string]any) map[string]any { t, _ := body["timed"].(map[string]any); return t }

func TestTimedWorkStaysShutUntilItsLearnerStarts(t *testing.T) {
	r := newTimed(t, `{"allow_late":true}`)
	w := r.work()
	if at := timed(w); at["minutes"] != 45.0 || at["started_at"] != nil || at["seconds_left"] != nil || w["editable"] != false {
		t.Fatalf("before the start: %v, editable %v", at, w["editable"])
	}
	raw, err := json.Marshal(w)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "40 m of fencing") {
		t.Errorf("the task shows before its clock runs: %s", raw)
	}
	for _, try := range []struct{ method, path string }{{http.MethodPut, "/work/"}, {http.MethodPost, "/submit/"}} {
		if code, out := r.Call(r.learner, try.method, r.path+try.path, map[string]any{"solution": "40 / 4 = 10"}); code != http.StatusConflict || out["code"] != "not_started" {
			t.Errorf("%s before the start = %d %v", try.path, code, out)
		}
	}
	if code, out := r.send(r.learner, kindFile, "notes.txt", "", []byte("a note")); code != http.StatusConflict {
		t.Errorf("a file before the start = %d %s", code, out)
	}
	if code, _ := r.Call(r.outsider, http.MethodPost, r.path+"/start/", nil); code != http.StatusNotFound {
		t.Errorf("another learner started it: %d", code)
	}

	w = r.start()
	left, _ := timed(w)["seconds_left"].(float64)
	if w["scenario"] != "A garden has 40 m of fencing." || w["editable"] != true || left < 44*60 || left > 45*60 {
		t.Errorf("after the start: %v %v %v", w["scenario"], w["editable"], timed(w))
	}
	// A second press, as from another device, doesn't wind the clock back.
	r.ago(10 * time.Minute)
	if again, _ := timed(r.start())["seconds_left"].(float64); again > 35*60 {
		t.Errorf("starting again gave the time back: %v seconds left", again)
	}
	if code, out := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "40 / 4 = 10"}); code != http.StatusCreated {
		t.Errorf("hand in during the time = %d %v", code, out)
	}
}

func TestTheDueTimeEndsASittingWhenNothingIsTakenLate(t *testing.T) {
	r := newTimed(t, `{"allow_late":false}`)
	r.run(`UPDATE assessments_assessment SET due_at = now() + interval '10 minutes' WHERE id = $1`, r.assessment)
	if at := timed(r.work()); at["minutes"] != 10.0 {
		t.Errorf("ten minutes before it closes it offers %v", at["minutes"])
	}
	if left, _ := timed(r.start())["seconds_left"].(float64); left > 10*60 || left < 9*60 {
		t.Errorf("%v seconds left of the ten minutes before it closes", left)
	}
	late := newTimed(t, `{"allow_late":false}`)
	late.run(`UPDATE assessments_assessment SET due_at = now() - interval '1 minute' WHERE id = $1`, late.assessment)
	if code, out := late.Call(late.learner, http.MethodPost, late.path+"/start/", nil); code != http.StatusConflict || out["code"] != "closed" {
		t.Errorf("start after it closed = %d %v", code, out)
	}
	plain := newRoom(t, `{}`)
	if code, out := plain.Call(plain.learner, http.MethodPost, plain.path+"/start/", nil); code != http.StatusConflict || out["code"] != "not_timed" {
		t.Errorf("start work with no limit = %d %v", code, out)
	}
	if w := plain.work(); w["timed"] != nil || w["editable"] != true {
		t.Errorf("work with no limit has one: %v", w["timed"])
	}
}

func TestWhatWasWrittenGoesInWhenTimeRunsOut(t *testing.T) {
	r := newTimed(t, `{"allow_late":true,"allow_resubmit":true,"require_viva":true}`)
	r.start()
	if code, out := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "40 / 4 = 10 m a side"}); code != http.StatusOK {
		t.Fatalf("save = %d %v", code, out)
	}
	if n, err := CloseTimedWork(r.T.Context(), r.Pool); err != nil || n != 0 {
		t.Errorf("work still being done was closed: %d %v", n, err)
	}
	// Two minutes past the end, with the learner gone.
	r.ago(47 * time.Minute)
	if code, out := r.Call(r.learner, http.MethodPut, r.path+"/work/", map[string]any{"solution": "changed after the bell"}); code != http.StatusConflict || out["code"] != "time_up" {
		t.Errorf("save after the time = %d %v", code, out)
	}
	if _, err := CloseTimedWork(r.T.Context(), r.Pool); err != nil {
		t.Fatal(err)
	}
	var status, text string
	var early bool
	if err := r.Pool.QueryRow(r.T.Context(), `SELECT s.status, s.answers_data ->> 'text', s.submitted_at = t.ends_at FROM assessments_submission s
		JOIN work_sittings t ON t.assessment_id = s.assessment_id AND t.student_id = s.student_id WHERE s.assessment_id = $1`, r.assessment).Scan(&status, &text, &early); err != nil {
		t.Fatal(err)
	}
	if status != "submitted" || !strings.Contains(text, "10 m a side") || !early {
		t.Errorf("handed in %q as %q, at the end of the time: %v", text, status, early)
	}
	if got := r.id(`SELECT count(*) FROM inbox_notifications WHERE user_id = $1`, r.teacher); got != 1 {
		t.Errorf("the teacher was told %d times", got)
	}
	if n, err := CloseTimedWork(r.T.Context(), r.Pool); err != nil || n != 0 {
		t.Errorf("it was handed in twice: %d %v", n, err)
	}
	// Another attempt is not another 45 minutes.
	if w := r.work(); w["status"] != "submitted" || w["editable"] != false {
		t.Errorf("after the time: %v, editable %v", w["status"], w["editable"])
	}

	// Returned work is put right in the days the teacher gave, not in the minutes.
	r.run(`UPDATE assessments_submission SET status = 'returned' WHERE assessment_id = $1`, r.assessment)
	r.run(`INSERT INTO work_returns (submission_id, note, hand_in_by, answers) SELECT id, 'Say why it is a square.', now() + interval '2 days', answers_data FROM assessments_submission WHERE assessment_id = $1`, r.assessment)
	if w := r.work(); w["editable"] != true || w["scenario"] == "" {
		t.Errorf("returned work is shut: editable %v", w["editable"])
	}
}

func TestNothingGoesInWhenNothingWasWritten(t *testing.T) {
	r := newTimed(t, `{"allow_late":true}`)
	r.start()
	r.ago(time.Hour)
	// Opening it again settles it too, with no wait for the next round.
	if w := r.work(); w["status"] != "due" || w["editable"] != false || timed(w)["seconds_left"] != 0.0 {
		t.Errorf("out of time with nothing written: %v, editable %v, %v", w["status"], w["editable"], timed(w))
	}
	if n := r.id(`SELECT count(*) FROM assessments_submission WHERE assessment_id = $1`, r.assessment); n != 0 {
		t.Errorf("%d empty hand-ins", n)
	}
	if n := r.id(`SELECT count(*) FROM work_sittings WHERE assessment_id = $1 AND closed_at IS NOT NULL`, r.assessment); n != 1 {
		t.Error("the sitting was left open")
	}
}

// On the bell the app sends what is on the page, viva or not.
func TestWorkSentOnTheBellIsTaken(t *testing.T) {
	r := newTimed(t, `{"allow_late":true,"require_viva":true}`)
	r.start()
	if code, out := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "40 / 4 = 10"}); code != http.StatusConflict || fmt.Sprint(out["missing"]) != "[viva]" {
		t.Errorf("without its viva during the time = %d %v", code, out)
	}
	r.ago(45*time.Minute + 5*time.Second)
	if code, out := r.Call(r.learner, http.MethodPost, r.path+"/submit/", map[string]any{"solution": "40 / 4 = 10"}); code != http.StatusCreated {
		t.Errorf("sent on the bell = %d %v", code, out)
	}
}
