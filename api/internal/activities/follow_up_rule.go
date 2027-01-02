package activities

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// What should follow an activity once it is marked (Edwin's specification of 24 December 2026, section 6). The
// teacher says so with the activity; once work is assessed they read who meets the rule, why, and how much work each
// learner already has, and confirm. A rule never assigns, and the first mark never changes.

// How learners come to be proposed.
const (
	ReceiversManual      = "manual"      // the teacher picks them
	ReceiversPerformance = "performance" // their marked work on this activity meets a rule
	ReceiversRecommended = "recommended" // all their assessed work on its outcomes says so
)

// What a follow-up is for, beside PurposeTransfer.
const (
	PurposeReassessment = "reassessment"
	PurposeRetention    = "retention"
)

const (
	// Maple speaks of a difficulty as the class's own once this many pieces of work are assessed and at least half
	// share it. Both are Maple's working choices, to tune with teachers.
	classWideMinimum = bands.ClassMinimum
	// A learner's work done alone says something once there are this many first tasks.
	aloneMinimum = 2
	// An outcome assessed at the lowest level in this many pieces of work is a repeated difficulty.
	repeatedMinimum = 2
	maxConfirmed    = 200
)

var (
	followUpPurposes   = []string{PurposeTransfer, PurposeReassessment, PurposeRetention}
	followUpCategories = []string{"remedial", "reinforcement", "corrective", "independent", "transfer", "retention", "enrichment", "collaborative"}
	followUpReceivers  = []string{ReceiversManual, ReceiversPerformance, ReceiversRecommended}
	followUpRules      = []string{"understanding", "strategy", "calculation", "reflection", "part2", "independent", "repeated", "proficient"}
	// stepRules is the rule each step's difficulty meets.
	stepRules = map[string]string{"understand": "understanding", "plan": "strategy", "solve": "calculation", "reflect": "reflection"}
	// ruleActions is what each reason suggests the teacher does.
	ruleActions = map[string]string{
		"below": "Targeted exercise", "understanding": "Comprehension activity", "strategy": "Strategy practice",
		"calculation": "Targeted exercise", "reflection": "Error analysis", "part2": "Changed-condition challenge",
		"independent": "Independent reassessment", "repeated": "Your own intervention", "latest": "Targeted exercise",
		"proficient": "Retention assessment", "retention": "Retention assessment",
	}
)

// FollowUpRule is what the teacher's form says should follow an activity. On is false only in an edit that takes the
// rule away.
type FollowUpRule struct {
	On        bool     `json:"on"`
	TaskID    *int64   `json:"task_id"`
	Purpose   string   `json:"purpose"`
	Category  string   `json:"category"`
	Receivers string   `json:"receivers"`
	Below     *int16   `json:"below"`
	Rules     []string `json:"rules"`
	Retention bool     `json:"retention"`
}

// CandidateReason is why a learner is proposed, and what Maple suggests.
type CandidateReason struct {
	Rule   string `json:"rule"`
	Detail string `json:"detail"`
	Action string `json:"action"`
}

// FollowUpCandidate is a learner whose work on the activity is assessed. Reasons is empty for one no rule proposes.
type FollowUpCandidate struct {
	AttemptID int64  `json:"attempt_id"`
	Learner   int64  `json:"learner"`
	Name      string `json:"name"`
	Photo     string `json:"photo"`
	ClassName string `json:"class_name"`
	Stream    string `json:"stream"`
	Score     *int32 `json:"score"`
	Max       *int32 `json:"max"`
	// Reasons are why the rule proposes them, most telling first.
	Reasons []CandidateReason `json:"reasons"`
	// Scheduled says a follow-up of the rule's purpose already stands for this work.
	Scheduled bool `json:"scheduled"`
	// OpenWork is how many pieces of work the learner still has to do.
	OpenWork int32 `json:"open_work"`
}

// SharedDifficulty is a criterion much of the class was assessed low on: a sign to look at the question, the marking
// guide and the teaching before setting each learner more work.
type SharedDifficulty struct {
	Criterion string `json:"criterion"`
	Learners  int    `json:"learners"`
	Of        int    `json:"of"`
}

// RuleTask is the task a rule proposes.
type RuleTask struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Kind    string `json:"kind"`
	Minutes *int32 `json:"minutes"`
}

// Candidates is who an activity's rule proposes, for the teacher to confirm.
type Candidates struct {
	Rule       *FollowUpRule       `json:"rule"`
	Task       *RuleTask           `json:"task"`
	Assessed   int                 `json:"assessed"`
	ToAssess   int                 `json:"to_assess"`
	Candidates []FollowUpCandidate `json:"candidates"`
	Shared     []SharedDifficulty  `json:"shared"`
}

type markedCriterion struct {
	ID         int64
	Name       string
	Part       string
	SecondPart bool
	Level      string
}

// outcomeRecord is what all a learner's assessed work says of one outcome: the newest level, how many pieces of work
// were at the lowest, and how many first tasks done alone went well.
type outcomeRecord struct {
	Name       string
	Latest     string
	Low        int32
	Won, Alone int32
}

// markedWork is a piece of assessed work as a rule reads it. Score is -1 where it was assessed by level alone.
type markedWork struct {
	Score, Max int32
	Support    string
	Criteria   []markedCriterion
	Outcomes   []outcomeRecord
	DoneWell   bool // a follow-up of it was done well, with no check for retention set yet
}

func reason(rule, detail string, args ...any) CandidateReason {
	return CandidateReason{Rule: rule, Detail: fmt.Sprintf(detail, args...), Action: ruleActions[rule]}
}

// proposed is why a rule proposes a piece of work's learner. It reads only what a teacher assessed and Python's
// counts of it, never time spent, speed or what the learner opened.
func proposed(rule FollowUpRule, w markedWork) []CandidateReason {
	var out []CandidateReason
	switch rule.Receivers {
	case ReceiversPerformance:
		out = performanceReasons(rule, w)
	case ReceiversRecommended:
		out = recordReasons(w)
	default:
		return []CandidateReason{}
	}
	if rule.Retention && w.DoneWell {
		out = append(out, reason("retention", "The follow-up was done well. A short check later shows whether it lasts."))
	}
	return out
}

func performanceReasons(rule FollowUpRule, w markedWork) []CandidateReason {
	out := []CandidateReason{}
	if rule.Below != nil && w.Score >= 0 && w.Max > 0 && w.Score*100 < int32(*rule.Below)*w.Max {
		out = append(out, reason("below", "%d of %d marks, below %d%%", w.Score, w.Max, *rule.Below))
	}
	low := map[string][]string{}
	weak, reached := false, len(w.Criteria) > 0
	for _, c := range w.Criteria {
		reached = reached && c.Level == LevelDemonstrating
		if c.Level != LevelFurtherPractice {
			continue
		}
		weak = true
		if key := criterionRule(c); key != "" {
			low[key] = append(low[key], c.Name)
		}
	}
	for _, key := range followUpRules {
		if !slices.Contains(rule.Rules, key) {
			continue
		}
		switch key {
		case "independent":
			if weak && (w.Support == "independent" || w.Support == "exam") {
				out = append(out, reason(key, "Done without help, with a criterion that needs further practice"))
			}
		case "repeated":
			for _, o := range w.Outcomes {
				if o.Low >= repeatedMinimum {
					out = append(out, repeatedReason(o))
				}
			}
		case "proficient":
			if reached {
				out = append(out, reason(key, "Every criterion demonstrated"))
			}
		default:
			if names := low[key]; len(names) > 0 {
				out = append(out, reason(key, "Needs further practice: %s", strings.Join(names, ", ")))
			}
		}
	}
	return out
}

func criterionRule(c markedCriterion) string {
	if c.SecondPart {
		return "part2"
	}
	return stepRules[c.Part]
}

func repeatedReason(o outcomeRecord) CandidateReason {
	return reason("repeated", "%s: needed further practice in %d pieces of work", o.Name, o.Low)
}

// recordReasons is Maple's own recommendation, from everything assessed on the activity's outcomes.
func recordReasons(w markedWork) []CandidateReason {
	out := []CandidateReason{}
	for _, o := range w.Outcomes {
		switch low := o.Latest == LevelFurtherPractice; {
		case low && o.Low >= repeatedMinimum:
			out = append(out, repeatedReason(o))
		case low:
			out = append(out, reason("latest", "%s: needs further practice in the newest work", o.Name))
		case o.Alone >= aloneMinimum && o.Won*2 < o.Alone:
			out = append(out, reason("independent", "%s: %d of %d first tasks done alone went well", o.Name, o.Won, o.Alone))
		}
	}
	return out
}

// sharedDifficulties are the criteria at least half of the assessed work was low on.
func sharedDifficulties(works []markedWork) []SharedDifficulty {
	out := []SharedDifficulty{}
	if len(works) < classWideMinimum {
		return out
	}
	at := map[int64]int{}
	for _, w := range works {
		for _, c := range w.Criteria {
			i, seen := at[c.ID]
			if !seen {
				i = len(out)
				at[c.ID] = i
				out = append(out, SharedDifficulty{Criterion: c.Name})
			}
			out[i].Of++
			if c.Level == LevelFurtherPractice {
				out[i].Learners++
			}
		}
	}
	return slices.DeleteFunc(out, func(d SharedDifficulty) bool { return d.Of < classWideMinimum || d.Learners*2 < d.Of })
}

// checkFollowUpRule is a rule as it is stored; whole says it must be finished, as a published activity's is.
func checkFollowUpRule(r *FollowUpRule, kind string, followUpOnly, whole bool) (*FollowUpRule, error) {
	if r == nil || !r.On {
		return r, nil
	}
	out := *r
	out.Purpose = cmp.Or(strings.TrimSpace(r.Purpose), PurposeReassessment)
	out.Category = cmp.Or(strings.TrimSpace(r.Category), "independent")
	out.Receivers = cmp.Or(strings.TrimSpace(r.Receivers), ReceiversManual)
	out.Rules = append([]string{}, uniqueStrings(r.Rules)...)
	switch {
	case !slices.Contains(workKinds, kind):
		return nil, bad("Only an Activity of Integration or a practical has a follow-up.")
	case followUpOnly:
		return nil, bad("A follow-up task has no follow-up of its own.")
	case !slices.Contains(followUpPurposes, out.Purpose):
		return nil, bad("Choose what the follow-up is for: independent reassessment, knowledge transfer or a retention check.")
	case !slices.Contains(followUpCategories, out.Category):
		return nil, bad("Choose the follow-up's category.")
	case !slices.Contains(followUpReceivers, out.Receivers):
		return nil, bad("Choose who receives the follow-up.")
	case out.Below != nil && (*out.Below < 1 || *out.Below > 100):
		return nil, bad("Give the mark to score below as a percentage from 1 to 100.")
	case slices.ContainsFunc(out.Rules, func(k string) bool { return !slices.Contains(followUpRules, k) }):
		return nil, bad("Choose the follow-up's rules from the list.")
	case whole && out.TaskID == nil:
		return nil, bad("Choose the follow-up task, or turn the follow-up off.")
	case whole && out.Receivers == ReceiversPerformance && out.Below == nil && len(out.Rules) == 0:
		return nil, bad("Choose at least one rule for who receives the follow-up.")
	}
	return &out, nil
}

// saveFollowUpRule writes a checked rule beside a stored activity, or takes it away.
func saveFollowUpRule(ctx context.Context, q *dbgen.Queries, id int64, r *FollowUpRule, whole bool, by pgtype.Int8) error {
	if !r.On {
		if err := q.RemoveFollowUpRule(ctx, id); err != nil {
			return fmt.Errorf("remove the follow-up rule: %w", err)
		}
		return nil
	}
	if r.TaskID != nil {
		fit, err := q.RuleTaskFits(ctx, dbgen.RuleTaskFitsParams{ActivityID: id, TaskID: *r.TaskID})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("follow-up task fits: %w", err)
		}
		switch {
		case err != nil || !fit.Usable || *r.TaskID == id:
			return bad("Choose one of your follow-up tasks of the same class and subject.")
		case whole && !fit.Published:
			return bad("Publish the follow-up task first.")
		case whole && !fit.SharesOutcome:
			return bad("Choose a follow-up task that assesses an outcome this activity is marked on.")
		}
	}
	if err := q.SaveFollowUpRule(ctx, dbgen.SaveFollowUpRuleParams{ActivityID: id, TaskID: pgInt8(r.TaskID), Purpose: r.Purpose, Category: r.Category,
		Receivers: r.Receivers, Below: pgInt2(r.Below), Rules: r.Rules, Retention: r.Retention, UpdatedBy: by}); err != nil {
		return fmt.Errorf("save the follow-up rule: %w", err)
	}
	return nil
}

// loadFollowUpRule is an activity's rule and the task it proposes; null for none.
func loadFollowUpRule(ctx context.Context, q *dbgen.Queries, id int64) (*FollowUpRule, *RuleTask, error) {
	r, err := q.FollowUpRule(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, nil
	}
	if err != nil {
		return nil, nil, fmt.Errorf("follow-up rule: %w", err)
	}
	rule := &FollowUpRule{On: true, TaskID: int64Ptr(r.TaskID), Purpose: r.Purpose, Category: r.Category, Receivers: r.Receivers,
		Below: int16Ptr(r.Below), Rules: r.Rules, Retention: r.Retention}
	if rule.TaskID == nil {
		return rule, nil, nil
	}
	return rule, &RuleTask{ID: *rule.TaskID, Title: r.TaskTitle, Kind: r.TaskKind, Minutes: int32Ptr(r.TaskMinutes)}, nil
}

// setFollowUpRule changes an activity's rule on its own, which a teacher may do once learners have begun.
func (s *store) setFollowUpRule(ctx context.Context, user identity.User, id int64, in FollowUpRule) (Activity, error) {
	var out Activity
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		cur, err := lockManaged(ctx, q, user, id)
		if err != nil {
			return err
		}
		whole := cur.Status == "published"
		rule, err := checkFollowUpRule(&in, cur.Kind, cur.FollowUpOnly, whole)
		if err != nil {
			return err
		}
		if err := saveFollowUpRule(ctx, q, id, rule, whole, int8Of(user.ID)); err != nil {
			return err
		}
		out, err = loadActivity(ctx, q, id)
		return err
	})
	return out, err
}

// candidates lists the learners whose work on an activity is assessed, those its rule proposes first with why.
func (s *store) candidates(ctx context.Context, user identity.User, id int64, now time.Time) (Candidates, error) {
	queue, err := s.classQueue(ctx, user, id, now)
	if err != nil {
		return Candidates{}, err
	}
	q := dbgen.New(s.pool)
	rule, task, err := loadFollowUpRule(ctx, q, id)
	if err != nil {
		return Candidates{}, err
	}
	out := Candidates{Rule: rule, Task: task, Candidates: []FollowUpCandidate{}, Shared: []SharedDifficulty{}}
	attempts, learners := []int64{}, []int64{}
	for _, r := range queue.Results {
		if r.AttemptID == nil || (r.Status != StandingAssessed && r.Status != StandingFollowUp) {
			if r.Status == StandingAwaiting || r.Status == StandingResubmitted {
				out.ToAssess++
			}
			continue
		}
		out.Candidates = append(out.Candidates, FollowUpCandidate{AttemptID: *r.AttemptID, Learner: r.Learner, Name: r.Name, Photo: r.Photo,
			ClassName: r.ClassName, Stream: r.Stream, Score: r.Score, Max: r.Max, Reasons: []CandidateReason{}})
		attempts, learners = append(attempts, *r.AttemptID), append(learners, r.Learner)
	}
	out.Assessed = len(attempts)
	if out.Assessed == 0 {
		return out, nil
	}
	evidence, err := loadEvidence(ctx, q, id, attempts, learners)
	if err != nil {
		return Candidates{}, err
	}
	purpose := PurposeTransfer
	if rule != nil {
		purpose = rule.Purpose
	}
	works := make([]markedWork, 0, len(out.Candidates))
	for i := range out.Candidates {
		c := &out.Candidates[i]
		w := evidence.work(*c)
		c.OpenWork, c.Scheduled = evidence.open[c.Learner], evidence.standing[c.AttemptID][purpose]
		if rule != nil {
			c.Reasons = proposed(*rule, w)
		}
		works = append(works, w)
	}
	out.Shared = sharedDifficulties(works)
	slices.SortStableFunc(out.Candidates, func(a, b FollowUpCandidate) int {
		return cmp.Or(cmp.Compare(len(b.Reasons), len(a.Reasons)), cmp.Compare(a.Name, b.Name))
	})
	return out, nil
}

// candidateEvidence is what the records hold of an activity's assessed work, by attempt or by learner.
type candidateEvidence struct {
	criteria map[int64][]markedCriterion
	support  map[int64]string
	outcomes map[int64][]outcomeRecord
	standing map[int64]map[string]bool // the purposes a follow-up stands for
	doneWell map[int64]bool
	open     map[int64]int32
}

func (e candidateEvidence) work(c FollowUpCandidate) markedWork {
	w := markedWork{Score: -1, Support: e.support[c.AttemptID], Criteria: e.criteria[c.AttemptID], Outcomes: e.outcomes[c.Learner],
		DoneWell: e.doneWell[c.AttemptID] && !e.standing[c.AttemptID][PurposeRetention]}
	if c.Score != nil && c.Max != nil {
		w.Score, w.Max = *c.Score, *c.Max
	}
	return w
}

func loadEvidence(ctx context.Context, q *dbgen.Queries, id int64, attempts, learners []int64) (candidateEvidence, error) {
	e := candidateEvidence{criteria: map[int64][]markedCriterion{}, support: map[int64]string{}, outcomes: map[int64][]outcomeRecord{},
		standing: map[int64]map[string]bool{}, doneWell: map[int64]bool{}, open: map[int64]int32{}}
	marked, err := q.MarkedCriteria(ctx, attempts)
	if err != nil {
		return e, fmt.Errorf("marked criteria: %w", err)
	}
	for _, m := range marked {
		e.support[m.AttemptID] = m.Support
		e.criteria[m.AttemptID] = append(e.criteria[m.AttemptID], markedCriterion{ID: m.CriterionID, Name: m.Name, Part: m.Part, SecondPart: m.SecondPart, Level: m.Level})
	}
	records, err := q.OutcomeRecords(ctx, dbgen.OutcomeRecordsParams{LearnerIds: learners, ActivityID: id})
	if err != nil {
		return e, fmt.Errorf("outcome records: %w", err)
	}
	for _, r := range records {
		e.outcomes[r.LearnerID] = append(e.outcomes[r.LearnerID], outcomeRecord{Name: r.Description, Latest: r.Latest, Low: r.Low, Won: r.Won, Alone: r.Alone})
	}
	followUps, err := q.SourceFollowUps(ctx, attempts)
	if err != nil {
		return e, fmt.Errorf("standing follow-ups: %w", err)
	}
	for _, f := range followUps {
		if e.standing[f.SourceAttemptID] == nil {
			e.standing[f.SourceAttemptID] = map[string]bool{}
		}
		e.standing[f.SourceAttemptID][f.Purpose] = true
		e.doneWell[f.SourceAttemptID] = e.doneWell[f.SourceAttemptID] || f.DoneWell
	}
	open, err := q.OpenWork(ctx, learners)
	if err != nil {
		return e, fmt.Errorf("open work: %w", err)
	}
	for _, o := range open {
		e.open[o.LearnerID] = o.Pieces
	}
	return e, nil
}

// ConfirmInput is the teacher's confirmation: whose work the follow-up follows, and the task, purpose and window
// where they are not the rule's and Maple's own.
type ConfirmInput struct {
	AttemptIDs []int64 `json:"attempt_ids"`
	FollowUpInput
}

// confirm schedules the follow-up for every learner the teacher confirmed, or for none: the first that cannot take
// it is named with why.
func (s *store) confirm(ctx context.Context, user identity.User, id int64, in ConfirmInput) (Candidates, error) {
	wanted := uniqueIDs(in.AttemptIDs)
	if len(wanted) == 0 || len(wanted) > maxConfirmed {
		return Candidates{}, bad("Choose between 1 and %d learners for the follow-up.", maxConfirmed)
	}
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return Candidates{}, err
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		task := in.FollowUpInput
		rule, _, err := loadFollowUpRule(ctx, q, id)
		if err != nil {
			return err
		}
		if rule != nil {
			task.Purpose = cmp.Or(task.Purpose, rule.Purpose)
			if task.ActivityID == 0 && rule.TaskID != nil {
				task.ActivityID = *rule.TaskID
			}
		}
		for _, attempt := range wanted {
			work, err := staffAttempt(ctx, q, attempt, schools, user.ID)
			if err != nil {
				return err
			}
			src, err := q.FollowUpSource(ctx, attempt)
			if err != nil {
				return fmt.Errorf("follow-up source: %w", err)
			}
			if src.ActivityID != id {
				return errNotFound
			}
			var refused ErrBad
			if _, err := placeFollowUp(ctx, q, user, schools, src, task, followUpMinGap); errors.As(err, &refused) {
				return bad("%s: %s", work.LearnerName, refused.Msg)
			} else if err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Candidates{}, err
	}
	return s.candidates(ctx, user, id, time.Now())
}

func (s *Service) setFollowUpRule(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in FollowUpRule
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the follow-up rule.")
		return
	}
	out, err := s.store.setFollowUpRule(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusOK, out, err)
}

func (s *Service) candidates(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.candidates(r.Context(), identity.UserFrom(r.Context()), id, time.Now())
	write(w, http.StatusOK, out, err)
}

func (s *Service) confirmFollowUps(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in ConfirmInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the learners the follow-up is for.")
		return
	}
	out, err := s.store.confirm(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}
