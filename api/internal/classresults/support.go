package classresults

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

// Where support stands, and where one learner does in it. Finishing the study closes nothing: the marked work after it
// does (studyrecs' cycle), so a learner who has finished waits for a check.
const (
	stageInProgress = "in_progress"
	stageWaiting    = "waiting"
	stageNeedsYou   = "needs_you"
	stageImproved   = "improved"
	stageKept       = "kept"
	// stageFinished is a learner's alone: they did the study and nothing since is marked.
	stageFinished = "finished"
)

// Why a learner needs the teacher.
const (
	reasonTalk    = "talk"    // two rounds in a row didn't reach it
	reasonMissed  = "missed"  // the check didn't show it
	reasonSlipped = "slipped" // shown, and later not
	reasonBlocked = "blocked" // they can't do the study
)

// familyHelped is a parent's word that they helped at home.
const familyHelped = "helped"

// SupportLearner is how one learner stands in a line of support.
type SupportLearner struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Stage  string `json:"stage"`
	Reason string `json:"reason"`
	// Before and Level are what their marked work said before the study and at the check, empty where nothing did.
	Before string `json:"before"`
	Level  string `json:"level"`
	// NextOn is the day they are asked to show it again, or empty.
	NextOn string `json:"next_on"`
	// Family is what a parent has said: that they have seen it, or helped with it. Empty where none has.
	Family string `json:"family"`
}

// SupportStudy is one thing set.
type SupportStudy struct {
	ID    int64  `json:"id"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
}

// Support is what a teacher set at one time for the same learners on the same thing, however many things to study.
type Support struct {
	Key       string           `json:"key"`
	Subject   string           `json:"subject"`
	Topic     string           `json:"topic"`
	TopicID   *int64           `json:"topic_id"`
	Outcome   string           `json:"outcome"`
	OutcomeID *int64           `json:"outcome_id"`
	Purpose   string           `json:"purpose"`
	Class     string           `json:"class"`
	Squad     string           `json:"squad"`
	SetOn     string           `json:"set_on"`
	DueOn     string           `json:"due_on"`
	ReviewOn  string           `json:"review_on"`
	Stage     string           `json:"stage"`
	Finished  int              `json:"finished"`
	Checked   int              `json:"checked"`
	Improved  int              `json:"improved"`
	Kept      int              `json:"kept"`
	NextOn    string           `json:"next_on"`
	Studies   []SupportStudy   `json:"studies"`
	Learners  []SupportLearner `json:"learners"`
}

// SupportList is GET pathSupport.
type SupportList struct {
	Support []Support `json:"support"`
}

// studied is one thing set for one learner, and what the marked work since says.
type studied struct {
	state, before, result, level string
	slipped, talk                bool
	by                           int64 // the evidence of the marked work that checked it, 0 before any
}

func (s studied) checked() bool { return s.state == "reassessed" || s.state == "retained" }

func (s studied) stage() (stage, reason string) {
	switch {
	case s.slipped:
		return stageNeedsYou, reasonSlipped
	case s.talk:
		return stageNeedsYou, reasonTalk
	case s.state == "retained", s.checked() && s.before == levelShown && s.level == levelShown:
		return stageKept, ""
	case s.checked() && (s.level == levelShown || s.result == "improved"):
		return stageImproved, ""
	case s.checked():
		return stageNeedsYou, reasonMissed
	case s.state == "blocked":
		return stageNeedsYou, reasonBlocked
	case s.state == "attempted", s.state == "awaiting_marking":
		return stageFinished, ""
	}
	return stageInProgress, ""
}

func closed(stage string) bool { return stage == stageImproved || stage == stageKept }

// stageOf is what the teacher is waiting for, by the day it is. The days are empty where none was set.
func stageOf(people []SupportLearner, due, review, today string) string {
	n := map[string]int{}
	for _, p := range people {
		n[p.Stage]++
	}
	done := n[stageImproved] + n[stageKept]
	switch {
	case n[stageNeedsYou] > 0:
		return stageNeedsYou
	case done == 0 && n[stageInProgress] > 0 && (due == "" || today <= due):
		return stageInProgress
	case done == 0, done < len(people) && today <= review:
		return stageWaiting
	case n[stageKept] == done:
		return stageKept
	}
	return stageImproved
}

// order is how soon a stage wants the teacher, the soonest first.
var order = map[string]int{stageNeedsYou: 0, stageWaiting: 1, stageInProgress: 2, stageFinished: 3, stageImproved: 4, stageKept: 5}

func (h *Handler) support(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	teacher, _, chosen, ok := h.scope(w, r)
	if !ok {
		return
	}
	terms, err := h.terms(ctx, chosen)
	if err != nil {
		failed(w, err)
		return
	}
	during, ok := termOf(w, r, terms)
	if !ok {
		return
	}
	out, err := h.supports(ctx, scopeOf{teacher: teacher, classes: chosen}, during, schoolday.Now().Format(time.DateOnly))
	if err != nil {
		failed(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, SupportList{Support: out})
}

// supports is what the teacher set for learners of the classes, on the classes' own subjects, what needs them first.
func (h *Handler) supports(ctx context.Context, in scopeOf, during *Term, today string) ([]Support, error) {
	var starts, ends *string
	if during != nil {
		starts, ends = &during.Starts, &during.Ends
	}
	rows, err := h.pool.Query(ctx, `
		WITH l AS MATERIALIZED (
		    SELECT DISTINCT e.student_id AS learner, lower(s.name) AS subject, c.institution_id AS school
		    FROM classes_class c JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id JOIN curriculum_subject s ON s.id = o.subject_id
		    JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active' WHERE c.id = ANY($1)
		)
		SELECT r.id, r.subject, COALESCE(t.name, r.skill), t.id, COALESCE(o.description, ''), o.id, r.purpose, COALESCE(c.title, ''), COALESCE(q.name, ''),
		       to_char(r.created_at AT TIME ZONE 'Africa/Kampala', 'YYYY-MM-DD'), COALESCE(to_char(r.due_on, 'YYYY-MM-DD'), ''), COALESCE(to_char(r.review_on, 'YYYY-MM-DD'), ''),
		       r.resource_kind, r.resource_title, u.id, u.full_name, rr.state, rr.before_level, rr.result, COALESCE(k.level, ''), rr.slipped, rr.conference, COALESCE(rr.result_id, 0),
		       COALESCE(to_char(rr.next_check_on, 'YYYY-MM-DD'), ''),
		       COALESCE((SELECT CASE bool_or(a.action = 'tried') WHEN true THEN 'helped' WHEN false THEN 'seen' END FROM study_support_actions a
		                 WHERE a.recommendation_id = r.id AND a.learner_id = rr.learner_id AND a.action IN ('seen', 'tried')), '')
		FROM study_recommendations r
		JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id AND rr.state <> 'removed'
		JOIN accounts_user u ON u.id = rr.learner_id AND u.is_active
		LEFT JOIN curriculum_topiccompetency o ON o.id = r.competency_id LEFT JOIN curriculum_topic t ON t.id = o.topic_id
		LEFT JOIN classes_class c ON c.id = r.class_id LEFT JOIN study_squads q ON q.id = r.squad_id
		LEFT JOIN competency_evidence k ON k.id = rr.result_id
		WHERE r.author_id = $2 AND r.status = 'active'
		  AND EXISTS (SELECT 1 FROM l WHERE l.learner = u.id AND l.subject = lower(r.subject) AND (r.school_id IS NULL OR r.school_id = l.school))
		  AND ($3::date IS NULL OR (r.created_at AT TIME ZONE 'Africa/Kampala')::date BETWEEN $3::date AND $4::date)
		ORDER BY r.id, u.full_name, u.id`, in.classes, in.teacher, starts, ends)
	if err != nil {
		return nil, fmt.Errorf("the classes' support: %w", err)
	}
	all := gathered{}
	var line Support
	var study SupportStudy
	var who SupportLearner
	var s studied
	if _, err := pgx.ForEachRow(rows, []any{&study.ID, &line.Subject, &line.Topic, &line.TopicID, &line.Outcome, &line.OutcomeID, &line.Purpose, &line.Class, &line.Squad,
		&line.SetOn, &line.DueOn, &line.ReviewOn, &study.Kind, &study.Title, &who.ID, &who.Name, &s.state, &s.before, &s.result, &s.level, &s.slipped, &s.talk, &s.by, &who.NextOn, &who.Family}, func() error {
		all.add(line, study, who, s)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("the classes' support: %w", err)
	}
	return all.settled(today), nil
}

// gathered is the lines of support, in the order they were set, and the marked work that checked each learner in each.
type gathered struct {
	lines []*Support
	by    []map[int64]int64
}

// lineFor is where a study set for a learner belongs: the line that already has the study, else the one set together with
// it. What was set after marked work had checked the rest of a line is another round, and so another line, or the new
// study would stand under the result of the old. -1 when it starts one.
func (g *gathered) lineFor(line Support, study SupportStudy, learner int64, s studied) int {
	if i := slices.IndexFunc(g.lines, func(l *Support) bool {
		return slices.ContainsFunc(l.Studies, func(x SupportStudy) bool { return x.ID == study.ID })
	}); i >= 0 {
		return i
	}
	for i, l := range g.lines {
		by, met := g.by[i][learner]
		if together(*l, line) && (!met || by == s.by) {
			return i
		}
	}
	return -1
}

// together is whether two things were set at one time on the same thing, for one group of learners.
func together(a, b Support) bool {
	same := func(x, y *int64) bool { return (x == nil) == (y == nil) && (x == nil || *x == *y) }
	return same(a.OutcomeID, b.OutcomeID) && a.Topic == b.Topic && a.Subject == b.Subject && a.Purpose == b.Purpose && a.Class == b.Class && a.Squad == b.Squad &&
		a.SetOn == b.SetOn && a.DueOn == b.DueOn && a.ReviewOn == b.ReviewOn
}

func (g *gathered) add(line Support, study SupportStudy, who SupportLearner, s studied) {
	i := g.lineFor(line, study, who.ID, s)
	if i < 0 {
		line.Key, line.Studies, line.Learners = fmt.Sprintf("support-%d", study.ID), []SupportStudy{}, []SupportLearner{}
		g.lines, g.by, i = append(g.lines, &line), append(g.by, map[int64]int64{}), len(g.lines)
	}
	l := g.lines[i]
	g.by[i][who.ID] = s.by
	if !slices.ContainsFunc(l.Studies, func(x SupportStudy) bool { return x.ID == study.ID }) {
		l.Studies = append(l.Studies, study)
	}
	who.Stage, who.Reason = s.stage()
	who.Before, who.Level = s.before, s.level
	at := slices.IndexFunc(l.Learners, func(x SupportLearner) bool { return x.ID == who.ID })
	if at < 0 {
		l.Learners = append(l.Learners, who)
		return
	}
	who.Family = furthest(l.Learners[at].Family, who.Family)
	l.Learners[at].Family = who.Family
	// A learner stands where the thing furthest from done leaves them: they have finished once all of it is.
	if order[who.Stage] < order[l.Learners[at].Stage] {
		l.Learners[at] = who
	}
}

// furthest is the more a parent has said of two things set together.
func furthest(a, b string) string {
	if a == familyHelped || b == "" {
		return a
	}
	return b
}

func (g *gathered) settled(today string) []Support {
	out := make([]Support, 0, len(g.lines))
	for _, l := range g.lines {
		for _, p := range l.Learners {
			if p.Stage != stageInProgress && p.Reason != reasonBlocked {
				l.Finished++
			}
			if closed(p.Stage) || (p.Stage == stageNeedsYou && p.Reason != reasonBlocked) {
				l.Checked++
			}
			switch p.Stage {
			case stageImproved:
				l.Improved++
			case stageKept:
				l.Kept++
			}
			if p.NextOn != "" && (l.NextOn == "" || p.NextOn < l.NextOn) {
				l.NextOn = p.NextOn
			}
		}
		l.Stage = stageOf(l.Learners, l.DueOn, l.ReviewOn, today)
		slices.SortStableFunc(l.Learners, func(a, b SupportLearner) int { return cmp.Compare(order[a.Stage], order[b.Stage]) })
		out = append(out, *l)
	}
	slices.Reverse(out) // the newest first within a stage
	slices.SortStableFunc(out, func(a, b Support) int { return cmp.Compare(order[a.Stage], order[b.Stage]) })
	return out
}
