package schoollearners

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	kindTransfer = "transfer"
	kindLeft     = "left"
	maxReason    = 1000
	maxSchool    = 200
	// farthestYears is how far from today a last day can be, either way.
	farthestYears = 1
)

// kampala is the schools' own clock: a last day is a day there.
var kampala = time.FixedZone("EAT", 3*60*60)

func schoolDay(at time.Time) string { return at.In(kampala).Format(time.DateOnly) }

// Departure is a learner's place ending: moving to another school or leaving school, and the last day. Ended says it
// has; until then the learner is still in their classes.
type Departure struct {
	Kind      string `json:"kind"`
	NewSchool string `json:"new_school"`
	LastDay   string `json:"last_day"`
	Class     string `json:"class"`
	Ended     bool   `json:"ended"`
}

type departureInput struct {
	Kind      string `json:"kind"`
	NewSchool string `json:"new_school"`
	LastDay   string `json:"last_day"`
	Reason    string `json:"reason"`
}

// clean trims what was sent and says what is wrong with it.
func (in departureInput) clean(now time.Time) (departureInput, error) {
	out := departureInput{Kind: in.Kind, NewSchool: strings.TrimSpace(in.NewSchool), LastDay: in.LastDay, Reason: strings.TrimSpace(in.Reason)}
	if out.Kind != kindTransfer && out.Kind != kindLeft {
		return out, invalid("%s", "Say whether the learner is moving to another school or leaving school.")
	}
	if out.Kind == kindLeft {
		out.NewSchool = ""
	}
	if len([]rune(out.NewSchool)) > maxSchool {
		return out, invalid("Keep the new school's name under %d characters.", maxSchool)
	}
	last, err := time.Parse(time.DateOnly, out.LastDay)
	if err != nil {
		return out, invalid("%s", "Choose the last day at the school.")
	}
	if last.Before(now.AddDate(-farthestYears, 0, 0)) || last.After(now.AddDate(farthestYears, 0, 0)) {
		return out, invalid("%s", "Choose a last day within a year of today.")
	}
	if out.Reason == "" {
		return out, invalid("%s", "Say why the learner is leaving. The school keeps the reason.")
	}
	if len([]rune(out.Reason)) > maxReason {
		return out, invalid("Keep the reason under %d characters.", maxReason)
	}
	return out, nil
}

// depart ends a learner's place at the school on their last day: now when that is today or past, else once it is over.
func (h *Handler) depart(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in departureInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		fail(w, r, invalid("%s", "Send where the learner is going, their last day and the reason, as JSON."))
		return
	}
	now := time.Now()
	in, err := in.clean(now)
	if err != nil {
		fail(w, r, err)
		return
	}
	learner, staff := pathID(r, "learner"), identity.UserFrom(r.Context()).ID
	var out Departure
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		out, err = record(r.Context(), tx, school, learner, staff, in, now)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, out)
}

func record(ctx context.Context, tx pgx.Tx, school, learner, staff int64, in departureInput, now time.Time) (Departure, error) {
	status, err := lockPlace(ctx, tx, school, learner)
	if err != nil {
		return Departure{}, err
	}
	if status == statusActive {
		// Someone let back in on another page left once before: that departure is history now.
		if err := settle(ctx, tx, school, learner, &staff); err != nil {
			return Departure{}, err
		}
	}
	var id int64
	out := Departure{Kind: in.Kind, NewSchool: in.NewSchool, LastDay: in.LastDay}
	err = tx.QueryRow(ctx, `INSERT INTO learner_departures (school_id, learner_id, kind, new_school, last_day, reason, class_name, recorded_by)
		SELECT m.institution_id, m.user_id, $3, $4, $5::date, $6, COALESCE(cl.title, ''), $7
		  FROM institutions_institutionmembership m`+theirClass+`
		 WHERE m.institution_id = $1 AND m.user_id = $2 AND m.role = 'student'
		ON CONFLICT (school_id, learner_id) WHERE cancelled_at IS NULL DO NOTHING RETURNING id, class_name`,
		school, learner, in.Kind, in.NewSchool, in.LastDay, in.Reason, staff).Scan(&id, &out.Class)
	if errors.Is(err, pgx.ErrNoRows) {
		return Departure{}, refusal{http.StatusConflict, "already_leaving", "This learner's last day is already recorded."}
	}
	if err != nil {
		return Departure{}, fmt.Errorf("record the departure: %w", err)
	}
	if status != statusActive {
		return Departure{}, errNotHere
	}
	if in.LastDay > schoolDay(now) {
		return out, nil
	}
	out.Ended = true
	return out, end(ctx, tx, id)
}

// lockPlace holds the learner's membership of the school while their place is decided, and says where it stands.
func lockPlace(ctx context.Context, tx pgx.Tx, school, learner int64) (string, error) {
	var status string
	err := tx.QueryRow(ctx, `SELECT status FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND role = 'student' FOR UPDATE`, school, learner).Scan(&status)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotHere
	}
	if err != nil {
		return "", fmt.Errorf("the learner's place: %w", err)
	}
	return status, nil
}

// settle closes a departure that has ended, for a learner who is at the school again.
func settle(ctx context.Context, tx pgx.Tx, school, learner int64, staff *int64) error {
	if _, err := tx.Exec(ctx, `UPDATE learner_departures SET cancelled_at = now(), cancelled_by = $3
		WHERE school_id = $1 AND learner_id = $2 AND ended_at IS NOT NULL AND cancelled_at IS NULL`, school, learner, staff); err != nil {
		return fmt.Errorf("settle the last departure: %w", err)
	}
	return nil
}

// end takes the learner out of the school's classes, squads and registers, and tells them, their parents and their
// teachers. Their marks, report cards and work stay, and stay theirs to open.
func end(ctx context.Context, tx pgx.Tx, departure int64) error {
	var school, learner int64
	var staff *int64
	var name, at string
	if err := tx.QueryRow(ctx, `UPDATE learner_departures d SET ended_at = now()
		FROM accounts_user u, institutions_institution i
		WHERE d.id = $1 AND u.id = d.learner_id AND i.id = d.school_id
		RETURNING d.school_id, d.learner_id, d.recorded_by, u.full_name, i.name`, departure).Scan(&school, &learner, &staff, &name, &at); err != nil {
		return fmt.Errorf("end the place: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT c.teacher_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id = $2 AND c.teacher_id IS NOT NULL ORDER BY 1`, learner, school)
	if err != nil {
		return fmt.Errorf("the learner's teachers: %w", err)
	}
	teachers, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("the learner's teachers: %w", err)
	}
	for _, step := range []struct {
		what, sql string
		args      []any
	}{
		{"end the membership", `UPDATE institutions_institutionmembership SET status = 'suspended'
			WHERE institution_id = $1 AND user_id = $2 AND role = 'student'`, []any{school, learner}},
		{"leave the classes", `UPDATE classes_classenrollment e SET status = 'suspended' FROM classes_class c
			WHERE c.id = e.enrolled_class_id AND c.institution_id = $1 AND e.student_id = $2 AND e.status IN ('active', 'paused')`, []any{school, learner}},
	} {
		if _, err := tx.Exec(ctx, step.sql, step.args...); err != nil {
			return fmt.Errorf("%s: %w", step.what, err)
		}
	}
	if err := leaveGroups(ctx, tx, school, learner, staff, 0, "Left the school"); err != nil {
		return err
	}
	q := dbgen.New(tx)
	if err := inbox.NotifyFamily(ctx, q, learner, inbox.Note{Kind: "school_place_ended", Link: "/",
		Title: name + "'s place at " + at + " has ended",
		Body:  "Their classes and squads there are closed. Marks, report cards and work from the school stay open to you."}); err != nil {
		return err
	}
	for _, teacher := range teachers {
		if err := inbox.Notify(ctx, q, teacher, inbox.Note{Kind: "school_place_ended", Link: "/teach/learners",
			Title: name + " has left " + at,
			Body:  "They are off your class lists and registers. Their marks and work stay in your records."}); err != nil {
			return err
		}
	}
	return nil
}

// leaveGroups takes a learner out of the school's study squads and class spaces, and withdraws their invitations to
// squads: those of one class level's classes, or of every class when level is 0.
func leaveGroups(ctx context.Context, tx pgx.Tx, school, learner int64, staff *int64, level int64, why string) error {
	if _, err := tx.Exec(ctx, `WITH gone AS (
		UPDATE study_squad_members m SET removed_at = now(), removed_by = $3, removed_reason = $5
		  FROM study_squads s JOIN classes_class c ON c.id = s.class_id
		 WHERE s.id = m.squad_id AND c.institution_id = $1 AND m.user_id = $2 AND m.removed_at IS NULL AND $4::bigint IN (0, c.class_level_id) RETURNING m.squad_id)
		INSERT INTO study_squad_events (squad_id, actor_id, kind, learner_id, reason)
		SELECT squad_id, $3, 'member_removed', $2, $5 FROM gone`, school, learner, staff, level, why); err != nil {
		return fmt.Errorf("leave the squads: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_invitations v SET status = 'withdrawn', answered_at = now()
		  FROM study_squads s JOIN classes_class c ON c.id = s.class_id
		 WHERE s.id = v.squad_id AND c.institution_id = $1 AND v.learner_id = $2 AND v.status = 'open' AND $3::bigint IN (0, c.class_level_id)`, school, learner, level); err != nil {
		return fmt.Errorf("withdraw squad invitations: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_join_requests j SET status = 'withdrawn', answered_at = now()
		  FROM study_squads s JOIN classes_class c ON c.id = s.class_id
		 WHERE s.id = j.squad_id AND c.institution_id = $1 AND j.learner_id = $2 AND j.status = 'open' AND $3::bigint IN (0, c.class_level_id)`, school, learner, level); err != nil {
		return fmt.Errorf("withdraw requests to join squads: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM teacher_class_space_members m USING teacher_class_spaces s, classes_class c
		 WHERE s.id = m.space_id AND c.id = s.class_id AND c.institution_id = $1 AND m.student_id = $2 AND $3::bigint IN (0, c.class_level_id)`, school, learner, level); err != nil {
		return fmt.Errorf("leave the class spaces: %w", err)
	}
	return nil
}

// keep drops a departure: one still to come is called off, and a learner who has left is back at the school, in no
// class until the school puts them in one.
func (h *Handler) keep(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	learner, staff := pathID(r, "learner"), identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		return keep(r.Context(), tx, school, learner, staff)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"id": learner})
}

func keep(ctx context.Context, tx pgx.Tx, school, learner, staff int64) error {
	status, err := lockPlace(ctx, tx, school, learner)
	if err != nil {
		return err
	}
	var ended bool
	var name, at string
	err = tx.QueryRow(ctx, `UPDATE learner_departures d SET cancelled_at = now(), cancelled_by = $3
		FROM accounts_user u, institutions_institution i
		WHERE d.school_id = $1 AND d.learner_id = $2 AND d.cancelled_at IS NULL AND u.id = d.learner_id AND i.id = d.school_id
		RETURNING d.ended_at IS NOT NULL, u.full_name, i.name`, school, learner, staff).Scan(&ended, &name, &at)
	if errors.Is(err, pgx.ErrNoRows) {
		return refusal{http.StatusNotFound, "not_found", "No last day is recorded for this learner."}
	}
	if err != nil {
		return fmt.Errorf("drop the departure: %w", err)
	}
	if !ended || status == statusActive {
		return nil
	}
	if _, err := tx.Exec(ctx, `UPDATE institutions_institutionmembership SET status = 'active'
		WHERE institution_id = $1 AND user_id = $2 AND role = 'student'`, school, learner); err != nil {
		return fmt.Errorf("take the learner back: %w", err)
	}
	return inbox.NotifyFamily(ctx, dbgen.New(tx), learner, inbox.Note{Kind: "school_place_back", Link: "/",
		Title: name + " is back at " + at, Body: "The school will put them in a class."})
}

// EndDue ends the places whose last day is over, and answers how many. Each is its own transaction, so one that fails
// waits for the next pass without holding the others back.
func EndDue(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	rows, err := pool.Query(ctx, `SELECT id FROM learner_departures
		WHERE ended_at IS NULL AND cancelled_at IS NULL AND last_day < $1::date ORDER BY last_day, id`, schoolDay(now))
	if err != nil {
		return 0, fmt.Errorf("places to end: %w", err)
	}
	due, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return 0, fmt.Errorf("places to end: %w", err)
	}
	done, failed := 0, []error{}
	for _, id := range due {
		ended := false
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			var still int64
			err := tx.QueryRow(ctx, `SELECT id FROM learner_departures WHERE id = $1 AND ended_at IS NULL AND cancelled_at IS NULL FOR UPDATE SKIP LOCKED`, id).Scan(&still)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			ended = true
			return end(ctx, tx, id)
		})
		if err != nil {
			failed = append(failed, fmt.Errorf("departure %d: %w", id, err))
		} else if ended {
			done++
		}
	}
	return done, errors.Join(failed...)
}

// RunDepartures ends places as their last days pass, until ctx is done.
func RunDepartures(ctx context.Context, pool *pgxpool.Pool, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		if n, err := EndDue(ctx, pool, time.Now()); err != nil && ctx.Err() == nil {
			slog.Error("end learners' places", "err", err)
		} else if n > 0 {
			slog.Info("learners' places ended", "learners", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}
