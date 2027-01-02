package studyrecs

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/laterchecks"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A recommendation is closed by marked work, never by finishing the study (audit F-20, R04 and R05). The first fresh
// piece of work on the outcome, handed in after the study was set, says whether it helped. One that reached the outcome
// is shown again, alone, at least a week later before it counts as kept, and then on the learner's later checks. Two
// rounds in a row that did not reach it go back to the teacher.

const (
	demonstrating = "demonstrating"

	stateReassessed = "reassessed"
	stateRetained   = "retained"
	stateRemoved    = "removed"

	becauseCorrected = "mark_corrected"

	// keptAfter is how many days after passing a learner has to show it again before it counts as kept.
	keptAfter = 7
	// failedRounds in a row is when the teacher talks with the learner and changes the plan.
	failedRounds = 2
)

var levelRank = map[string]int{"further_practice": 1, "developing": 2, demonstrating: 3}

// check is a fresh piece of marked work on a recommendation's outcome. alone is whether it is not known to have been
// done with help.
type check struct {
	id    int64
	level string
	on    time.Time
	alone bool
}

// verdict is what the marked work since says of a recommendation; the zero value is that there is none yet.
type verdict struct {
	state, result string
	// resultID is the evidence of the first fresh work, and laterID of the latest that showed it kept or slipped.
	resultID, laterID int64
	// next is the day to show it again, or empty.
	next    string
	slipped bool
}

func compared(before, after string) string {
	switch b, a := levelRank[before], levelRank[after]; {
	case b == 0:
		return "unknown"
	case a > b:
		return "improved"
	case a < b:
		return "declined"
	}
	return "unchanged"
}

// judge reads the checks, oldest first, against the level the learner had when the study was set. later is when they are
// asked to show it again.
func judge(before string, checks []check, later laterchecks.Schedule) verdict {
	if len(checks) == 0 {
		return verdict{}
	}
	first := checks[0]
	v := verdict{state: stateReassessed, result: compared(before, first.level), resultID: first.id}
	if first.level != demonstrating {
		return v
	}
	shown := laterchecks.DayOf(first.on)
	due, more := later.Next(shown, shown)
	for _, c := range checks[1:] {
		switch day := laterchecks.DayOf(c.on); {
		case c.level != demonstrating:
			v.state, v.laterID, v.slipped = stateReassessed, c.id, true
			return v
		case !c.alone || (day < shown+keptAfter && (!more || day < due)):
			// With help, or too soon: it adds nothing.
		default:
			if day >= shown+keptAfter {
				v.state, v.laterID = stateRetained, c.id
			}
			due, more = later.Next(shown, day)
		}
	}
	if more {
		v.next = due.String()
	}
	return v
}

// standing is a recommendation as one learner has it, with the piece of work it answers (none where baseWork is empty)
// and when that was marked.
type standing struct {
	rec, author              int64
	skill, purpose           string
	checkTask, task          string
	state, own, before, told string
	created                  time.Time
	baseWork                 string
	baseAt                   *time.Time
}

// evidence is one piece of the learner's marked work on the outcome, at the level that counts now.
type evidence struct {
	check
	work, task string
	recorded   time.Time
}

// corrected is the level the work the study answers has now, where its mark was put right since. Doing the same work
// again is practice, so it is no correction.
func (s standing) corrected(all []evidence) (string, bool) {
	for _, e := range all {
		if e.work == s.baseWork && s.baseAt != nil && e.recorded.Equal(*s.baseAt) && !e.on.After(*s.baseAt) && e.level != s.before {
			return e.level, true
		}
	}
	return "", false
}

// fresh is the work that can check the study: handed in since it was set, and neither the work it answers nor the study
// itself. Where a check was named, nothing counts before it.
func (s standing) fresh(all []evidence) []check {
	out := []check{}
	for _, e := range all {
		if e.work == s.baseWork || (s.task != "" && e.task == s.task) || !e.on.After(s.created) {
			continue
		}
		if len(out) == 0 && s.checkTask != "" && e.task != s.checkTask {
			continue
		}
		out = append(out, e.check)
	}
	return out
}

// SettleWork works out again every recommendation a piece of marked work bears on. Whoever records or corrects a
// learner's level on an outcome calls it in the same transaction, so a recommendation never disagrees with the marks.
// Calling it again changes nothing. source and id are what the evidence was recorded under.
func SettleWork(ctx context.Context, tx pgx.Tx, source string, id int64) error {
	rows, err := tx.Query(ctx, `SELECT DISTINCT learner_id, competency_id FROM competency_evidence WHERE source_kind = $1 AND source_id = $2
		ORDER BY learner_id, competency_id`, source, id)
	if err != nil {
		return fmt.Errorf("study the work bears on: %w", err)
	}
	pairs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (p [2]int64, err error) { return p, r.Scan(&p[0], &p[1]) })
	if err != nil {
		return fmt.Errorf("study the work bears on: %w", err)
	}
	for _, p := range pairs {
		if err := settle(ctx, tx, p[0], p[1]); err != nil {
			return err
		}
	}
	return nil
}

func settle(ctx context.Context, tx pgx.Tx, learner, outcome int64) error {
	set, err := standings(ctx, tx, learner, outcome)
	if err != nil || len(set) == 0 {
		return err
	}
	all, err := workOn(ctx, tx, learner, outcome)
	if err != nil {
		return err
	}
	later, err := laterchecks.For(ctx, tx, learner)
	if err != nil {
		return err
	}
	for _, s := range set {
		if err := s.write(ctx, tx, learner, all, later); err != nil {
			return err
		}
	}
	return tellOfRounds(ctx, tx, learner, outcome)
}

func standings(ctx context.Context, tx pgx.Tx, learner, outcome int64) ([]standing, error) {
	rows, err := tx.Query(ctx, `
		SELECT r.id, r.author_id, r.skill, r.purpose, r.check_task, r.resource_ref, rr.state, rr.own_state, rr.before_level,
		       rr.told, r.created_at, COALESCE(b.work, ''), b.recorded_at
		FROM study_recommendation_recipients rr
		JOIN study_recommendations r ON r.id = rr.recommendation_id
		LEFT JOIN competency_evidence_work b ON b.id = rr.evidence_id
		WHERE rr.learner_id = $1 AND r.competency_id = $2 AND r.status = 'active' AND r.purpose <> 'diagnostic'
		  AND (rr.state <> 'removed' OR rr.removed_because <> '')
		ORDER BY r.id FOR UPDATE OF rr`, learner, outcome)
	if err != nil {
		return nil, fmt.Errorf("study on the outcome: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (s standing, err error) {
		return s, r.Scan(&s.rec, &s.author, &s.skill, &s.purpose, &s.checkTask, &s.task, &s.state, &s.own, &s.before,
			&s.told, &s.created, &s.baseWork, &s.baseAt)
	})
	if err != nil {
		return nil, fmt.Errorf("study on the outcome: %w", err)
	}
	return out, nil
}

// workOn is the learner's marked work on an outcome that counts now, oldest first. A project's level came from a team's
// work, which shows nothing of one learner on their own.
func workOn(ctx context.Context, tx pgx.Tx, learner, outcome int64) ([]evidence, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, level, worked_at, NOT helped, work, task, recorded_at FROM competency_evidence_work
		WHERE learner_id = $1 AND competency_id = $2 AND superseded_at IS NULL AND source_kind <> 'project'
		ORDER BY worked_at, id`, learner, outcome)
	if err != nil {
		return nil, fmt.Errorf("work on the outcome: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (e evidence, err error) {
		return e, r.Scan(&e.id, &e.level, &e.on, &e.alone, &e.work, &e.task, &e.recorded)
	})
	if err != nil {
		return nil, fmt.Errorf("work on the outcome: %w", err)
	}
	return out, nil
}

// write keeps what the marked work says of one recommendation, and where its learner had got to before that.
func (s standing) write(ctx context.Context, tx pgx.Tx, learner int64, all []evidence, later laterchecks.Schedule) error {
	before, because := s.before, ""
	level, put := s.corrected(all)
	if put {
		before = level
	}
	v := judge(before, s.fresh(all), later)
	if v.state == "" && put && level == demonstrating && s.purpose == "support" {
		// The gap was a mistake in marking, so the learner is no longer asked to close it.
		v.state, because = stateRemoved, becauseCorrected
	}
	own := s.own
	if own == "" {
		own = s.state
	}
	state, kept := own, ""
	if v.state != "" {
		state, kept = v.state, own
	}
	if _, err := tx.Exec(ctx, `
		UPDATE study_recommendation_recipients SET state = $3, own_state = $4, removed_because = $5, result_id = NULLIF($6::bigint, 0),
		    result = $7, later_id = NULLIF($8::bigint, 0), slipped = $9, next_check_on = NULLIF($10::text, '')::date,
		    updated_at = CASE WHEN state = $3 AND result = $7 THEN updated_at ELSE now() END
		WHERE recommendation_id = $1 AND learner_id = $2`,
		s.rec, learner, state, kept, because, v.resultID, v.result, v.laterID, v.slipped, v.next); err != nil {
		return fmt.Errorf("keep what the work shows: %w", err)
	}
	if !v.slipped {
		return nil
	}
	work := ""
	for _, e := range all {
		if e.id == v.laterID {
			work = e.work
		}
	}
	return tellOnce(ctx, tx, notice{rec: s.rec, author: s.author, learner: learner, told: s.told, key: "slipped:" + work,
		title: "Something learned has slipped",
		body:  " reached the outcome in " + quoted(s.skill) + ", but not in their latest marked work. A short revisit may help."})
}

// tellOfRounds asks the teacher to talk with a learner whose last two rounds of study on an outcome did not reach it.
// Two recommendations checked by the same piece of work are one round.
func tellOfRounds(ctx context.Context, tx pgx.Tx, learner, outcome int64) error {
	r, err := roundsFailed(ctx, tx, learner, outcome)
	if err != nil {
		return err
	}
	talk := r.failed >= failedRounds
	if _, err := tx.Exec(ctx, `
		UPDATE study_recommendation_recipients rr SET conference = COALESCE($3 AND rr.result_id = $4, false)
		FROM study_recommendations r
		WHERE r.id = rr.recommendation_id AND rr.learner_id = $1 AND r.competency_id = $2 AND r.status = 'active'
		  AND rr.conference <> COALESCE($3 AND rr.result_id = $4, false)`, learner, outcome, talk, r.latest); err != nil {
		return fmt.Errorf("mark the rounds: %w", err)
	}
	if !talk {
		return nil
	}
	n := notice{learner: learner, key: "conference:" + r.work, title: "Two rounds of study haven't closed this gap yet"}
	var skill string
	err = tx.QueryRow(ctx, `
		SELECT r.id, r.author_id, r.skill, rr.told FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
		WHERE rr.learner_id = $1 AND r.competency_id = $2 AND r.status = 'active' AND rr.result_id = $3 ORDER BY r.id DESC LIMIT 1`,
		learner, outcome, r.latest).Scan(&n.rec, &n.author, &skill, &n.told)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the latest round: %w", err)
	}
	n.body = " has not yet reached the outcome in " + quoted(skill) +
		" after two rounds. Talk it through with them, try a different approach, agree a day to look again, and let their family know how to help."
	return tellOnce(ctx, tx, n)
}

// rounds is how many of a learner's latest rounds on an outcome, in a row, did not reach it, and the latest round's
// evidence and piece of work.
type rounds struct {
	failed int
	latest int64
	work   string
}

func roundsFailed(ctx context.Context, db dbgen.DBTX, learner, outcome int64) (rounds, error) {
	rows, err := db.Query(ctx, `
		SELECT e.id, e.work, e.level = 'demonstrating' FROM competency_evidence_work e
		WHERE e.learner_id = $1 AND e.competency_id = $2
		  AND e.id IN (SELECT rr.result_id FROM study_recommendation_recipients rr JOIN study_recommendations r ON r.id = rr.recommendation_id
		               WHERE rr.learner_id = $1 AND r.competency_id = $2 AND rr.result_id IS NOT NULL)
		ORDER BY e.worked_at DESC, e.id DESC`, learner, outcome)
	if err != nil {
		return rounds{}, fmt.Errorf("rounds: %w", err)
	}
	defer rows.Close()
	var out rounds
	for rows.Next() {
		var id int64
		var work string
		var reached bool
		if err := rows.Scan(&id, &work, &reached); err != nil {
			return rounds{}, fmt.Errorf("round: %w", err)
		}
		if out.latest == 0 {
			out.latest, out.work = id, work
		}
		if reached {
			break
		}
		out.failed++
	}
	return out, rows.Err()
}

// notice is something a recommendation's teacher is told about one learner; body follows the learner's name.
type notice struct {
	rec, author, learner   int64
	told, key, title, body string
}

func quoted(s string) string { return "\u201c" + s + "\u201d" }

// tellOnce tells the teacher unless they were already told the same thing.
func tellOnce(ctx context.Context, tx pgx.Tx, n notice) error {
	if n.told == n.key {
		return nil
	}
	var name string
	if err := tx.QueryRow(ctx, `UPDATE study_recommendation_recipients rr SET told = $3 FROM accounts_user u
		WHERE rr.recommendation_id = $1 AND rr.learner_id = $2 AND u.id = rr.learner_id RETURNING u.full_name`, n.rec, n.learner, n.key).Scan(&name); err != nil {
		return fmt.Errorf("remember what was told: %w", err)
	}
	return inbox.Notify(ctx, dbgen.New(tx), n.author, inbox.Note{Kind: noteKind, Title: n.title, Body: name + n.body, Link: teacherLink})
}

// standings is how each learner a recommendation was set for stands, as its teacher reads it: what it answered, what the
// marked work since shows, and whether it still opens for them.
func (s *Store) standings(ctx context.Context, id int64) ([]map[string]any, error) {
	var r resource
	var purpose string
	if err := s.pool.QueryRow(ctx, `SELECT resource_kind, COALESCE(content_item_id::text, ''), resource_ref, purpose FROM study_recommendations WHERE id = $1`,
		id).Scan(&r.Kind, &r.ContentItem, &r.Ref, &purpose); err != nil {
		return nil, fmt.Errorf("how the learners stand: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT rr.learner_id, u.full_name, rr.state, rr.before_level, COALESCE(b.title, ''), rr.result, COALESCE(c.title, ''),
		       CASE WHEN rr.state = 'retained' THEN COALESCE(l.title, '') ELSE '' END, CASE WHEN rr.slipped THEN COALESCE(l.title, '') ELSE '' END,
		       COALESCE(to_char(rr.next_check_on, 'YYYY-MM-DD'), ''), rr.conference, rr.removed_because
		FROM study_recommendation_recipients rr
		JOIN accounts_user u ON u.id = rr.learner_id
		LEFT JOIN competency_evidence_work b ON b.id = rr.evidence_id
		LEFT JOIN competency_evidence_work c ON c.id = rr.result_id
		LEFT JOIN competency_evidence_work l ON l.id = rr.later_id
		WHERE rr.recommendation_id = $1 ORDER BY u.full_name, u.id`, id)
	if err != nil {
		return nil, fmt.Errorf("how the learners stand: %w", err)
	}
	defer rows.Close()
	out, ids := []map[string]any{}, []int64{}
	for rows.Next() {
		var learner int64
		var name, state, before, answers, result, checked, kept, slipped, next, because string
		var talk bool
		if err := rows.Scan(&learner, &name, &state, &before, &answers, &result, &checked, &kept, &slipped, &next, &talk, &because); err != nil {
			return nil, fmt.Errorf("how a learner stands: %w", err)
		}
		ids = append(ids, learner)
		out = append(out, map[string]any{"learner": learner, "name": name, "state": state, "before": before, "answers": answers, "result": result,
			"checked_by": checked, "kept_by": kept, "slipped_in": slipped, "next_check_on": next, "conference": talk, "removed_because": because})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("how the learners stand: %w", err)
	}
	places := map[int64]opening{}
	if r.checkable() {
		if places, err = opens(ctx, s.pool, r, ids, Input{Purpose: purpose}.above()); err != nil {
			return nil, err
		}
	}
	tries := map[int64]exerciseTries{}
	if r.Kind == kindExercise {
		if tries, err = s.triesOf(ctx, id); err != nil {
			return nil, err
		}
	}
	sittings := map[int64]paperSittings{}
	if r.Kind == kindPaper {
		if sittings, err = s.sittingsOf(ctx, id); err != nil {
			return nil, err
		}
	}
	for i, learner := range ids {
		out[i]["exercise"], out[i]["paper"] = nil, nil
		if r.Kind == kindPaper {
			out[i]["paper"] = sittings[learner]
		}
		if r.Kind == kindExercise {
			out[i]["exercise"] = tries[learner]
		}
		out[i]["opens"] = !r.checkable() || places[learner].link != ""
	}
	return out, nil
}
