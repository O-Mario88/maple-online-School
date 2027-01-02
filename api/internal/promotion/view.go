package promotion

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/nextsteps"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
)

const (
	ownPath      = "/api/v1/learner/promotion/"
	familyPath   = "/api/v1/learners/{id}/promotion/"
	requestsPath = "/api/v1/schools/{school}/promotion/review-requests/"

	noteReview = "promotion_review"
	noteStep   = "promotion_step"
	// reviewDays is how long after a decision a parent can ask the school to look at it again.
	reviewDays = 14
	// maxSteps is how much study is listed at once, so a learner behind in much isn't handed everything.
	maxSteps = 5
)

var (
	errNotLearner  = refusal{http.StatusNotFound, "not_found", "That learner isn't one of yours."}
	errNoClassYet  = refusal{http.StatusNotFound, "no_class", "There is no class to read promotion for yet."}
	errNothing     = refusal{http.StatusConflict, "nothing_decided", "The school hasn't decided yet, so there is nothing to review."}
	errAsked       = refusal{http.StatusConflict, "already_asked", "You have already asked. The school's answer will show here."}
	errTooLate     = refusal{http.StatusConflict, "too_late", "The time to ask for a review has passed. Message the school instead."}
	errNotReviewer = refusal{http.StatusForbidden, "permission_denied", "The head teacher or deputy answers requests for a review."}
	errAnswered    = refusal{http.StatusConflict, "answered", "This request was already answered."}
)

// Standing is a learner's readiness for the next class as they and their family read it: released marks only, and the
// school's decision once it is approved. What staff are still discussing is never in it.
type Standing struct {
	// Kind is school, or independent for a learner with no school, whom Maple moves itself.
	Kind     string  `json:"kind"`
	Level    string  `json:"level"`
	Next     string  `json:"next"`
	Targets  Targets `json:"targets"`
	Evidence         // the figures
	// Standing is on_course, with_support, below or not_enough.
	Standing    string       `json:"standing"`
	Work        []Work       `json:"work"`
	Decision    *Decision    `json:"decision"`
	Progression *Progression `json:"progression"`

	// left says the learner is in the next class already, and the figures are those of the one they left.
	left bool
}

// Work is one thing to study next, in the areas that lift the average most.
type Work struct {
	ID      string `json:"id"`
	Subject string `json:"subject"`
	// SubjectID matches the work to its compulsory subject's mark.
	SubjectID int64  `json:"subject_id"`
	Skill     string `json:"skill"`
	// OutcomeID is the learning outcome it is for, 0 where only the topic is known. Ref is what a teacher could set,
	// empty for a topic to revisit, and Set says a teacher already did.
	OutcomeID int64  `json:"outcome_id"`
	Ref       string `json:"ref"`
	Set       bool   `json:"set"`
	Topic     string `json:"topic"`
	Title     string `json:"title"`
	Why       string `json:"why"`
	Kind      string `json:"kind"`
	Link      string `json:"link"`
	Minutes   int    `json:"minutes"`
}

// Decision is what the school decided.
type Decision struct {
	Decided   string     `json:"decided"`
	DecidedAt time.Time  `json:"decided_at"`
	Year      string     `json:"year"`
	From      string     `json:"from"`
	Class     string     `json:"class"`
	StartsOn  *string    `json:"starts_on"`
	Reason    string     `json:"reason"`
	Condition string     `json:"condition"`
	DueOn     *string    `json:"due_on"`
	AskUntil  string     `json:"ask_until"`
	CanAsk    bool       `json:"can_ask"`
	Request   *RequestOf `json:"request"`

	review, school, yearID, classID int64
}

// RequestOf is a parent's request that the school look again, with its answer once there is one.
type RequestOf struct {
	ID         int64      `json:"id"`
	Reason     string     `json:"reason"`
	AskedAt    time.Time  `json:"asked_at"`
	Answer     string     `json:"answer"`
	AnsweredAt *time.Time `json:"answered_at"`
}

// Progression is an independent learner's last finished year.
type Progression struct {
	Year  int    `json:"year"`
	From  string `json:"from"`
	To    string `json:"to"`
	Moved bool   `json:"moved"`
	// MetAll is whether every target was met, not only those it takes to move up. Current is whether the year is the
	// latest one begun, so it is still what the learner should read first.
	MetAll   bool     `json:"met_all"`
	Current  bool     `json:"current"`
	Average  *float64 `json:"average"`
	Outcomes Count    `json:"outcomes"`
}

// standing reads the learner's own, or their family's, view.
func standing(ctx context.Context, pool *pgxpool.Pool, learner int64) (Standing, error) {
	d, err := decisionOf(ctx, pool, learner)
	if err != nil {
		return Standing{}, err
	}
	var school, class int64
	err = pool.QueryRow(ctx, `SELECT c.institution_id, c.id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.is_stream ORDER BY e.enrolled_at DESC, c.id DESC LIMIT 1`, learner).Scan(&school, &class)
	if errors.Is(err, pgx.ErrNoRows) {
		return independentStanding(ctx, pool, learner)
	}
	if err != nil {
		return Standing{}, fmt.Errorf("the learner's class: %w", err)
	}
	return schoolStanding(ctx, pool, school, class, learner, d)
}

func schoolStanding(ctx context.Context, pool *pgxpool.Pool, school, class, learner int64, d *Decision) (Standing, error) {
	r, err := thisYear(ctx, pool, school, class)
	if err != nil {
		return Standing{}, err
	}
	left := false
	if d != nil && d.school == school && d.yearID == r.yearID && d.classID != class {
		// Already moved up, before the new year began: the figures are still those of the class it was decided in.
		if r, err = thisYear(ctx, pool, school, d.classID); err != nil {
			return Standing{}, err
		}
		left = true
	}
	if d != nil && (d.school != school || d.yearID != r.yearID && !d.CanAsk && (d.Request == nil || d.Request.AnsweredAt != nil)) {
		d = nil // an earlier year's, with nothing still open on it
	}
	out := Standing{Kind: "school", Level: r.Level, Next: r.Next, Work: []Work{}, left: left}
	if out.Targets, r.policy, _, err = rulesOf(ctx, pool, school, r.levelID); err != nil {
		return Standing{}, err
	}
	compulsory, err := compulsoryOf(ctx, pool, school, r)
	if err != nil {
		return Standing{}, err
	}
	evidence, err := Read(ctx, pool, Scope{School: school, Year: r.yearID, From: r.from, To: r.to, Learners: []int64{learner}, Compulsory: compulsory, Released: true})
	if err != nil {
		return Standing{}, err
	}
	out.Evidence = evidence[learner]
	out.Standing = stands(out.Targets, out.Evidence)
	out.Decision = d
	return out, nil
}

// thisYear is the class with the school year a learner is in now: unlike the staff's review, a learner sees where they
// stand from the year's first day.
func thisYear(ctx context.Context, db dbgen.DBTX, school, class int64) (Review, error) {
	return headerWhen(ctx, db, school, class, "min")
}

func independentStanding(ctx context.Context, pool *pgxpool.Pool, learner int64) (Standing, error) {
	out := Standing{Kind: "independent", Targets: Starting, Work: []Work{}}
	var level int64
	var year int
	var starts time.Time
	today := schoolday.Now()
	err := pool.QueryRow(ctx, `SELECT cl.id, cl.name, COALESCE((SELECT n.name FROM curriculum_classlevel n WHERE n.level_id = cl.level_id AND n.offered AND n.internal_canonical_grade = cl.internal_canonical_grade + 1 LIMIT 1), ''), y.year, y.starts
		FROM account_setups s JOIN curriculum_classlevel cl ON cl.id = s.class_level_id JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN LATERAL (SELECT t.year, min(t.starts_on) AS starts FROM curriculum_terms t WHERE t.track_id = el.track_id AND (t.level_id IS NULL OR t.level_id = el.id)
		      GROUP BY t.year HAVING min(t.starts_on) <= $2::date ORDER BY t.year DESC LIMIT 1) y ON true
		WHERE s.account_id = $1`, learner, today).Scan(&level, &out.Level, &out.Next, &year, &starts)
	if errors.Is(err, pgx.ErrNoRows) {
		return Standing{}, errNoClassYet
	}
	if err != nil {
		return Standing{}, fmt.Errorf("the learner's class: %w", err)
	}
	if out.Evidence, err = independentEvidence(ctx, pool, learner, level, year, starts, today.Format(time.DateOnly)); err != nil {
		return Standing{}, err
	}
	out.Standing = stands(out.Targets, out.Evidence)
	var p Progression
	var suggested Recommendation
	var kept []byte
	err = pool.QueryRow(ctx, `SELECT p.year, f.name, COALESCE(t.name, ''), p.moved_at IS NOT NULL, p.suggested, p.evidence FROM independent_progressions p
		JOIN curriculum_classlevel f ON f.id = p.from_level_id LEFT JOIN curriculum_classlevel t ON t.id = p.to_level_id
		WHERE p.learner_id = $1 ORDER BY p.year DESC, p.id DESC LIMIT 1`, learner).Scan(&p.Year, &p.From, &p.To, &p.Moved, &suggested, &kept)
	switch {
	case err == nil:
		var e Evidence
		if err := json.Unmarshal(kept, &e); err != nil {
			return Standing{}, fmt.Errorf("the year they finished: %w", err)
		}
		p.Average, p.Outcomes, p.Current = e.Average, e.Outcomes, p.Year == year
		p.MetAll = suggested == Promote || suggested == Enrichment
		out.Progression = &p
	case !errors.Is(err, pgx.ErrNoRows):
		return Standing{}, fmt.Errorf("the year they finished: %w", err)
	}
	return out, nil
}

func stands(t Targets, e Evidence) string {
	switch t.Recommend(e) {
	case Promote, Enrichment:
		return "on_course"
	case Support, Conditional:
		return "with_support"
	case Repeat:
		return "below"
	}
	return "not_enough"
}

// decisionOf is the school's latest approved decision about the learner.
func decisionOf(ctx context.Context, db dbgen.DBTX, learner int64) (*Decision, error) {
	var d Decision
	err := db.QueryRow(ctx, `SELECT r.id, r.school_id, r.year_id, r.class_id, (SELECT to_char(min(n.start_date), 'YYYY-MM-DD') FROM school_academic_years n WHERE n.institution_id = r.school_id AND n.start_date > y.start_date), d.decided, ev.at, y.name, l.name, COALESCE(tc.title, c.title), d.reason, d.condition, to_char(d.due_on, 'YYYY-MM-DD')
		FROM promotion_decisions d JOIN promotion_reviews r ON r.id = d.review_id JOIN school_academic_years y ON y.id = r.year_id
		JOIN classes_class c ON c.id = r.class_id JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN LATERAL (SELECT max(e.at) AS at FROM promotion_events e WHERE e.review_id = r.id AND e.learner_id = d.learner_id AND e.step = 'decided') ev ON true
		LEFT JOIN learner_year_moves m ON m.school_id = r.school_id AND m.year_id = r.year_id AND m.learner_id = d.learner_id
		LEFT JOIN classes_class tc ON tc.id = m.to_class_id
		WHERE d.learner_id = $1 AND d.decided IS NOT NULL AND ev.at IS NOT NULL ORDER BY ev.at DESC LIMIT 1`, learner).
		Scan(&d.review, &d.school, &d.yearID, &d.classID, &d.StartsOn, &d.Decided, &d.DecidedAt, &d.Year, &d.From, &d.Class, &d.Reason, &d.Condition, &d.DueOn)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the school's decision: %w", err)
	}
	until := d.DecidedAt.In(schoolday.Zone).AddDate(0, 0, reviewDays)
	d.AskUntil = until.Format(time.DateOnly)
	var q RequestOf
	err = db.QueryRow(ctx, `SELECT id, reason, asked_at, answer, answered_at FROM promotion_appeals WHERE review_id = $1 AND learner_id = $2 ORDER BY id DESC LIMIT 1`, d.review, learner).
		Scan(&q.ID, &q.Reason, &q.AskedAt, &q.Answer, &q.AnsweredAt)
	switch {
	case err == nil:
		d.Request = &q
	case !errors.Is(err, pgx.ErrNoRows):
		return nil, fmt.Errorf("the request for a review: %w", err)
	}
	d.CanAsk = d.Request == nil && schoolday.Now().Format(time.DateOnly) <= d.AskUntil
	return &d, nil
}

// study is what the learner should do next, the weakest subject's first.
func study(steps []nextsteps.Step, e Evidence) []Work {
	mark := map[int64]float64{}
	for _, s := range e.Compulsory {
		if s.Mark != nil {
			mark[s.SubjectID] = *s.Mark
		}
	}
	const unmarked = 101
	at := func(s nextsteps.Step) float64 {
		if m, ok := mark[s.SubjectID]; ok {
			return m
		}
		return unmarked
	}
	ordered := slices.Clone(steps)
	slices.SortStableFunc(ordered, func(a, b nextsteps.Step) int {
		switch {
		case at(a) < at(b):
			return -1
		case at(a) > at(b):
			return 1
		}
		return 0
	})
	out := []Work{}
	for _, s := range ordered[:min(len(ordered), maxSteps)] {
		out = append(out, Work{ID: s.ID(), SubjectID: s.SubjectID, Skill: s.Skill(), OutcomeID: s.OutcomeID, Ref: s.Ref, Set: s.Set, Subject: s.Subject, Topic: s.Topic, Title: s.Title, Why: s.Why, Kind: s.Kind, Link: s.Link, Minutes: s.Minutes})
	}
	return out
}

// WithNextSteps reads what a learner should study from the one list their plan and Skill Tree show, and where to start in
// a subject that holds their average down.
func (h *Handler) WithNextSteps(read nextsteps.Lifter) *Handler {
	h.steps = read
	return h
}

func (h *Handler) work(ctx context.Context, v learnerview.View, e Evidence, t Targets, lastClass bool) ([]Work, error) {
	if h.steps == nil {
		return []Work{}, nil
	}
	low := []int64{}
	for _, s := range e.Compulsory {
		if s.Mark != nil && shown(*s.Mark) < t.Average {
			low = append(low, s.SubjectID)
		}
	}
	steps, err := h.steps(ctx, v, nextsteps.Ask{Low: low, LastClass: lastClass})
	if err != nil {
		return nil, fmt.Errorf("what to study: %w", err)
	}
	return h.markSet(ctx, v.Learner.ID, study(steps, e))
}

// markSet says which of the work a teacher already set the learner, by what it opens: the shared list knows only what
// was set for an outcome, and a subject's practice may be for none.
func (h *Handler) markSet(ctx context.Context, learner int64, work []Work) ([]Work, error) {
	rows, err := h.pool.Query(ctx, `SELECT DISTINCT r.resource_ref FROM study_recommendations r JOIN study_recommendation_recipients rr ON rr.recommendation_id = r.id
		WHERE rr.learner_id = $1 AND r.status = 'active' AND r.resource_ref <> '' AND rr.state <> 'removed'`, learner)
	if err != nil {
		return nil, fmt.Errorf("the study set: %w", err)
	}
	refs, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("the study set: %w", err)
	}
	out := slices.Clone(work)
	for i := range out {
		out[i].Set = out[i].Set || slices.Contains(refs, out[i].Ref)
	}
	return out, nil
}

func (h *Handler) own(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != "student" {
		fail(w, r, errNotLearner)
		return
	}
	h.stand(w, r, learnerview.View{Learner: user})
}

func (h *Handler) family(w http.ResponseWriter, r *http.Request) {
	if v, ok := h.parents(w, r); ok {
		h.stand(w, r, v)
	}
}

// parents is the learner in the path when the person is their approved parent or guardian; else it writes the answer.
func (h *Handler) parents(w http.ResponseWriter, r *http.Request) (learnerview.View, bool) {
	if role := identity.UserFrom(r.Context()).Role; role != "parent" && role != "guardian" {
		fail(w, r, errNotLearner)
		return learnerview.View{}, false
	}
	return learnerview.FromRequest(w, r, h.pool)
}

func (h *Handler) stand(w http.ResponseWriter, r *http.Request, v learnerview.View) {
	out, err := standing(r.Context(), h.pool, v.Learner.ID)
	if err == nil {
		out.Work, err = h.work(r.Context(), v, out.Evidence, out.Targets, out.left)
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// studyOf is what one learner of a class under review should study.
func (h *Handler) studyOf(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.person(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	review, err := open(r.Context(), h.pool, p, school, pathID(r, "class"))
	if err != nil {
		fail(w, r, err)
		return
	}
	at := slices.IndexFunc(review.Learners, func(l Learner) bool { return l.ID == pathID(r, "learner") })
	if at < 0 {
		fail(w, r, errNotLearner)
		return
	}
	l := review.Learners[at]
	goes, _ := Recommendation(l.Decided).Goes()
	steps, err := h.work(r.Context(), learnerview.View{Learner: identity.User{ID: l.ID, FullName: l.Name, Role: "student"}}, l.Evidence, review.Targets, goes == Up)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"steps": steps})
}

// ask is a parent asking the school to look at its decision again.
func (h *Handler) ask(w http.ResponseWriter, r *http.Request) {
	v, ok := h.parents(w, r)
	if !ok {
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("Say what the school should look at again."))
		return
	}
	why, parent := strings.TrimSpace(in.Reason), identity.UserFrom(r.Context()).ID
	if why == "" || len([]rune(why)) > maxWords {
		fail(w, r, invalid("Say what the school should look at again, in under 1,000 characters."))
		return
	}
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		d, err := decisionOf(r.Context(), tx, v.Learner.ID)
		switch {
		case err != nil:
			return err
		case d == nil:
			return errNothing
		case d.Request != nil:
			return errAsked
		case !d.CanAsk:
			return errTooLate
		}
		tag, err := tx.Exec(r.Context(), `INSERT INTO promotion_appeals (review_id, learner_id, asked_by, reason) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, d.review, v.Learner.ID, parent, why)
		if err != nil {
			return fmt.Errorf("keep the request: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return errAsked
		}
		if err := record(r.Context(), tx, event{review: d.review, learner: v.Learner.ID, actor: parent, step: "review_asked", before: d.Decided, after: d.Decided, note: why}); err != nil {
			return err
		}
		return tellStaff(r.Context(), tx, d.school, approvers, nil, inbox.Note{Kind: noteReview, Link: parentsPage, Title: "A parent asks for a review",
			Body: "The family of " + v.Learner.FullName + " asks the school to look at its class decision again."})
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]bool{"asked": true})
}

// Request is a request as the school reads it.
type Request struct {
	RequestOf
	Learner string `json:"learner"`
	Class   string `json:"class"`
	Decided string `json:"decided"`
	AskedBy string `json:"asked_by"`
}

func (h *Handler) reviewer(r *http.Request) (person, int64, error) {
	p, school, err := h.person(r)
	if err == nil && !p.is(approvers) {
		err = errNotReviewer
	}
	return p, school, err
}

func (h *Handler) requests(w http.ResponseWriter, r *http.Request) {
	_, school, err := h.reviewer(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	rows, err := h.pool.Query(r.Context(), `SELECT a.id, a.reason, a.asked_at, a.answer, a.answered_at, u.full_name, c.title, COALESCE(d.decided, ''), COALESCE(b.full_name, '')
		FROM promotion_appeals a JOIN promotion_reviews r ON r.id = a.review_id JOIN promotion_decisions d ON d.review_id = a.review_id AND d.learner_id = a.learner_id
		JOIN classes_class c ON c.id = r.class_id JOIN accounts_user u ON u.id = a.learner_id LEFT JOIN accounts_user b ON b.id = a.asked_by
		WHERE r.school_id = $1 ORDER BY (a.answered_at IS NULL) DESC, a.asked_at DESC LIMIT 200`, school)
	if err != nil {
		fail(w, r, fmt.Errorf("the requests: %w", err))
		return
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Request, error) {
		var q Request
		return q, row.Scan(&q.ID, &q.Reason, &q.AskedAt, &q.Answer, &q.AnsweredAt, &q.Learner, &q.Class, &q.Decided, &q.AskedBy)
	})
	if err != nil {
		fail(w, r, fmt.Errorf("the requests: %w", err))
		return
	}
	if out == nil {
		out = []Request{}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"requests": out})
}

func (h *Handler) answerRequest(w http.ResponseWriter, r *http.Request) {
	p, school, err := h.reviewer(r)
	if err != nil {
		fail(w, r, err)
		return
	}
	var in struct {
		Answer string `json:"answer"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("Write the school's answer."))
		return
	}
	in.Answer = strings.TrimSpace(in.Answer)
	if in.Answer == "" || len([]rune(in.Answer)) > maxWords {
		fail(w, r, invalid("Write the school's answer, in under 1,000 characters."))
		return
	}
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var review, learner, parent int64
		var name string
		var answered bool
		err := tx.QueryRow(r.Context(), `SELECT a.review_id, a.learner_id, COALESCE(a.asked_by, 0), u.full_name, a.answered_at IS NOT NULL FROM promotion_appeals a
			JOIN promotion_reviews r ON r.id = a.review_id JOIN accounts_user u ON u.id = a.learner_id WHERE a.id = $1 AND r.school_id = $2 FOR UPDATE OF a`, pathID(r, "request"), school).
			Scan(&review, &learner, &parent, &name, &answered)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			return refusal{http.StatusNotFound, "not_found", "There is no such request."}
		case err != nil:
			return fmt.Errorf("the request: %w", err)
		case answered:
			return errAnswered
		}
		if _, err := tx.Exec(r.Context(), `UPDATE promotion_appeals SET answer = $2, answered_by = $3, answered_at = now() WHERE id = $1`, pathID(r, "request"), in.Answer, p.id); err != nil {
			return fmt.Errorf("keep the answer: %w", err)
		}
		if err := record(r.Context(), tx, event{review: review, learner: learner, actor: p.id, step: "review_answered", note: in.Answer}); err != nil || parent == 0 {
			return err
		}
		return inbox.Notify(r.Context(), dbgen.New(tx), parent, inbox.Note{Kind: noteReview, Link: childLink(learner), Title: "The school answered about " + name + "'s class", Body: in.Answer})
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]bool{"answered": true})
}
