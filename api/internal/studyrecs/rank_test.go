package studyrecs

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func ids(refs []rankedRef) []string {
	out := make([]string, len(refs))
	for i, r := range refs {
		out[i] = r.ID
	}
	return out
}

func TestTheFallbackOrderPutsRequiredWorkFirstAndNeverDropsIt(t *testing.T) {
	got := fallback([]candidate{
		{ID: "stretch", Priority: "stretch", EffortMinutes: 20},
		{ID: "late", Priority: "teacher_required", Required: true, EffortMinutes: 100, due: "2026-12-30"},
		{ID: "soon", Priority: "teacher_required", Required: true, EffortMinutes: 100, due: "2026-12-22"},
		{ID: "gap", Priority: "exam_gap", EffortMinutes: 10},
	})
	if got.Next == nil || got.Next.ID != "soon" {
		t.Fatalf("the earliest required work comes first: %+v", got.Next)
	}
	if a := ids(got.Alternatives); len(a) != 2 || a[0] != "late" || a[1] != "gap" {
		t.Errorf("two alternatives in rule order: %v", a)
	}
	if w := ids(got.Week); len(w) != 2 || w[0] != "soon" || w[1] != "late" {
		t.Errorf("required work stays in the week even over the weekly time: %v", w)
	}
	if d := ids(got.Deferred); len(d) != 2 || len(got.Conflicts) != 1 {
		t.Errorf("optional work waits and the clash is named: %v %v", d, got.Conflicts)
	}
}

func TestTheRankerUsesTheAnalyticsRulesAndFallsBackWhenTheyAreDown(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/study/rank" {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"next_action": map[string]any{"candidate_id": "b"},
			"alternatives": []any{}, "week": []any{map[string]any{"candidate_id": "b"}}, "rule_version": "study-rank-pilot-2026-12"})
	}))
	cands := []candidate{{ID: "a", Priority: "stretch", EffortMinutes: 5}, {ID: "b", Priority: "stretch", EffortMinutes: 5}}
	got, how := NewRanker(srv.URL).Rank(context.Background(), cands)
	if how != "python-rules" || got.Next.ID != "b" {
		t.Errorf("the analytics order is used: %s %+v", how, got.Next)
	}
	srv.Close()
	got, how = NewRanker(srv.URL).Rank(context.Background(), cands)
	if how != "rules-fallback" || got.Next.ID != "a" {
		t.Errorf("an outage falls back to the stable order: %s %+v", how, got.Next)
	}
}
