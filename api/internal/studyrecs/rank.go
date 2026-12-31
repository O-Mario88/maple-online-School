package studyrecs

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"
)

// eat is Uganda's clock: the plan's day is the learner's day, whatever zone the server is in.
var eat = time.FixedZone("EAT", 3*60*60)

// weeklyMinutes is the learner's study time a plan fills before further suggestions wait for next week.
const weeklyMinutes = 150

// maxAlternatives is how many optional alternatives sit beside the next action.
const maxAlternatives = 2

const rankTimeout = 3 * time.Second

// errNoAnalytics is an unset analytics address: the plan uses the stable rule order.
var errNoAnalytics = errors.New("studyrecs: analytics not configured")

// Ranker asks Maple's Python analytics (POST /v1/study/rank) to order a learner's study actions by its
// deterministic rules. When it can't be reached, the plan falls back to the same priorities in a stable
// order, and says so, so accepted work is never hidden by an outage.
type Ranker struct {
	base   string
	client *http.Client
}

// NewRanker reaches the analytics service at base (empty: always the fallback order).
func NewRanker(base string) *Ranker {
	return &Ranker{base: strings.TrimRight(base, "/"), client: &http.Client{Timeout: rankTimeout}}
}

// candidate is one study action as the Python rules take it.
type candidate struct {
	ID             string              `json:"candidate_id"`
	Priority       string              `json:"priority"`
	Features       map[string]*float64 `json:"features"`
	EffortMinutes  int                 `json:"effort_minutes"`
	Required       bool                `json:"required"`
	EquivalenceKey string              `json:"equivalence_key,omitempty"`
	TeacherIDs     []int64             `json:"teacher_ids"`
	Format         string              `json:"format"`
	due            string
	need           int // where a suggestion of Maple's stands among the learner's needs, from 1; 0 for a teacher's
}

type rankedRef struct {
	ID string `json:"candidate_id"`
}

// order is a plan's shape: ids only; the handler fills in the items.
type order struct {
	Next         *rankedRef  `json:"next_action"`
	Alternatives []rankedRef `json:"alternatives"`
	Week         []rankedRef `json:"week"`
	Deferred     []rankedRef `json:"deferred"`
	Conflicts    []string    `json:"conflicts"`
	RuleVersion  string      `json:"rule_version"`
}

// Rank orders the candidates; the second value names how ("python-rules" or "rules-fallback").
func (r *Ranker) Rank(ctx context.Context, cands []candidate) (order, string) {
	if len(cands) == 0 {
		return order{}, "python-rules"
	}
	got, err := r.remote(ctx, cands)
	if err == nil {
		return got, "python-rules"
	}
	return fallback(cands), "rules-fallback"
}

func (r *Ranker) remote(ctx context.Context, cands []candidate) (order, error) {
	if r == nil || r.base == "" {
		return order{}, errNoAnalytics
	}
	body, err := json.Marshal(map[string]any{"candidates": cands, "budget_minutes": weeklyMinutes,
		"today": time.Now().In(eat).Format(time.DateOnly)})
	if err != nil {
		return order{}, fmt.Errorf("rank body: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, rankTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.base+"/v1/study/rank", bytes.NewReader(body))
	if err != nil {
		return order{}, fmt.Errorf("rank request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := r.client.Do(req)
	if err != nil {
		return order{}, fmt.Errorf("rank: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return order{}, fmt.Errorf("rank: status %d", res.StatusCode)
	}
	var out order
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		return order{}, fmt.Errorf("rank answer: %w", err)
	}
	return out, nil
}

var priorityRank = map[string]int{
	"teacher_required": 0, "blocking_prerequisite": 1, "exam_gap": 2, "due_retrieval": 3, "stretch": 4,
}

// fallback is the plan in the rules' priority order without scores: required work first, then the earliest
// due, the lightest and the stable id; required work is never dropped by the weekly time.
func fallback(cands []candidate) order {
	sorted := append([]candidate(nil), cands...)
	sort.SliceStable(sorted, func(i, j int) bool {
		a, b := sorted[i], sorted[j]
		if priorityRank[a.Priority] != priorityRank[b.Priority] {
			return priorityRank[a.Priority] < priorityRank[b.Priority]
		}
		if a.need != b.need {
			return a.need < b.need
		}
		if a.due != b.due {
			return a.due != "" && (b.due == "" || a.due < b.due)
		}
		if a.EffortMinutes != b.EffortMinutes {
			return a.EffortMinutes < b.EffortMinutes
		}
		return a.ID < b.ID
	})
	out := order{RuleVersion: "rules-fallback"}
	used := 0
	for _, c := range sorted {
		if c.Required {
			used += c.EffortMinutes
		}
	}
	if used > weeklyMinutes {
		out.Conflicts = append(out.Conflicts, fmt.Sprintf("required work exceeds the learner's weekly time: %d of %d minutes", used, weeklyMinutes))
	}
	for i, c := range sorted {
		ref := rankedRef{ID: c.ID}
		switch {
		case i == 0:
			out.Next = &ref
		case i <= maxAlternatives:
			out.Alternatives = append(out.Alternatives, ref)
		}
		switch {
		case c.Required:
			out.Week = append(out.Week, ref)
		case used+c.EffortMinutes <= weeklyMinutes:
			used += c.EffortMinutes
			out.Week = append(out.Week, ref)
		default:
			out.Deferred = append(out.Deferred, ref)
		}
	}
	return out
}
