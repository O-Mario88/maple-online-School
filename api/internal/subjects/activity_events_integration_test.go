package subjects

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// activityEvent is an event of assessed activity work as the outbox holds it.
type activityEvent struct {
	id, aggregate, status string
	revision              int
	raw                   string
	payload               map[string]any
}

func (fw followUpWorld) events(t *testing.T, learner int64) []activityEvent {
	t.Helper()
	rows, err := fw.w.Pool.Query(t.Context(), `SELECT event_id, assessment_id, status, revision, payload::text
		FROM analytics_processing_events WHERE learner_id = $1 AND event_type = 'activity_assessed' ORDER BY revision, occurred_at, event_id`, learner)
	if err != nil {
		t.Fatalf("events: %v", err)
	}
	defer rows.Close()
	var out []activityEvent
	for rows.Next() {
		var e activityEvent
		if err := rows.Scan(&e.id, &e.aggregate, &e.status, &e.revision, &e.raw); err != nil {
			t.Fatalf("event: %v", err)
		}
		if err := json.Unmarshal([]byte(e.raw), &e.payload); err != nil {
			t.Fatalf("event payload: %v", err)
		}
		out = append(out, e)
	}
	return out
}

// Assessing an activity commits an event for Python with the assessment (docs/learning-framework.md, step 7): who,
// which work and task, how much support the work had, how many times it was handed in and the level on each outcome.
// Returned work is no evidence and writes none. A correction is a later revision of the same work's event, and a
// follow-up task's event says what it followed and how long after. No event carries what the learner wrote, the
// teacher's feedback or the task's notes.
func TestAssessingAnActivityCommitsAnEventForAnalytics(t *testing.T) {
	fw := newFollowUpWorld(t)
	attempt := fw.does(t, fw.learner, fw.source)
	if got := fw.events(t, fw.learner); len(got) != 0 {
		t.Fatalf("handing in wrote events: %v", got)
	}

	results := func(level string) []map[string]any {
		return []map[string]any{{"criterion_id": fw.criteria[0], "level": level}, {"criterion_id": fw.criteria[1], "level": "developing"}}
	}
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/", attempt),
		map[string]any{"outcome": "returned", "feedback": "Share by plot size.", "criteria": results("developing")}); code != http.StatusCreated {
		t.Fatalf("return = %d %v", code, body)
	}
	if got := fw.events(t, fw.learner); len(got) != 0 {
		t.Errorf("returning work for improvement wrote events: %v", got)
	}
	fw.does(t, fw.learner, fw.source)
	fw.assess(t, attempt, fw.criteria, "developing")

	got := fw.events(t, fw.learner)
	if len(got) != 1 {
		t.Fatalf("after one assessment the events = %v", got)
	}
	first := got[0]
	if first.status != "pending" || first.aggregate != fmt.Sprintf("activity-attempt-%d", attempt) || !strings.HasPrefix(first.id, "activity-assessment-") {
		t.Errorf("the event = %+v", first)
	}
	p := first.payload
	outcomes := list(p["outcomes"])
	if num(p["schema_version"]) != 1 || num(p["attempt_id"]) != attempt || num(p["item_id"]) != fw.source || p["state"] != "assessed" ||
		p["support"] != "unknown" || p["purpose"] != "" || num(p["hand_ins"]) != 2 || p["delay_days"] != nil ||
		len(fmt.Sprint(p["handed_in_on"])) != len("2026-12-24") || len(fmt.Sprint(p["assessed_on"])) != len("2026-12-24") ||
		len(outcomes) != 1 || num(outcomes[0]["outcome_id"]) != fw.outcomes[0] || outcomes[0]["level"] != "developing" {
		t.Errorf("the event's payload = %v", p)
	}
	for _, private := range []string{"Read.", "Share by plot size.", "Shares by size.", "Count first.", "600", "feedback", "response", "notes"} {
		if strings.Contains(first.raw, private) {
			t.Errorf("the event carries %q: %s", private, first.raw)
		}
	}

	// A correction is a later revision of the same work.
	if code, body := fw.staff(fw.teacher2, http.MethodPost, fmt.Sprintf("attempts/%d/assessment/correction/", attempt),
		map[string]any{"reason": "The level was entered on the wrong row.", "feedback": "A fair plan.", "criteria": results("demonstrating")}); code != http.StatusCreated {
		t.Fatalf("correct = %d %v", code, body)
	}
	got = fw.events(t, fw.learner)
	if len(got) != 2 || got[0].id != first.id || got[0].raw != first.raw {
		t.Fatalf("after a correction the events = %v", got)
	}
	second := got[1]
	if second.aggregate != first.aggregate || second.revision <= first.revision || second.status != "pending" ||
		list(second.payload["outcomes"])[0]["level"] != "demonstrating" || strings.Contains(second.raw, "wrong row") {
		t.Errorf("the correction's event = %+v", second)
	}

	// A follow-up task's event says what it is and how long after the first work it was handed in.
	fw.exec(`UPDATE activity_attempts SET submitted_at = submitted_at - interval '15 days' WHERE id = $1`, attempt)
	code, read := fw.schedule(attempt, map[string]any{"activity_id": fw.task})
	if code != http.StatusCreated {
		t.Fatalf("schedule = %d %v", code, read)
	}
	work := fw.does(t, fw.learner, fw.task)
	fw.assess(t, work, fw.taskCrit, "demonstrating")
	got = fw.events(t, fw.learner)
	if len(got) != 3 {
		t.Fatalf("after the follow-up the events = %v", got)
	}
	var follow activityEvent
	for _, e := range got {
		if num(e.payload["attempt_id"]) == work {
			follow = e
		}
	}
	if p := follow.payload; p["purpose"] != "transfer" || p["support"] != "independent" || num(p["delay_days"]) != 15 ||
		num(p["item_id"]) != fw.task || num(p["hand_ins"]) != 1 {
		t.Errorf("the follow-up task's event = %v", follow.payload)
	}
}
