package promotion

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolacademics"
)

// The steps of a class's review.
const (
	draft    = "draft"
	sent     = "sent"
	agreed   = "agreed"
	returned = "returned"
	approved = "approved"
)

// The decisions people can make beside Maple's own recommendations.
const (
	Remedial       Recommendation = "remedial"
	AcademicReview Recommendation = "academic_review"
)

var decisions = []Recommendation{Promote, Enrichment, Support, Conditional, Remedial, AcademicReview, Insufficient, Repeat}

// agreers check the class teacher's recommendations: the Director of Studies, or the deputy where there is none.
var agreers = []string{"dos", "deputy"}

// ruleMakers set the school's targets.
var ruleMakers = []string{"headteacher", "deputy", "dos"}

// evidenceTail is how long after a year ends work marked late still counts in it, when no next year is set up.
const evidenceTail = 90 * 24 * time.Hour

const maxWords = 1000

type refusal struct {
	status    int
	code, msg string
}

func (e refusal) Error() string { return e.msg }

func invalid(msg string) error { return refusal{http.StatusBadRequest, "invalid", msg} }

var (
	errNotYours   = refusal{http.StatusForbidden, "permission_denied", "Only the class teacher and the school's leaders open a class's promotion review."}
	errNotAgreer  = refusal{http.StatusForbidden, "permission_denied", "The Director of Studies or deputy head agrees to a class's recommendations."}
	errNotLater   = refusal{http.StatusForbidden, "permission_denied", "The head teacher, deputy and Director of Studies set the later checks."}
	errNotRules   = refusal{http.StatusForbidden, "permission_denied", "The head teacher, deputy and Director of Studies set the promotion rules."}
	errNoClass    = refusal{http.StatusNotFound, "not_found", "This school has no such class."}
	errNoYear     = refusal{http.StatusNotFound, "no_year", "The review opens in the year's last term."}
	errNotSent    = refusal{http.StatusConflict, "not_sent", "The class teacher hasn't sent this class's recommendations."}
	errWithOthers = refusal{http.StatusConflict, "already_sent", "These recommendations were already sent. They can change again only if they are sent back."}
	errSame       = refusal{http.StatusConflict, "same_person", "Someone other than whoever sent the recommendations agrees to them."}
	errUndecided  = refusal{http.StatusConflict, "undecided", "Recommend something for every learner first."}
	errListMoved  = refusal{http.StatusConflict, "list_changed", "The class has changed since you opened it. Open it again. Nothing was saved."}
)

// Review is a class at the end of its year: each learner's evidence, what Maple suggests and what people said.
type Review struct {
	Year         string     `json:"year"`
	NextYear     string     `json:"next_year"`
	ClassID      int64      `json:"class_id"`
	Class        string     `json:"class"`
	Level        string     `json:"level"`
	Next         string     `json:"next"`
	Status       string     `json:"status"`
	SentBy       string     `json:"sent_by"`
	SentAt       *time.Time `json:"sent_at"`
	AgreedBy     string     `json:"agreed_by"`
	AgreedAt     *time.Time `json:"agreed_at"`
	ReturnedNote string     `json:"returned_note"`
	CanRecommend bool       `json:"can_recommend"`
	CanAgree     bool       `json:"can_agree"`
	Targets      Targets    `json:"targets"`
	// Marked is how many of the class's compulsory subjects have a mark for every learner.
	Marked   Count     `json:"marked"`
	Learners []Learner `json:"learners"`

	id, yearID, levelID, teacher, sentBy int64
	nextStart                            *time.Time
	policy                               *int64
	from, to                             time.Time
}

// Learner is one learner of the class.
type Learner struct {
	ID          int64          `json:"id"`
	Name        string         `json:"name"`
	Evidence                   // the figures
	Band        string         `json:"band"`
	Below       []SubjectMark  `json:"below"`
	Suggested   Recommendation `json:"suggested"`
	Recommended string         `json:"recommended"`
	Reason      string         `json:"reason"`
	Decided     string         `json:"decided"`
}

// person is who is asking and the positions they hold at the school.
type person struct {
	id    int64
	roles []string
}

func (p person) is(any []string) bool {
	return slices.ContainsFunc(p.roles, func(r string) bool { return slices.Contains(any, r) })
}

func who(ctx context.Context, db dbgen.DBTX, school, user int64) (person, error) {
	p := person{id: user}
	err := db.QueryRow(ctx, `SELECT COALESCE(array_agg(role::text), '{}') FROM institutions_institutionmembership
		WHERE user_id = $1 AND institution_id = $2 AND status = 'active'`, user, school).Scan(&p.roles)
	if err != nil {
		return person{}, fmt.Errorf("the person's position: %w", err)
	}
	return p, nil
}

// open reads the class's review as it stands for p.
func open(ctx context.Context, db dbgen.DBTX, p person, school, class int64) (Review, error) {
	r, err := header(ctx, db, school, class)
	if err != nil {
		return Review{}, err
	}
	leads := p.is(roles.Leaders)
	if !leads && (r.teacher != p.id || !p.is(roles.Teachers)) {
		return Review{}, errNotYours
	}
	editable := r.Status == draft || r.Status == returned
	r.CanRecommend, r.CanAgree = editable, r.Status == sent && p.is(agreers) && r.sentBy != p.id
	if r.Targets, r.policy, _, err = rulesOf(ctx, db, school, r.levelID); err != nil {
		return Review{}, err
	}
	return r, fillLearners(ctx, db, school, &r)
}

// header finds the class and the latest of the school's years whose last term has begun.
func header(ctx context.Context, db dbgen.DBTX, school, class int64) (Review, error) {
	return headerWhen(ctx, db, school, class, "max")
}

// headerWhen takes the latest year whose first ("min") or last ("max") term has begun.
func headerWhen(ctx context.Context, db dbgen.DBTX, school, class int64, begun string) (Review, error) {
	r := Review{ClassID: class, Learners: []Learner{}}
	err := db.QueryRow(ctx, `SELECT c.title, l.id, l.name, c.teacher_id, COALESCE((SELECT x.name FROM curriculum_classlevel x JOIN curriculum_educationlevel xe ON xe.id = x.level_id
		     WHERE xe.track_id = el.track_id AND x.offered AND x.internal_canonical_grade = l.internal_canonical_grade + 1 ORDER BY (x.level_id = l.level_id) DESC, x.id LIMIT 1), '')
		FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = l.level_id
		WHERE c.id = $1 AND c.institution_id = $2 AND c.is_stream`, class, school).Scan(&r.Class, &r.levelID, &r.Level, &r.teacher, &r.Next)
	if errors.Is(err, pgx.ErrNoRows) {
		return r, errNoClass
	}
	if err != nil {
		return r, fmt.Errorf("the class: %w", err)
	}
	err = r.inYear(ctx, db, school, begun)
	if err != nil {
		return r, err
	}
	r.Status = draft
	err = db.QueryRow(ctx, `SELECT r.id, r.status, COALESCE(r.sent_by, 0), COALESCE(s.full_name, ''), r.sent_at, COALESCE(a.full_name, ''), r.agreed_at, r.returned_note
		FROM promotion_reviews r LEFT JOIN accounts_user s ON s.id = r.sent_by LEFT JOIN accounts_user a ON a.id = r.agreed_by
		WHERE r.class_id = $1 AND r.year_id = $2`, class, r.yearID).Scan(&r.id, &r.Status, &r.sentBy, &r.SentBy, &r.SentAt, &r.AgreedBy, &r.AgreedAt, &r.ReturnedNote)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return r, fmt.Errorf("the review: %w", err)
	}
	return r, nil
}

// inYear sets the school's year the review is of, and the one after it.
func (r *Review) inYear(ctx context.Context, db dbgen.DBTX, school int64, begun string) error {
	var end time.Time
	err := db.QueryRow(ctx, `SELECT y.id, y.name, y.start_date, y.end_date, n.start_date, COALESCE(n.name, '') FROM school_academic_years y
		LEFT JOIN LATERAL (SELECT start_date, name FROM school_academic_years WHERE institution_id = y.institution_id AND start_date > y.start_date ORDER BY start_date, id LIMIT 1) n ON true
		WHERE y.institution_id = $1 AND (SELECT `+begun+`(t.start_date) FROM scheduling_academicterm t WHERE t.academic_year_id = y.id) <= $2::date
		ORDER BY y.start_date DESC, y.id DESC LIMIT 1`, school, schoolday.Now()).Scan(&r.yearID, &r.Year, &r.from, &end, &r.nextStart, &r.NextYear)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoYear
	}
	if err != nil {
		return fmt.Errorf("the year: %w", err)
	}
	r.to = end.Add(evidenceTail)
	if r.nextStart != nil {
		r.to = *r.nextStart
	}
	if r.NextYear == "" {
		r.NextYear = YearAfter(r.Year)
	}
	return nil
}

// fillLearners adds the class's learners with the year's evidence, and what was recommended for each.
func fillLearners(ctx context.Context, db dbgen.DBTX, school int64, r *Review) error {
	rows, err := db.Query(ctx, `SELECT u.id, u.full_name, COALESCE(d.recommended, ''), COALESCE(d.reason, ''), COALESCE(d.decided, '')
		FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
		JOIN institutions_institutionmembership m ON m.user_id = u.id AND m.institution_id = $2 AND m.role = 'student' AND m.status = 'active'
		LEFT JOIN promotion_decisions d ON d.review_id = $3 AND d.learner_id = u.id
		WHERE e.enrolled_class_id = $1 AND (e.status = 'active' OR d.learner_id IS NOT NULL) AND e.enrolled_at < $4
		ORDER BY u.full_name, u.id`, r.ClassID, school, r.id, r.to)
	if err != nil {
		return fmt.Errorf("the class's learners: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Learner, error) {
		var l Learner
		return l, row.Scan(&l.ID, &l.Name, &l.Recommended, &l.Reason, &l.Decided)
	})
	if err != nil {
		return fmt.Errorf("the class's learners: %w", err)
	}
	compulsory, err := compulsoryOf(ctx, db, school, *r)
	if err != nil {
		return err
	}
	scope := Scope{School: school, Year: r.yearID, From: r.from, To: r.to, Compulsory: compulsory}
	for _, l := range all {
		scope.Learners = append(scope.Learners, l.ID)
	}
	evidence, err := Read(ctx, db, scope)
	if err != nil {
		return err
	}
	r.Marked = Count{Met: len(compulsory), Of: len(compulsory)}
	missing := map[int64]bool{}
	for _, l := range all {
		e := evidence[l.ID]
		for _, s := range e.Compulsory {
			if s.Mark == nil {
				missing[s.SubjectID] = true
			}
		}
		l.Evidence, l.Band, l.Below, l.Suggested = e, Band(e.Average), r.Targets.Below(e), r.Targets.Recommend(e)
		r.Learners = append(r.Learners, l)
	}
	r.Marked.Met -= len(missing)
	return nil
}

// compulsoryOf are the subjects the school chose for the level, else those every learner of the class takes.
func compulsoryOf(ctx context.Context, db dbgen.DBTX, school int64, r Review) ([]int64, error) {
	if r.policy != nil {
		var chosen []int64
		if err := db.QueryRow(ctx, `SELECT subject_ids FROM promotion_policies WHERE id = $1`, *r.policy).Scan(&chosen); err != nil {
			return nil, fmt.Errorf("the school's compulsory subjects: %w", err)
		}
		if chosen != nil {
			return chosen, nil
		}
	}
	taught, err := schoolacademics.SubjectClasses(ctx, db, school)
	if err != nil {
		return nil, err
	}
	out := []int64{}
	for _, c := range taught {
		if c.Core && c.StreamID != nil && *c.StreamID == r.ClassID && !slices.Contains(out, c.SubjectID) {
			out = append(out, c.SubjectID)
		}
	}
	return out, nil
}

// rulesOf are the targets for a class level: the school's latest, else Maple's.
func rulesOf(ctx context.Context, db dbgen.DBTX, school, level int64) (Targets, *int64, int, error) {
	t, id, version := Starting, int64(0), 0
	err := db.QueryRow(ctx, `SELECT id, version, average, outcomes, compulsory, projects, assessments FROM promotion_policies
		WHERE school_id = $1 AND class_level_id = $2 ORDER BY version DESC LIMIT 1`, school, level).
		Scan(&id, &version, &t.Average, &t.Outcomes, &t.Compulsory, &t.Projects, &t.Assessments)
	if errors.Is(err, pgx.ErrNoRows) {
		return Starting, nil, 0, nil
	}
	if err != nil {
		return Targets{}, nil, 0, fmt.Errorf("the school's targets: %w", err)
	}
	return t, &id, version, nil
}

type recommendationIn struct {
	LearnerID int64          `json:"learner_id"`
	Recommend Recommendation `json:"recommend"`
	Reason    string         `json:"reason"`
}

// hold makes the class's review if there is none and keeps it to this request until it ends.
func hold(ctx context.Context, tx pgx.Tx, school int64, r Review) (int64, error) {
	if _, err := tx.Exec(ctx, `INSERT INTO promotion_reviews (school_id, class_id, year_id) VALUES ($1, $2, $3) ON CONFLICT (class_id, year_id) DO NOTHING`, school, r.ClassID, r.yearID); err != nil {
		return 0, fmt.Errorf("start the review: %w", err)
	}
	var id int64
	if err := tx.QueryRow(ctx, `SELECT id FROM promotion_reviews WHERE class_id = $1 AND year_id = $2 FOR UPDATE`, r.ClassID, r.yearID).Scan(&id); err != nil {
		return 0, fmt.Errorf("hold the review: %w", err)
	}
	return id, nil
}

// held opens the review once nobody else can change it.
func held(ctx context.Context, tx pgx.Tx, p person, school, class int64) (Review, error) {
	r, err := open(ctx, tx, p, school, class)
	if err != nil {
		return Review{}, err
	}
	if _, err := hold(ctx, tx, school, r); err != nil {
		return Review{}, err
	}
	return open(ctx, tx, p, school, class)
}

// recommendFor keeps what the class teacher recommends, with the evidence as it stands, all of it or none.
func recommendFor(ctx context.Context, tx pgx.Tx, p person, school, class int64, in []recommendationIn) error {
	r, err := held(ctx, tx, p, school, class)
	if err != nil {
		return err
	}
	if !r.CanRecommend {
		return errWithOthers
	}
	for _, x := range in {
		at := slices.IndexFunc(r.Learners, func(l Learner) bool { return l.ID == x.LearnerID })
		if at < 0 {
			return errListMoved
		}
		l, why := r.Learners[at], strings.TrimSpace(x.Reason)
		switch {
		case !slices.Contains(decisions, x.Recommend):
			return invalid("Choose one of the recommendations for " + l.Name + ".")
		case len([]rune(why)) > maxWords:
			return invalid("Keep the reason under 1,000 characters.")
		case x.Recommend != l.Suggested && why == "":
			return invalid("Say why you recommend something else for " + l.Name + ".")
		}
		evidence, err := json.Marshal(l.Evidence)
		if err != nil {
			return fmt.Errorf("the evidence: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO promotion_decisions (review_id, learner_id, policy_id, suggested, evidence, recommended, reason) VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (review_id, learner_id) DO UPDATE SET policy_id = EXCLUDED.policy_id, suggested = EXCLUDED.suggested, evidence = EXCLUDED.evidence,
				recommended = EXCLUDED.recommended, reason = EXCLUDED.reason, updated_at = now()`, r.id, l.ID, r.policy, l.Suggested, string(evidence), x.Recommend, why); err != nil {
			return fmt.Errorf("keep the recommendation: %w", err)
		}
		if l.Recommended == string(x.Recommend) && l.Reason == why {
			continue
		}
		if err := record(ctx, tx, event{review: r.id, learner: l.ID, actor: p.id, step: "recommended", before: l.Recommended, after: string(x.Recommend), note: why}); err != nil {
			return err
		}
	}
	return nil
}

// take moves the review on a step: the class teacher sends it, and the Director of Studies agrees or sends it back.
func take(ctx context.Context, tx pgx.Tx, p person, school, class int64, what, note string) error {
	r, err := held(ctx, tx, p, school, class)
	if err != nil {
		return err
	}
	note = strings.TrimSpace(note)
	to, set := "", ""
	switch what {
	case "send":
		if !r.CanRecommend {
			return errWithOthers
		}
		if len(r.Learners) == 0 || slices.ContainsFunc(r.Learners, func(l Learner) bool { return l.Recommended == "" }) {
			return errUndecided
		}
		to, set = sent, "sent_by = $3, sent_at = now(), returned_note = '', agreed_by = NULL, agreed_at = NULL"
	case "agree", "return":
		switch {
		case !p.is(agreers):
			return errNotAgreer
		case r.Status != sent:
			return errNotSent
		case what == "return" && (note == "" || len([]rune(note)) > maxWords):
			return invalid("Say what the class teacher should look at again, in under 1,000 characters.")
		case what == "return":
			to, set = returned, "returned_by = $3, returned_at = now(), returned_note = $4"
		case r.sentBy == p.id:
			return errSame
		default:
			to, set = agreed, "agreed_by = $3, agreed_at = now()"
		}
	default:
		return invalid("The step is send, agree or return.")
	}
	args := []any{r.id, to, p.id}
	if what == "return" {
		args = append(args, note)
	}
	if _, err := tx.Exec(ctx, `UPDATE promotion_reviews SET status = $2, `+set+` WHERE id = $1`, args...); err != nil {
		return fmt.Errorf("take the step: %w", err)
	}
	if err := record(ctx, tx, event{review: r.id, actor: p.id, step: to, before: r.Status, after: to, note: note}); err != nil {
		return err
	}
	return tellNext(ctx, tx, r, school, to, note, p.id)
}

type event struct {
	review, learner, actor    int64
	step, before, after, note string
}

func record(ctx context.Context, tx pgx.Tx, e event) error {
	if _, err := tx.Exec(ctx, `INSERT INTO promotion_events (review_id, learner_id, actor_id, step, before, after, note) VALUES ($1, NULLIF($2, 0), $3, $4, $5, $6, $7)`,
		e.review, e.learner, e.actor, e.step, e.before, e.after, e.note); err != nil {
		return fmt.Errorf("keep the step: %w", err)
	}
	return nil
}

// YearAfter names the year after one the school hasn't set up yet: 2027 after 2026.
func YearAfter(name string) string {
	if n, err := strconv.Atoi(name); err == nil {
		return strconv.Itoa(n + 1)
	}
	return "the next year"
}
