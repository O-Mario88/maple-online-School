package practice

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// mockWorld is a learner at a three-question paper of 90 minutes, each question's right option being its third.
type mockWorld struct {
	practiceWorld
	id int64
}

func newMockWorld(t *testing.T) mockWorld {
	p := newPracticeWorld(t)
	return mockWorld{p, p.paper("test-uce", 2023, 3, true)}
}

func (m mockWorld) call(method, rest string, body any) (int, map[string]any) {
	m.w.T.Helper()
	return m.w.Call(m.learner, method, fmt.Sprintf("%s%d/%s", listURL, m.id, rest), body)
}

func (m mockWorld) passes(minutes int) {
	m.w.T.Helper()
	if _, err := m.w.Pool.Exec(context.Background(), `UPDATE practice_attempts SET ends_at = ends_at - make_interval(mins => $2)
		WHERE user_id = $1 AND NOT completed`, m.learner, minutes); err != nil {
		m.w.T.Fatal(err)
	}
}

func (m mockWorld) solutionsShown() int {
	m.w.T.Helper()
	_, paper := m.call(http.MethodGet, "", nil)
	shown := 0
	for _, q := range paper["questions"].([]any) {
		if q.(map[string]any)["solution"] != nil {
			shown++
		}
	}
	return shown
}

func TestATimedMockKeepsItsSolutionsUntilItIsSubmitted(t *testing.T) {
	m := newMockWorld(t)
	code, started := m.call(http.MethodPost, "mock/", nil)
	if left, _ := started["seconds_left"].(float64); code != http.StatusCreated || left < 1 {
		t.Fatalf("start = %d %v", code, started)
	}
	code, got := m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 0})
	if code != http.StatusOK || got["correct"] != nil || got["solution"] != nil {
		t.Fatalf("answering in a mock = %d %v", code, got)
	}
	// As on paper, an answer may be changed until the paper is handed in.
	if code, got = m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2}); code != http.StatusOK || got["option"] != float64(2) {
		t.Fatalf("changing an answer = %d %v", code, got)
	}
	if n := m.solutionsShown(); n != 0 {
		t.Fatalf("%d solutions shown during the mock", n)
	}
	code, kept := m.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2}, "completed": false, "current": 2})
	if code != http.StatusCreated || len(kept["solutions"].([]any)) != 0 || kept["correct"] != nil || kept["percent"] != nil {
		t.Fatalf("leaving part-way gave the marks away: %d %v", code, kept)
	}
	if _, record := m.w.Call(m.learner, http.MethodGet, pathRecord, nil); record["attempts"].([]any)[0].(map[string]any)["correct"] != nil {
		t.Errorf("the record marks a mock still being sat: %v", record["attempts"])
	}
	code, done := m.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2}, "completed": true})
	if code != http.StatusCreated || len(done["solutions"].([]any)) != 3 || done["correct"] != float64(1) || done["mode"] != "mock" {
		t.Fatalf("submit = %d %v", code, done)
	}
}

func TestAMocksClockIsTheServers(t *testing.T) {
	m := newMockWorld(t)
	_, started := m.call(http.MethodPost, "mock/", nil)
	m.passes(10)
	// Neither leaving with a longer time nor starting again gives time back.
	m.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2}, "completed": false, "seconds_left": int(started["seconds_left"].(float64))})
	_, paper := m.call(http.MethodGet, "", nil)
	resume, _ := paper["resume"].(map[string]any)
	if left, _ := resume["seconds_left"].(float64); resume["mode"] != "mock" || left > started["seconds_left"].(float64)-590 {
		t.Fatalf("ten minutes on, the sitting is %v", resume)
	}
	code, again := m.call(http.MethodPost, "mock/", nil)
	if code != http.StatusOK || again["seconds_left"].(float64) > started["seconds_left"].(float64)-590 {
		t.Fatalf("starting again = %d %v", code, again)
	}
}

func TestAMockEndsWhenItsTimeIsUpWithTheAnswersKept(t *testing.T) {
	m := newMockWorld(t)
	m.call(http.MethodPost, "mock/", nil)
	m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
	m.passes(10_000)
	if code, body := m.call(http.MethodPost, "answers/", map[string]any{"n": 2, "option": 2}); code != http.StatusConflict {
		t.Fatalf("answering after time = %d %v", code, body)
	}
	// A late sheet adds nothing: what the server kept in time is what is marked.
	code, late := m.call(http.MethodPost, "attempts/", map[string]any{"answers": map[string]int{"1": 2, "2": 2, "3": 2}, "completed": true, "mode": "mock"})
	if code != http.StatusCreated || late["correct"] != float64(1) || late["answered"] != float64(1) || len(late["solutions"].([]any)) != 3 {
		t.Fatalf("a late sheet = %d %v", code, late)
	}
	// The learner is told which answers were marked, so an answer that came too late isn't shown as one of them.
	if sheet := fmt.Sprint(late["answers"]); sheet != "map[1:2]" {
		t.Errorf("answers marked = %s, want the one kept in time", sheet)
	}
	_, record := m.w.Call(m.learner, http.MethodGet, pathRecord, nil)
	if rows := record["attempts"].([]any); len(rows) != 1 || rows[0].(map[string]any)["completed"] != true {
		t.Errorf("record = %v", rows)
	}
}

func TestAMocksSheetSentTwiceIsMarkedOnce(t *testing.T) {
	m := newMockWorld(t)
	sheet := map[string]any{"answers": map[string]int{"1": 2}, "completed": true, "mode": "mock"}
	if code, body := m.call(http.MethodPost, "attempts/", sheet); code != http.StatusConflict || body["code"] != "no_mock" {
		t.Fatalf("a mock's sheet with no mock = %d %v", code, body)
	}
	if n := m.solutionsShown(); n != 0 {
		t.Fatalf("it opened %d solutions", n)
	}
	m.call(http.MethodPost, "mock/", nil)
	_, first := m.call(http.MethodPost, "attempts/", sheet)
	if code, second := m.call(http.MethodPost, "attempts/", sheet); code != http.StatusCreated || second["id"] != first["id"] || fmt.Sprint(second["answers"]) != "map[1:2]" {
		t.Errorf("sent twice = %d %v, first %v", code, second["id"], first["id"])
	}
}

func TestAPageLeftOpenWritesOnlyToItsOwnSitting(t *testing.T) {
	m := newMockWorld(t)
	if code, body := m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2, "mode": "mock"}); code != http.StatusConflict || body["code"] != "no_mock" {
		t.Fatalf("a mock's answer with no mock = %d %v", code, body)
	}
	m.call(http.MethodPost, "mock/", nil)
	if code, body := m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2, "mode": "practice"}); code != http.StatusConflict || body["code"] != "mock_open" {
		t.Errorf("a practice answer in a mock = %d %v", code, body)
	}
	sheet := map[string]any{"answers": map[string]int{"1": 2}, "completed": true, "mode": "practice"}
	if code, body := m.call(http.MethodPost, "attempts/", sheet); code != http.StatusConflict || body["code"] != "mock_open" {
		t.Errorf("a practice sheet handed in a mock = %d %v", code, body)
	}
	if n := m.solutionsShown(); n != 0 {
		t.Errorf("%d solutions shown", n)
	}
}

func TestAMockWaitsForPracticeLeftPartWay(t *testing.T) {
	m := newMockWorld(t)
	m.call(http.MethodPost, "answers/", map[string]any{"n": 1, "option": 2})
	if code, body := m.call(http.MethodPost, "mock/", nil); code != http.StatusConflict || body["code"] != "practice_open" {
		t.Fatalf("a mock over practice left part-way = %d %v", code, body)
	}
	if n := m.solutionsShown(); n != 1 {
		t.Errorf("the practice was changed: %d solutions", n)
	}
}
