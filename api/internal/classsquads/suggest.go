package classsquads

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

// How a class can be shared out. Python compares the assessed work for the first four; the last two are by chance.
var (
	comparedMethods = []string{"mixed", "gaps", "revision", "recommended"}
	chanceMethods   = []string{"random", "project"}
)

const (
	byPython = "python-rules"
	byChance = "chance"
	// byEven is a class shared out evenly because its work could not be compared.
	byEven = "even"

	groupTimeout = 3 * time.Second
)

var errNoAnalytics = errors.New("analytics not configured")

// Suggested is one squad a class could be shared out into. Why is for the teacher alone.
type Suggested struct {
	Name     string  `json:"name"`
	Why      string  `json:"why"`
	Learners []int64 `json:"learner_ids"`
	// Minutes is the required study each learner already has under way, in the learners' order.
	Minutes []int `json:"workload_minutes"`
}

// Alone is what a learner may do instead of joining a squad: a published exercise on the same topic.
type Alone struct {
	Exercise int64  `json:"exercise_id"`
	Title    string `json:"title"`
}

// Suggestion is a class shared out. Nothing is stored: the teacher changes it and sends it to groups/.
type Suggestion struct {
	By       string      `json:"by"`
	Outcomes []Outcome   `json:"outcomes"`
	Groups   []Suggested `json:"groups"`
	// Alone is nil where Maple holds no exercise on the topic: the teacher then says what else there is.
	Alone *Alone `json:"alternative"`
}

// grouped is one group as the Python rules answer: learners by their place in the class's list, and how many of them
// have shown the outcome it is about, need more practice on it, or have no assessed work.
type grouped struct {
	Learners   []int  `json:"learners"`
	Basis      string `json:"basis"`
	Focus      *int64 `json:"focus"`
	Shown      int    `json:"shown"`
	Needs      int    `json:"needs"`
	Unassessed int    `json:"unassessed"`
}

// grouper asks Maple's Python analytics (POST /v1/squads/groups) how a class could be shared out.
type grouper struct {
	base   string
	client *http.Client
}

// WithAnalytics is where Maple's Python analytics answer; empty, a class is shared out evenly and the teacher is told.
func (h *Handler) WithAnalytics(base string) *Handler {
	h.groups = grouper{base: strings.TrimRight(base, "/"), client: &http.Client{Timeout: groupTimeout}}
	return h
}

type groupLearner struct {
	Ref    int              `json:"ref"`
	Levels map[int64]string `json:"levels"`
}

// compare sends the class as numbers: no names or accounts, only each learner's latest level on each outcome.
func (g grouper) compare(ctx context.Context, method string, size int, outcomes []int64, learners []groupLearner) ([]grouped, error) {
	if g.base == "" {
		return nil, errNoAnalytics
	}
	body, err := json.Marshal(map[string]any{"method": method, "size": size, "outcomes": outcomes, "learners": learners})
	if err != nil {
		return nil, fmt.Errorf("groups body: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, groupTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.base+"/v1/squads/groups", bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("groups request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := g.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("groups: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("groups: status %d", res.StatusCode)
	}
	var out struct {
		Groups []grouped `json:"groups"`
	}
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("groups answer: %w", err)
	}
	return out.Groups, sensible(out.Groups, len(learners), size)
}

// sensible is whether an answer places every learner once and keeps to the size.
func sensible(groups []grouped, learners, size int) error {
	seen := make(map[int]bool, learners)
	for _, g := range groups {
		if len(g.Learners) < squadMin || len(g.Learners) > size {
			return fmt.Errorf("groups answer: a group of %d", len(g.Learners))
		}
		for _, at := range g.Learners {
			if at < 0 || at >= learners || seen[at] {
				return fmt.Errorf("groups answer: learner %d is unknown or placed twice", at)
			}
			seen[at] = true
		}
	}
	if len(seen) != learners {
		return fmt.Errorf("groups answer: %d of %d learners placed", len(seen), learners)
	}
	return nil
}

// evenly shares learners out by chance: no group is over the size, and none differs from another by more than one.
func evenly(learners, size int) []grouped {
	out := make([]grouped, (learners+size-1)/size)
	for i, at := range rand.Perm(learners) {
		g := &out[i%len(out)]
		g.Learners = append(g.Learners, at)
	}
	return out
}

// suggest is the class's teacher asking how the class could be shared out into squads for one topic.
func (h *Handler) suggest(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Class  int64  `json:"class_id"`
		Method string `json:"method"`
		Topic  int64  `json:"topic_id"`
		Max    int    `json:"max_members"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Class <= 0 ||
		(!slices.Contains(comparedMethods, in.Method) && !slices.Contains(chanceMethods, in.Method)) {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the class and how to group it.")
		return
	}
	if in.Max < squadMin || in.Max > squadMax {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("A squad has from %d to %d learners.", squadMin, squadMax))
		return
	}
	out, err := h.suggestion(r.Context(), callerOf(r), in.Class, in.Topic, in.Method, in.Max)
	if err != nil {
		h.made(w, 0, Detail{}, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) suggestion(ctx context.Context, teacher, class, topic int64, method string, size int) (Suggestion, error) {
	roster, err := h.store.roster(ctx, teacher, class)
	if err != nil {
		return Suggestion{}, err
	}
	at := slices.IndexFunc(roster.Topics, func(t RosterTopic) bool { return t.ID == topic })
	if at < 0 {
		return Suggestion{}, invalid("Choose a topic of the class's subject.")
	}
	n := len(roster.Learners)
	switch squads := (n + size - 1) / size; {
	case n < squadMin:
		return Suggestion{}, invalid(fmt.Sprintf("The class needs at least %d learners.", squadMin))
	case n/squads < squadMin:
		return Suggestion{}, invalid("One learner would be left alone. Put more learners in each squad.")
	case squads > maxGroups:
		return Suggestion{}, invalid(fmt.Sprintf("That makes more than %d squads. Put more learners in each.", maxGroups))
	}
	out := Suggestion{By: byChance, Outcomes: roster.Topics[at].Outcomes}
	if out.Alone, err = h.store.alone(ctx, class, topic); err != nil {
		return Suggestion{}, err
	}
	ids := make([]int64, n)
	for i, l := range roster.Learners {
		ids[i] = l.Learner
	}
	busy, err := studyrecs.Workload(ctx, h.store.pool, ids)
	if err != nil {
		return Suggestion{}, err
	}
	var groups []grouped
	if slices.Contains(comparedMethods, method) {
		learners, err := h.store.levels(ctx, roster.Learners, topic)
		if err != nil {
			return Suggestion{}, err
		}
		outcomes := make([]int64, len(roster.Topics[at].Outcomes))
		for i, o := range roster.Topics[at].Outcomes {
			outcomes[i] = o.ID
		}
		out.By = byPython
		if groups, err = h.groups.compare(ctx, method, size, outcomes, learners); err != nil {
			slog.WarnContext(ctx, "suggested squads fall back to even ones", "error", err)
			out.By, groups = byEven, nil
		}
	}
	if groups == nil {
		groups = evenly(n, size)
	}
	names, err := h.store.freeNames(ctx, class, roster.Topics[at].Name, len(groups))
	if err != nil {
		return Suggestion{}, err
	}
	out.Groups = make([]Suggested, len(groups))
	for i, g := range groups {
		s := Suggested{Name: names[i], Why: why(out.By, method, g, roster.Topics[at].Outcomes), Learners: make([]int64, len(g.Learners)), Minutes: make([]int, len(g.Learners))}
		for j, ref := range g.Learners {
			s.Learners[j] = roster.Learners[ref].Learner
			s.Minutes[j] = busy[s.Learners[j]]
		}
		out.Groups[i] = s
	}
	return out, nil
}

// alone is an exercise on the topic any learner of the class may do on their own: the school's first, then Maple's.
func (s *store) alone(ctx context.Context, class, topic int64) (*Alone, error) {
	var out Alone
	err := s.pool.QueryRow(ctx, `SELECT x.id, x.title FROM exercises x JOIN classes_class c ON c.id = $1
		WHERE x.topic_id = $2 AND x.status = 'published' AND (x.institution_id IS NULL OR x.institution_id = c.institution_id)
		ORDER BY x.institution_id IS NULL, x.published_at DESC, x.id DESC LIMIT 1`, class, topic).Scan(&out.Exercise, &out.Title)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find work to do alone: %w", err)
	}
	return &out, nil
}

// levels is each learner's latest standing level on the topic's outcomes, in the order given.
func (s *store) levels(ctx context.Context, learners []Face, topic int64) ([]groupLearner, error) {
	out, place, ids := make([]groupLearner, len(learners)), make(map[int64]int, len(learners)), make([]int64, len(learners))
	for i, l := range learners {
		out[i], place[l.Learner], ids[i] = groupLearner{Ref: i, Levels: map[int64]string{}}, i, l.Learner
	}
	rows, err := s.pool.Query(ctx, `
		SELECT DISTINCT ON (e.learner_id, e.competency_id) e.learner_id, e.competency_id, e.level
		  FROM competency_evidence e JOIN curriculum_topiccompetency o ON o.id = e.competency_id
		 WHERE o.topic_id = $1 AND e.learner_id = ANY($2) AND e.superseded_at IS NULL
		 ORDER BY e.learner_id, e.competency_id, e.recorded_at DESC, e.id DESC`, topic, ids)
	if err != nil {
		return nil, fmt.Errorf("read the class's levels: %w", err)
	}
	var learner, outcome int64
	var level string
	if _, err := pgx.ForEachRow(rows, []any{&learner, &outcome, &level}, func() error {
		out[place[learner]].Levels[outcome] = level
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the class's levels: %w", err)
	}
	return out, nil
}

// freeNames is the topic's name with the next numbers no squad of the class has.
func (s *store) freeNames(ctx context.Context, class int64, topic string, n int) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT lower(name) FROM study_squads WHERE class_id = $1 AND ended_at IS NULL`, class)
	if err != nil {
		return nil, fmt.Errorf("read the class's squads: %w", err)
	}
	taken, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read the class's squads: %w", err)
	}
	out := make([]string, 0, n)
	for i := 1; len(out) < n; i++ {
		if name := squadName(topic, i); !slices.Contains(taken, strings.ToLower(name)) {
			out = append(out, name)
		}
	}
	return out, nil
}

// squadName is the topic's name with the squad's number: "Fractions 2", but "Algebra 1 squad 2" for a topic that ends in
// a number of its own. A long topic is cut so that the number always fits.
func squadName(topic string, number int) string {
	end := " " + strconv.Itoa(number)
	stem := []rune(strings.TrimSpace(topic))
	if len(stem) > 0 && unicode.IsDigit(stem[len(stem)-1]) {
		end = " squad" + end
	}
	if most := maxName - len(end); len(stem) > most {
		stem = []rune(strings.TrimSpace(string(stem[:most])))
	}
	return string(stem) + end
}

// why is what the teacher reads about a group: how its assessed work compares, in numbers and never by name.
func why(by, method string, g grouped, outcomes []Outcome) string {
	switch {
	case by == byChance && method == "project":
		return "Shared out evenly, so each learner can carry a role."
	case by == byChance:
		return ""
	case by == byEven:
		return "Maple could not compare the class's work just now, so learners were shared out evenly."
	case g.Basis == "even":
		return "There is too little assessed work on this topic to go by, so learners were shared out evenly."
	}
	of := len(g.Learners)
	text := ""
	if g.Focus != nil {
		if i := slices.IndexFunc(outcomes, func(o Outcome) bool { return o.ID == *g.Focus }); i >= 0 {
			text = strings.TrimSuffix(outcomes[i].Text, ".")
		}
	}
	switch {
	case text == "" && g.Unassessed == of:
		return "None of these learners has assessed work on this topic yet."
	case text == "":
		return "Nobody here was assessed as needing more practice on this topic."
	}
	said := fmt.Sprintf("%d of these %d %s more practice on “%s”.", g.Needs, of, one(g.Needs, "needs", "need"), text)
	if g.Needs == of {
		said = fmt.Sprintf("All %d need more practice on “%s”.", of, text)
	}
	switch {
	case g.Shown > 0:
		said = fmt.Sprintf("%d of these %d %s shown “%s” and %d %s more practice on it, so they can explain it to one another.",
			g.Shown, of, one(g.Shown, "has", "have"), text, g.Needs, one(g.Needs, "needs", "need"))
	case g.Unassessed == 0:
		said += " Nobody in the squad has shown it yet, so start it with them."
	}
	if g.Unassessed > 0 {
		said += fmt.Sprintf(" %d %s no assessed work on it yet.", g.Unassessed, one(g.Unassessed, "has", "have"))
	}
	return said
}

// one is the word for one learner, or for more.
func one(n int, single, more string) string {
	if n == 1 {
		return single
	}
	return more
}
