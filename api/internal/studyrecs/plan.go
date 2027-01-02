package studyrecs

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
)

// teacherRef is a teacher who set an item, with their own note.
type teacherRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Note string `json:"note"`
}

// planItem is one coordinated study action in a learner's plan. Two teachers who chose the same pages of the
// same book make one item naming both.
type planItem struct {
	ID              string          `json:"id"`
	Recommendations []int64         `json:"recommendations"`
	Subject         string          `json:"subject"`
	Skill           string          `json:"skill"`
	Goal            string          `json:"goal"`
	Criterion       string          `json:"criterion"`
	Purpose         string          `json:"purpose"`
	Required        bool            `json:"required"`
	Resource        map[string]any  `json:"resource"`
	Steps           json.RawMessage `json:"steps"`
	EffortMinutes   int             `json:"effort_minutes"`
	DueOn           string          `json:"due_on"`
	Fallback        string          `json:"fallback"`
	State           string          `json:"state"`
	Why             string          `json:"why"`
	Teachers        []teacherRef    `json:"teachers"`
	// Outcome is the learning outcome it is for, Answers the title of the marked work that showed the need, and Check
	// the work that will show whether it helped; each is empty where the teacher named none.
	Outcome string     `json:"outcome"`
	Answers string     `json:"answers"`
	Check   *planCheck `json:"check"`
	// Source is teacher, or maple for what the learner's own work suggests; a suggestion is never required.
	Source        string `json:"source"`
	outcomeID     int64
	need          int // among Maple's suggestions, from 1
	place         resource
	check         string
	misconception string
	exam          string
}

// planCheck is the work that checks a study, with the page it opens; no link until it opens for the learner.
type planCheck struct {
	Title string `json:"title"`
	Link  string `json:"link"`
}

// learnerRows are the recommendations the learner still has something to do about, oldest first. An exercise they have
// tried is done; whether it helped is for their marked work to show.
func (s *Store) learnerRows(ctx context.Context, learner int64) ([]planItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT r.id, r.subject, r.skill, r.goal, r.criterion, r.purpose, r.required, r.resource_kind,
		       COALESCE(r.content_item_id::text, ''), r.resource_ref, r.resource_title, r.segment, r.steps,
		       r.effort_minutes, COALESCE(to_char(r.due_on, 'YYYY-MM-DD'), ''), r.fallback, rr.state,
		       r.author_id, u.full_name, r.teacher_note, r.misconception, r.exam,
		       COALESCE(c.description, ''), COALESCE(c.id, 0), COALESCE(b.title, ''), r.check_task, r.check_title
		FROM study_recommendation_recipients rr
		JOIN study_recommendations r ON r.id = rr.recommendation_id
		JOIN accounts_user u ON u.id = r.author_id
		LEFT JOIN curriculum_topiccompetency c ON c.id = r.competency_id
		LEFT JOIN competency_evidence_work b ON b.id = rr.evidence_id
		WHERE rr.learner_id = $1 AND r.status = 'active' AND r.in_plan AND rr.state NOT IN ('removed', 'attempted', 'reassessed', 'retained')
		ORDER BY r.id`, learner)
	if err != nil {
		return nil, fmt.Errorf("plan: %w", err)
	}
	defer rows.Close()
	var out []planItem
	for rows.Next() {
		var it planItem
		var id int64
		var kind, item, ref, title, checkTitle string
		var segment []byte
		var t teacherRef
		if err := rows.Scan(&id, &it.Subject, &it.Skill, &it.Goal, &it.Criterion, &it.Purpose, &it.Required, &kind, &item, &ref,
			&title, &segment, &it.Steps, &it.EffortMinutes, &it.DueOn, &it.Fallback, &it.State, &t.ID, &t.Name, &t.Note,
			&it.misconception, &it.exam, &it.Outcome, &it.outcomeID, &it.Answers, &it.check, &checkTitle); err != nil {
			return nil, fmt.Errorf("plan row: %w", err)
		}
		it.Resource = map[string]any{}
		if err := json.Unmarshal(segment, &it.Resource); err != nil {
			return nil, fmt.Errorf("segment: %w", err)
		}
		it.Resource["kind"], it.Resource["title"] = kind, title
		if item != "" {
			it.Resource["content_item"] = item
		}
		if ref != "" {
			it.Resource["ref"] = ref
		}
		if err := json.Unmarshal(segment, &it.place); err != nil {
			return nil, fmt.Errorf("segment: %w", err)
		}
		it.place.Kind, it.place.ContentItem, it.place.Ref = kind, item, ref
		if it.check != "" {
			it.Check = &planCheck{Title: checkTitle}
		}
		it.ID = "rec-" + strconv.FormatInt(id, 10)
		it.Recommendations = []int64{id}
		it.Teachers = []teacherRef{t}
		it.Source = "teacher"
		out = append(out, it)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("plan rows: %w", err)
	}
	return out, nil
}

// place works out what each item opens for the learner today. What can be checked and doesn't open says so, and the
// plan offers what the teacher said to do instead; a sheet named in words from before is left as it was.
func (s *Store) place(ctx context.Context, learner int64, items []planItem) error {
	for i := range items {
		it := &items[i]
		above := Input{Purpose: it.Purpose}.above()
		if it.place.checkable() {
			at, err := opens(ctx, s.pool, it.place, []int64{learner}, above)
			if err != nil {
				return err
			}
			if link := at[learner].link; link != "" {
				it.Resource["link"] = link
			}
			it.Resource["available"] = at[learner].link != ""
			if at[learner].link == "" && it.State != "awaiting_marking" {
				for _, id := range it.Recommendations {
					// The learner gets their plan all the same; the teacher is told the next time it is opened.
					if err := s.tellClosed(ctx, id); err != nil {
						slog.Error("tell the teacher a study no longer opens", "recommendation", id, "err", err)
					}
				}
			}
		}
		if it.Check != nil {
			at, err := opens(ctx, s.pool, resource{Ref: it.check}, []int64{learner}, above)
			if err != nil {
				return err
			}
			it.Check.Link = at[learner].link
		}
	}
	return nil
}

// readerLink opens the library item, at the first page the recommendation names (pages "18-19" opens 18).
func readerLink(item, p string) string {
	link := "/learn/library/" + item
	first := strings.TrimLeftFunc(p, func(r rune) bool { return r < '0' || r > '9' })
	if end := strings.IndexFunc(first, func(r rune) bool { return r < '0' || r > '9' }); end >= 0 {
		first = first[:end]
	}
	if n, err := strconv.Atoi(first); err == nil && n > 0 {
		link += "?page=" + strconv.Itoa(n)
	}
	return link
}

// sameStudy is the key under which two recommendations ask for the same thing: the resource and the part of it.
func sameStudy(it planItem) string {
	seg, _ := json.Marshal(it.Resource)
	return it.Skill + "\x00" + string(seg)
}

// merge folds recommendations for the same study into one item: required if any teacher requires it, the
// earliest due date, the larger time, and every teacher with their own note.
func merge(items []planItem) []planItem {
	var out []planItem
	at := map[string]int{}
	for _, it := range items {
		key := sameStudy(it)
		i, seen := at[key]
		if !seen {
			at[key] = len(out)
			out = append(out, it)
			continue
		}
		m := &out[i]
		m.Recommendations = append(m.Recommendations, it.Recommendations...)
		m.Required = m.Required || it.Required
		m.EffortMinutes = max(m.EffortMinutes, it.EffortMinutes)
		if it.DueOn != "" && (m.DueOn == "" || it.DueOn < m.DueOn) {
			m.DueOn = it.DueOn
		}
		if !slices.ContainsFunc(m.Teachers, func(t teacherRef) bool { return t.ID == it.Teachers[0].ID }) {
			m.Teachers = append(m.Teachers, it.Teachers...)
		}
		if m.Outcome == "" {
			m.Outcome, m.Answers, m.Check = it.Outcome, it.Answers, it.Check
		}
		if it.State == "blocked" {
			m.State = "blocked"
		}
	}
	for i := range out {
		out[i].Why = why(out[i])
	}
	return out
}

func names(ts []teacherRef) string {
	n := make([]string, len(ts))
	for i, t := range ts {
		n[i] = t.Name
	}
	return strings.Join(n, " and ")
}

// setVerb is how strongly the teacher asks for it.
func setVerb(it planItem) string {
	if it.Required {
		return "set"
	}
	return "suggested"
}

// unended is words without their full stop, to stand in the middle of a sentence: the curriculum writes an outcome as one.
func unended(words string) string { return strings.TrimRight(words, ". ") }

// why says, in a line, why the item is in the plan.
func why(it planItem) string {
	line := fmt.Sprintf("%s %s this for %s", names(it.Teachers), setVerb(it), unended(it.Skill))
	if it.Answers != "" {
		line += ", after your work in " + quoted(it.Answers)
	}
	if it.misconception != "" {
		line += ": " + unended(it.misconception)
	}
	return line + ". Done when: " + unended(it.Criterion) + "."
}

var purposePriority = map[string]string{
	"support": "exam_gap", "exam_practice": "exam_gap", "consolidation": "due_retrieval", nextsteps.Retention: "due_retrieval", "challenge": "stretch",
	// Where a learner starts decides what they are given next.
	purposeDiagnostic: "blocking_prerequisite",
}

// effortFit is a deterministic feature: shorter study fits a week more easily (1 at 5 minutes, 0 at 2 hours).
func effortFit(minutes int) float64 {
	const lo, hi = 5.0, 120.0
	m := min(max(float64(minutes), lo), hi)
	return 1 - (m-lo)/(hi-lo)
}

// candidates are the plan's items as the ranking rules take them. Only what is known is given; the rules leave
// the rest out of the score.
func candidates(items []planItem) []candidate {
	out := make([]candidate, len(items))
	needs := 0
	for _, it := range items {
		needs = max(needs, it.need)
	}
	for i, it := range items {
		priority := purposePriority[it.Purpose]
		if it.Required {
			priority = "teacher_required"
		}
		fit := effortFit(it.EffortMinutes)
		features := map[string]*float64{"effort": &fit}
		if it.need > 0 {
			// After everything a teacher chose, the greatest need first.
			priority = "stretch"
			fit := 1 - float64(it.need-1)/float64(needs)
			features["skill_fit"] = &fit
		}
		if it.exam != "" {
			one := 1.0
			features["exam_relevance"] = &one
		}
		ids := make([]int64, len(it.Teachers))
		for j, t := range it.Teachers {
			ids[j] = t.ID
		}
		kind, _ := it.Resource["kind"].(string)
		out[i] = candidate{ID: it.ID, Priority: priority, Features: features, EffortMinutes: it.EffortMinutes,
			Required: it.Required, TeacherIDs: ids, Format: kind, due: it.DueOn, need: it.need}
	}
	return out
}

// openFirst puts something the learner can open now in the next action's place where it no longer opens, and keeps that
// beside it, since it says what to do instead.
func openFirst(next, others []planItem) (now, rest []planItem) {
	opens := func(it planItem) bool { return it.Resource["available"] != false }
	if len(next) == 0 || opens(next[0]) {
		return next, others
	}
	i := slices.IndexFunc(others, opens)
	if i < 0 {
		return next, others
	}
	rest = slices.Clone(others)
	rest[i] = next[0]
	return others[i : i+1], rest
}

// suggestions are what the learner's own work suggests, where no teacher has set anything for the same need.
func suggestions(steps []nextsteps.Step) []planItem {
	out := []planItem{}
	for _, st := range steps {
		if st.Set {
			continue
		}
		// What comes back on its day is ranked by that, and everything else by how much it is needed.
		need, criterion := len(out)+1, "Your next marked work on this shows it."
		if st.Purpose == nextsteps.Retention {
			need, criterion = 0, "Eight in ten marks or more shows it has stayed."
		}
		out = append(out, planItem{ID: st.ID(), Recommendations: []int64{}, Subject: st.Subject, Skill: st.Skill(), Goal: st.Skill(),
			Criterion: criterion, Purpose: cmp.Or(st.Purpose, nextsteps.Support), Source: "maple",
			Resource: map[string]any{"kind": st.Kind, "title": st.Title, "link": st.Link, "available": true}, Steps: json.RawMessage("[]"),
			EffortMinutes: st.Minutes, State: "suggested", Why: st.Why, Teachers: []teacherRef{}, Outcome: st.Outcome, outcomeID: st.OutcomeID,
			need: need})
	}
	return out
}

// Set is study a teacher set for an outcome and that still stands, as the learner's progress names it. It carries no
// words of the teacher's to the learner: their parent and other teachers read it too.
type Set struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	Link     string `json:"link"`
	Teacher  string `json:"teacher"`
	DueOn    string `json:"due_on"`
	Required bool   `json:"required"`
	Minutes  int    `json:"minutes"`
	Kind     string `json:"kind"`
	Why      string `json:"why"`
}

// SetFor is the study that stands for each of a learner's outcomes: the required one where a teacher set several.
// What no longer opens has no link.
func SetFor(ctx context.Context, pool *pgxpool.Pool, learner int64) (map[int64]Set, error) {
	s := &Store{pool: pool}
	rows, err := s.learnerRows(ctx, learner)
	if err != nil {
		return nil, err
	}
	rows = slices.DeleteFunc(rows, func(it planItem) bool { return it.outcomeID == 0 })
	if err := s.place(ctx, learner, rows); err != nil {
		return nil, err
	}
	out := map[int64]Set{}
	for _, it := range rows {
		if was, ok := out[it.outcomeID]; ok && (was.Required || !it.Required) {
			continue
		}
		link, _ := it.Resource["link"].(string)
		title, _ := it.Resource["title"].(string)
		kind, _ := it.Resource["kind"].(string)
		out[it.outcomeID] = Set{ID: it.Recommendations[0], Title: title, Link: link, Teacher: it.Teachers[0].Name, DueOn: it.DueOn,
			Required: it.Required, Minutes: it.EffortMinutes, Kind: kind, Why: fmt.Sprintf("%s %s this.", it.Teachers[0].Name, setVerb(it))}
	}
	return out, nil
}

// Plan is the learner's study plan: one next action, at most two alternatives, the week, and what waits.
func (s *Store) Plan(ctx context.Context, ranker *Ranker, learner int64, suggested []nextsteps.Step) (map[string]any, error) {
	rows, err := s.learnerRows(ctx, learner)
	if err != nil {
		return nil, err
	}
	if err := s.place(ctx, learner, rows); err != nil {
		return nil, err
	}
	unknown, err := s.notAssessed(ctx, learner)
	if err != nil {
		return nil, err
	}
	items := append(merge(rows), suggestions(suggested)...)
	byID := map[string]planItem{}
	for _, it := range items {
		byID[it.ID] = it
	}
	ord, how := ranker.Rank(ctx, candidates(items))
	pick := func(refs []rankedRef) []planItem {
		out := []planItem{}
		for _, r := range refs {
			if it, ok := byID[r.ID]; ok {
				out = append(out, it)
			}
		}
		return out
	}
	first := []rankedRef{}
	if ord.Next != nil {
		first = append(first, *ord.Next)
	}
	now, others := openFirst(pick(first), pick(ord.Alternatives))
	var next any
	if len(now) > 0 {
		next = now[0]
	}
	return map[string]any{
		"next_action": next, "alternatives": others, "week": pick(ord.Week),
		"deferred": pick(ord.Deferred), "conflicts": nonNil(ord.Conflicts), "ranking": how,
		"rule_version": ord.RuleVersion, "weekly_minutes": weeklyMinutes, "not_assessed": unknown,
	}, nil
}
