package studyrecs

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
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

// Maple's own suggestions never come before what a teacher chose, even a teacher's optional challenge, and keep the order
// the learner's needs put them in.
func TestWhatMapleSuggestsFollowsWhatATeacherSetInTheOrderOfNeed(t *testing.T) {
	items := append([]planItem{{ID: "rec-1", Purpose: "challenge", EffortMinutes: 60, Source: "teacher", Resource: map[string]any{}, Teachers: []teacherRef{{ID: 4}}}},
		suggestions([]nextsteps.Step{
			{OutcomeID: 9, Title: "Try: Water", Minutes: 40}, {OutcomeID: 2, Title: "Set by a teacher", Set: true}, {TopicID: 3, Title: "Practise: Ratio", Minutes: 15},
		})...)
	got := fallback(candidates(items))
	if got.Next == nil || got.Next.ID != "rec-1" || !slices.Equal(ids(got.Alternatives), []string{"need-outcome-9", "need-topic-3"}) {
		t.Errorf("order = %+v", got)
	}
	cands := candidates(items)
	if first, second := *cands[1].Features["skill_fit"], *cands[2].Features["skill_fit"]; first <= second || first > 1 || second < 0 {
		t.Errorf("the greater need fits better: %v, then %v", first, second)
	}
}

func TestWhyKeepsOneStopAfterAnOutcomeThatEndsWithOne(t *testing.T) {
	it := planItem{Teachers: []teacherRef{{Name: "Tessa Nakimuli"}}, Required: true, Skill: "Work out a profit.", Answers: "Market day", Criterion: "Your next marked work shows it."}
	want := "Tessa Nakimuli set this for Work out a profit, after your work in \u201cMarket day\u201d. Done when: Your next marked work shows it."
	if got := why(it); got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
}

func TestTheNextActionIsSomethingThatOpens(t *testing.T) {
	item := func(id string, opens bool) planItem {
		return planItem{ID: id, Resource: map[string]any{"available": opens}}
	}
	gone, here, more := item("gone", false), item("here", true), item("more", true)
	for what, c := range map[string]struct {
		next, others []planItem
		want         []string
	}{
		"it opens":                     {[]planItem{here}, []planItem{gone, more}, []string{"here", "gone", "more"}},
		"it doesn't, another does":     {[]planItem{gone}, []planItem{here, more}, []string{"here", "gone", "more"}},
		"nothing opens":                {[]planItem{gone}, []planItem{gone}, []string{"gone", "gone"}},
		"there is nothing in the plan": {nil, nil, nil},
	} {
		now, rest := openFirst(c.next, c.others)
		var got []string
		for _, it := range append(slices.Clone(now), rest...) {
			got = append(got, it.ID)
		}
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", what, got, c.want)
		}
	}
}
