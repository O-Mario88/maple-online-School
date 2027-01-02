package schoollearners

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/promotion"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	yearMovePath = "/api/v1/schools/{school}/year-move/"

	outUp    = "up"
	outStay  = "stay"
	outLeave = "leave"

	noteYearMove = "school_year_move"
	// maxMoved is how many learners one press moves: a level's, with room to spare.
	maxMoved = 1000
)

// YearMove is the learners a school has still to decide about at the end of its year: the latest one whose terms are
// all closed. Year is "" while there is none.
type YearMove struct {
	YearID   int64       `json:"year_id"`
	Year     string      `json:"year"`
	NextYear string      `json:"next_year"`
	Levels   []MoveLevel `json:"levels"`

	closed time.Time
}

// MoveLevel is a class level's learners. Next is the level after it, "" for the last one the school teaches, whose
// learners leave. Streams are the next level's; none says the school has made no class there yet.
type MoveLevel struct {
	ID       int64         `json:"id"`
	Name     string        `json:"name"`
	Next     string        `json:"next"`
	Streams  []MoveStream  `json:"streams"`
	Learners []MoveLearner `json:"learners"`
	// Reviews are the promotion reviews of the level's classes, which come before the decision.
	Reviews []promotion.ClassReview `json:"reviews"`

	nextID int64
}

// MoveStream is a class a learner can move to.
type MoveStream struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// MoveLearner is a learner of the level, with their average over the year's terms, null when nothing was assessed.
// StreamID is the class they would move to: the one of their own class's name, else the next level's first.
type MoveLearner struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Class    string `json:"class"`
	Average  *int   `json:"average"`
	StreamID *int64 `json:"stream_id"`
	promotion.Said

	from    int64
	average *float64
}

type yearMoveInput struct {
	YearID   int64 `json:"year_id"`
	Learners []struct {
		LearnerID int64 `json:"learner_id"`
		// Decision is one of the promotion decisions, or leave.
		Decision  string `json:"decision"`
		StreamID  int64  `json:"stream_id"`
		Condition string `json:"condition"`
		DueOn     string `json:"due_on"`
	} `json:"learners"`
}

// leader is the school in the path when the person leads it. Moving a year's classes is theirs, not the registrar's.
func (h *Handler) leader(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id := pathID(r, "school")
	var leads bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`,
		id, identity.UserFrom(r.Context()).ID, roles.Leaders).Scan(&leads); err != nil {
		fail(w, r, fmt.Errorf("who leads the school: %w", err))
		return 0, false
	}
	if !leads {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only the school's leaders move its classes up.")
		return 0, false
	}
	return id, true
}

func (h *Handler) yearMove(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leader(w, r)
	if !ok {
		return
	}
	out, err := toMove(r.Context(), h.pool, school)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// moveUp carries out what the school decided for the learners sent, all of them or none.
func (h *Handler) moveUp(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leader(w, r)
	if !ok {
		return
	}
	var in yearMoveInput
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Learners) == 0 || len(in.Learners) > maxMoved {
		fail(w, r, invalid("%s", "Send the year and what happens to each learner, as JSON."))
		return
	}
	staff := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return decide(r.Context(), tx, school, staff, in, time.Now())
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"moved": len(in.Learners)})
}

var errListChanged = refusal{http.StatusConflict, "list_changed", "The list has changed since you opened it. Close the box and open it again. Nobody was moved."}

func decide(ctx context.Context, tx pgx.Tx, school, staff int64, in yearMoveInput, now time.Time) error {
	// One person at a time moves a school's year.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM school_academic_years WHERE id = $1 AND institution_id = $2 FOR UPDATE`, in.YearID, school); err != nil {
		return fmt.Errorf("hold the year: %w", err)
	}
	year, err := toMove(ctx, tx, school)
	if err != nil {
		return err
	}
	if year.YearID == 0 || year.YearID != in.YearID {
		return errListChanged
	}
	seen := map[int64]bool{}
	for _, d := range in.Learners {
		if seen[d.LearnerID] {
			return invalid("%s", "Each learner is decided once.")
		}
		seen[d.LearnerID] = true
		level, learner, ok := year.find(d.LearnerID)
		if !ok {
			return errListChanged
		}
		one := decision{school: school, staff: staff, year: year, level: level, learner: learner, to: d.StreamID, condition: sentence(d.Condition), due: d.DueOn, now: now}
		if err := one.carryOut(ctx, tx, d.Decision); err != nil {
			return err
		}
	}
	return closeReviews(ctx, tx, school, staff, in.YearID)
}

// closeReviews ends the promotion review of every class whose learners are all decided.
func closeReviews(ctx context.Context, tx pgx.Tx, school, staff, year int64) error {
	left, err := toMove(ctx, tx, school)
	if err != nil {
		return err
	}
	open := []int64{}
	for _, l := range left.Levels {
		for _, x := range l.Learners {
			open = append(open, x.from)
		}
	}
	return promotion.Close(ctx, tx, year, staff, open)
}

func (y YearMove) find(learner int64) (MoveLevel, MoveLearner, bool) {
	for _, l := range y.Levels {
		if i := slices.IndexFunc(l.Learners, func(x MoveLearner) bool { return x.ID == learner }); i >= 0 {
			return l, l.Learners[i], true
		}
	}
	return MoveLevel{}, MoveLearner{}, false
}

type decision struct {
	school, staff int64
	year          YearMove
	level         MoveLevel
	learner       MoveLearner
	to            int64
	condition     string
	due           string
	now           time.Time
}

func (d decision) carryOut(ctx context.Context, tx pgx.Tx, what string) error {
	outcome := outLeave
	if what != outLeave {
		goes, ok := promotion.Recommendation(what).Goes()
		if !ok {
			return invalid("Choose what happens to %s.", d.learner.Name)
		}
		if err := promotion.Approve(ctx, tx, promotion.Approval{School: d.school, Year: d.year.YearID, Class: d.learner.from, Learner: d.learner.ID, By: d.staff,
			Decision: promotion.Recommendation(what), Condition: d.condition, DueOn: d.due}); err != nil {
			return err
		}
		if goes == promotion.Waits {
			return d.wait(ctx, tx, promotion.Recommendation(what))
		}
		outcome = string(goes)
	}
	var to *int64
	switch outcome {
	case outUp:
		if !slices.ContainsFunc(d.level.Streams, func(s MoveStream) bool { return s.ID == d.to }) {
			return invalid("Choose the class %s moves to.", d.learner.Name)
		}
		to = &d.to
		if err := d.up(ctx, tx); err != nil {
			return err
		}
	case outStay:
		to = &d.learner.from
		kept := " The marks and report cards of " + d.year.Year + " stay as they are."
		if err := d.tell(ctx, tx,
			promotion.Words{Title: "You stay in " + d.level.Name + " in " + d.year.NextYear, Body: "Your Progress page shows what to work on first." + kept},
			promotion.Words{Title: d.learner.Name + " stays in " + d.level.Name + " in " + d.year.NextYear, Body: "Academics shows why, and what they can work on at home." + kept}); err != nil {
			return err
		}
	default:
		if err := d.leave(ctx, tx); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learner_year_moves (school_id, learner_id, year_id, outcome, from_class_id, to_class_id, average, decided_by, year_closed)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, d.school, d.learner.ID, d.year.YearID, outcome, d.learner.from, to, d.learner.average, d.staff, d.year.closed); err != nil {
		return fmt.Errorf("record the decision: %w", err)
	}
	return nil
}

// sentence ends what somebody typed with a full stop, so that the words after it start a sentence of their own.
func sentence(typed string) string {
	typed = strings.TrimSpace(typed)
	if typed == "" || strings.ContainsAny(typed[len(typed)-1:], ".!?") {
		return typed
	}
	return typed + "."
}

// wait tells the family that the decision is still to come, and what it waits on.
func (d decision) wait(ctx context.Context, tx pgx.Tx, what promotion.Recommendation) error {
	switch what {
	case promotion.Remedial:
		asked := d.condition + " The last day is " + dayMonth(d.due) + "."
		return d.tell(ctx, tx,
			promotion.Words{Title: "You have an assessment to do before " + d.year.NextYear, Body: asked + " Your school decides your class after it."},
			promotion.Words{Title: d.learner.Name + " has an assessment to do before " + d.year.NextYear, Body: asked + " The school decides their class after it."})
	case promotion.AcademicReview:
		return d.tellClass(ctx, tx, "is being reviewed", "The school is looking at the year's work and will tell you what it decides.")
	}
	return d.tellClass(ctx, tx, "is waiting for marks", "Some of "+d.year.Year+"'s marks are missing. A missing mark is not counted as zero.")
}

func dayMonth(iso string) string {
	day, err := time.Parse(time.DateOnly, iso)
	if err != nil {
		return iso
	}
	return day.Format("2 January 2006")
}

// up puts the learner in the new class with the subjects every learner of it takes and those they took before, and
// takes them out of every class, squad and class space of the level they leave, a shared one that belongs to no stream included.
func (d decision) up(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT t.id FROM classes_class t JOIN institutions_institutionsubject o ON o.id = t.institution_subject_id
		WHERE t.stream_id = $3 AND NOT t.is_stream AND o.subject_id IN (
		  SELECT oo.subject_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		    JOIN institutions_institutionsubject oo ON oo.id = c.institution_subject_id
		   WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id = $2)`, d.learner.ID, d.school, d.to)
	if err != nil {
		return fmt.Errorf("the subjects they took: %w", err)
	}
	took, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("the subjects they took: %w", err)
	}
	all, err := Streams(ctx, tx, d.school)
	if err != nil {
		return err
	}
	subjects := []int64{}
	if at := slices.IndexFunc(all, func(s Stream) bool { return s.ID == d.to }); at >= 0 {
		for _, c := range all[at].SubjectClasses {
			if c.Core || slices.Contains(took, c.ID) {
				subjects = append(subjects, c.ID)
			}
		}
	}
	err = Place(ctx, tx, d.school, d.learner.ID, d.to, subjects)
	var no refusal
	if errors.As(err, &no) && no.code == "class_full" {
		name := d.level.Streams[slices.IndexFunc(d.level.Streams, func(s MoveStream) bool { return s.ID == d.to })].Name
		return refusal{no.status, no.code, fmt.Sprintf("%s has no place left for %s. Move %s's own learners up first, or give it more seats. Nobody was moved.", name, d.learner.Name, name)}
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE classes_classenrollment e SET status = 'suspended' FROM classes_class c
		WHERE c.id = e.enrolled_class_id AND c.institution_id = $1 AND c.class_level_id = $3 AND e.student_id = $2 AND e.status IN ('active', 'paused')`,
		d.school, d.learner.ID, d.level.ID); err != nil {
		return fmt.Errorf("leave the old classes: %w", err)
	}
	if err := leaveGroups(ctx, tx, d.school, d.learner.ID, &d.staff, d.level.ID, "Moved to the next class"); err != nil {
		return err
	}
	if _, err := promotion.MoveSetup(ctx, tx, d.learner.ID, d.level.ID, d.level.nextID); err != nil {
		return err
	}
	body := "The marks, report cards and work of " + d.year.Year + " stay with them."
	up := promotion.Words{Title: d.learner.Name + " moves up to " + d.level.Next + " in " + d.year.NextYear, Body: body}
	if d.condition == "" {
		return promotion.TellParents(ctx, tx, d.learner.ID, noteYearMove, up) // placing them told the learner their new class
	}
	asked := d.condition + " The last day is " + dayMonth(d.due) + "."
	up.Body = "On one condition: " + asked + " " + body
	return d.tell(ctx, tx, promotion.Words{Title: "Your place in " + d.level.Next + " has one condition", Body: asked}, up)
}

func (d decision) leave(ctx context.Context, tx pgx.Tx) error {
	var recorded bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM learner_departures WHERE school_id = $1 AND learner_id = $2 AND ended_at IS NULL AND cancelled_at IS NULL)`,
		d.school, d.learner.ID).Scan(&recorded); err != nil {
		return fmt.Errorf("their last day: %w", err)
	}
	if recorded {
		return nil // the last day the school already gave them stands
	}
	_, err := record(ctx, tx, d.school, d.learner.ID, d.staff, departureInput{Kind: kindLeft, LastDay: schoolDay(d.now), Reason: "Left at the end of " + d.year.Year + "."}, d.now)
	return err
}

func (d decision) tell(ctx context.Context, tx pgx.Tx, toLearner, toParents promotion.Words) error {
	return promotion.Tell(ctx, tx, d.learner.ID, noteYearMove, toLearner, toParents)
}

// tellClass says the same of the class they'll be in to the learner and to their parents.
func (d decision) tellClass(ctx context.Context, tx pgx.Tx, what, body string) error {
	title := " class for " + d.year.NextYear + " " + what
	return d.tell(ctx, tx, promotion.Words{Title: "Your" + title, Body: body}, promotion.Words{Title: d.learner.Name + "'s" + title, Body: body})
}

// toMove reads the year that has closed and its learners not yet decided. One who joined their class after it closed
// belongs to the new year.
func toMove(ctx context.Context, db dbgen.DBTX, school int64) (YearMove, error) {
	out := YearMove{Levels: []MoveLevel{}}
	err := db.QueryRow(ctx, `SELECT y.id, y.name, max(t.closed_at), COALESCE((SELECT n.name FROM school_academic_years n
		     WHERE n.institution_id = y.institution_id AND n.start_date > y.start_date ORDER BY n.start_date, n.id LIMIT 1), '')
		FROM school_academic_years y JOIN scheduling_academicterm t ON t.academic_year_id = y.id
		WHERE y.institution_id = $1 GROUP BY y.id HAVING bool_and(t.closed_at IS NOT NULL) ORDER BY y.start_date DESC, y.id DESC LIMIT 1`, school).
		Scan(&out.YearID, &out.Year, &out.closed, &out.NextYear)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("the year that closed: %w", err)
	}
	if out.NextYear == "" {
		out.NextYear = promotion.YearAfter(out.Year)
	}
	if out.Levels, err = moveLevels(ctx, db, school); err != nil {
		return out, err
	}
	if err := moveLearners(ctx, db, school, out.YearID, out.closed, out.Levels); err != nil {
		return out, err
	}
	return out, addReviews(ctx, db, school, out)
}

// addReviews adds how far each class's promotion review has gone, and what was said about each learner.
func addReviews(ctx context.Context, db dbgen.DBTX, school int64, y YearMove) error {
	reviews, err := promotion.Reviews(ctx, db, school, y.YearID)
	if err != nil {
		return err
	}
	said, err := promotion.SaidOf(ctx, db, school, y.YearID)
	if err != nil {
		return err
	}
	for i := range y.Levels {
		for _, r := range reviews {
			if r.LevelID == y.Levels[i].ID {
				y.Levels[i].Reviews = append(y.Levels[i].Reviews, r)
			}
		}
		for j := range y.Levels[i].Learners {
			y.Levels[i].Learners[j].Said = said[y.Levels[i].Learners[j].ID]
		}
	}
	return nil
}

// moveLevels are the levels the school has classes at, each with the one after it in its curriculum. After the last
// class of a stage (S4, P7) that is another stage's, which counts only where the school has a class there.
func moveLevels(ctx context.Context, db dbgen.DBTX, school int64) ([]MoveLevel, error) {
	rows, err := db.Query(ctx, `
		SELECT DISTINCT ON (l.internal_canonical_grade, l.id) l.id, l.name, COALESCE(n.id, 0), COALESCE(n.name, '')
		  FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id JOIN curriculum_educationlevel el ON el.id = l.level_id
		  LEFT JOIN LATERAL (SELECT x.id, x.name FROM curriculum_classlevel x JOIN curriculum_educationlevel xe ON xe.id = x.level_id
		       WHERE xe.track_id = el.track_id AND x.offered AND x.internal_canonical_grade = l.internal_canonical_grade + 1
		         AND (x.level_id = l.level_id OR EXISTS (SELECT 1 FROM classes_class s WHERE s.institution_id = $1 AND s.is_stream AND s.is_published AND s.class_level_id = x.id))
		       LIMIT 1) n ON true
		 WHERE c.institution_id = $1 AND c.is_stream ORDER BY l.internal_canonical_grade, l.id`, school)
	if err != nil {
		return nil, fmt.Errorf("levels: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (MoveLevel, error) {
		l := MoveLevel{Streams: []MoveStream{}, Learners: []MoveLearner{}, Reviews: []promotion.ClassReview{}}
		return l, row.Scan(&l.ID, &l.Name, &l.nextID, &l.Next)
	})
	if err != nil {
		return nil, fmt.Errorf("levels: %w", err)
	}
	all, err := Streams(ctx, db, school)
	if err != nil {
		return nil, err
	}
	for i := range out {
		for _, s := range all {
			if out[i].Next != "" && s.levelID == out[i].nextID {
				out[i].Streams = append(out[i].Streams, MoveStream{ID: s.ID, Name: s.Name})
			}
		}
	}
	return out, nil
}

// moveLearners adds each level's learners. The year's average is the average of their terms', each of which is the
// average of the term's marks, as their report cards give it.
func moveLearners(ctx context.Context, db dbgen.DBTX, school, year int64, closed time.Time, levels []MoveLevel) error {
	rows, err := db.Query(ctx, `
		SELECT DISTINCT ON (u.full_name, e.student_id) c.class_level_id, e.student_id, u.full_name, c.id, c.title,
		       (SELECT avg(term.mark) FROM (SELECT avg(g.total_score) AS mark FROM grading_subjectgrade g JOIN classes_class gc ON gc.id = g.assigned_class_id
		           JOIN scheduling_academicterm t ON t.id = g.term_id
		          WHERE g.student_id = e.student_id AND gc.institution_id = $1 AND t.academic_year_id = $2 AND g.total_score IS NOT NULL GROUP BY g.term_id) term)::float8
		  FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id JOIN accounts_user u ON u.id = e.student_id
		  JOIN institutions_institutionmembership m ON m.user_id = e.student_id AND m.institution_id = c.institution_id AND m.role = 'student' AND m.status = 'active'
		 WHERE c.institution_id = $1 AND c.is_stream AND e.status = 'active' AND e.enrolled_at <= $3
		   AND NOT EXISTS (SELECT 1 FROM learner_year_moves y WHERE y.school_id = $1 AND y.year_id = $2 AND y.learner_id = e.student_id)
		 ORDER BY u.full_name, e.student_id, e.enrolled_at DESC`, school, year, closed)
	if err != nil {
		return fmt.Errorf("the year's learners: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var level int64
		var l MoveLearner
		if err := rows.Scan(&level, &l.ID, &l.Name, &l.from, &l.Class, &l.average); err != nil {
			return fmt.Errorf("a learner of the year: %w", err)
		}
		if l.average != nil {
			whole := int(math.Round(*l.average))
			l.Average = &whole
		}
		i := slices.IndexFunc(levels, func(x MoveLevel) bool { return x.ID == level })
		if i < 0 {
			continue
		}
		l.StreamID = suggested(levels[i], l.Class)
		levels[i].Learners = append(levels[i].Learners, l)
	}
	return rows.Err()
}

// suggested is the class a learner of a stream goes to: S2 East after S1 East where there is one, else the first.
func suggested(level MoveLevel, class string) *int64 {
	if len(level.Streams) == 0 {
		return nil
	}
	want := strings.Replace(class, level.Name, level.Next, 1)
	at := max(slices.IndexFunc(level.Streams, func(s MoveStream) bool { return s.Name == want }), 0)
	return &level.Streams[at].ID
}
