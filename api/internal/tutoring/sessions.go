package tutoring

// Tutoring sessions a teacher creates, the way they schedule a live class (Edwin, 18 Dec 2026): a 1:1 or a small
// group at a time they choose, with a price and seats. The learners the teacher adds are invited and pay to confirm
// their place (POST bookings/{id}/pay/); while the session is open, learners register for the seats left from the
// teacher's page (times.go offers it there).

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
)

const (
	teacherRole       = "teacher"
	maxSessionTitle   = 160
	maxSessionSeats   = 30
	minSessionMinutes = 15
	maxSessionMinutes = 120
	maxLearnersList   = 300
)

var (
	errNotYourLearner = errors.New("not one of the teacher's learners")
	errClash          = errors.New("the time clashes")
)

// invalidSession says what is wrong with a session's details.
type invalidSession struct{ Detail string }

func (e invalidSession) Error() string { return e.Detail }

// SessionInput is a session the teacher creates.
type SessionInput struct {
	Title      string    `json:"title"`
	Mode       string    `json:"mode"`
	StartsAt   time.Time `json:"starts_at"`
	Minutes    int       `json:"minutes"`
	Seats      int       `json:"seats"`
	PriceMinor int64     `json:"price_minor"`
	Open       bool      `json:"open"`
	Learners   []int64   `json:"learners"`
}

// SessionLearner is a learner in a session, and where their place stands.
type SessionLearner struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
}

// Session is a tutoring session the teacher created.
type Session struct {
	ID         int64            `json:"id"`
	Title      string           `json:"title"`
	Mode       string           `json:"mode"`
	StartsAt   time.Time        `json:"starts_at"`
	Minutes    int              `json:"minutes"`
	Seats      int              `json:"seats"`
	SeatsLeft  int              `json:"seats_left"`
	PriceMinor int64            `json:"price_minor"`
	Currency   string           `json:"currency"`
	Open       bool             `json:"open"`
	Learners   []SessionLearner `json:"learners"`
}

// Learner is one of the teacher's learners, to add to a session; Detail is the class they are in with the
// teacher, or "Tutoring", to tell learners with the same name apart.
type Learner struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Detail string `json:"detail"`
}

// taughtSQL is the teacher's ($1) learners: in the classes they teach, or tutored by them.
const taughtSQL = `SELECT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
	WHERE c.teacher_id = $1 AND e.status = 'active'
	UNION SELECT b.learner_id FROM tutor_bookings b WHERE b.tutor_id = $1 AND b.status <> 'cancelled'`

// MyLearners is the teacher's learners, by name.
func (s *PostgresStore) MyLearners(ctx context.Context, teacher int64) ([]Learner, error) {
	rows, err := s.pool.Query(ctx, `SELECT u.id, u.full_name, COALESCE((SELECT c.title FROM classes_classenrollment e
			JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.student_id = u.id AND c.teacher_id = $1 AND e.status = 'active' ORDER BY c.title LIMIT 1), 'Tutoring')
		FROM accounts_user u WHERE u.is_active AND u.role = 'student'
		AND u.id IN (`+taughtSQL+`) ORDER BY u.full_name, u.id LIMIT $2`, teacher, maxLearnersList)
	if err != nil {
		return nil, fmt.Errorf("teacher %d learners: %w", teacher, err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Learner, error) {
		var l Learner
		return l, r.Scan(&l.ID, &l.Name, &l.Detail)
	})
}

// clean checks a session's details and returns them tidied; the error says what to fix.
func (in SessionInput) clean(now time.Time) (SessionInput, error) {
	out := in
	out.Title = strings.TrimSpace(in.Title)
	switch {
	case out.Title == "" || len(out.Title) > maxSessionTitle:
		return out, invalidSession{"Enter a title up to 160 characters."}
	case out.Mode != modeOne && out.Mode != modeGroup:
		return out, invalidSession{"Choose a 1:1 or a group session."}
	case !out.StartsAt.After(now):
		return out, invalidSession{"Choose a time that hasn't passed."}
	case out.Minutes < minSessionMinutes || out.Minutes > maxSessionMinutes:
		return out, invalidSession{"A session lasts 15 to 120 minutes."}
	case out.PriceMinor <= 0:
		return out, invalidSession{"Set the session's price."}
	}
	if out.Mode == modeOne {
		out.Seats = 1
	} else if out.Seats < 2 || out.Seats > maxSessionSeats {
		return out, invalidSession{"A group session has 2 to 30 seats."}
	}
	if len(out.Learners) > out.Seats {
		return out, invalidSession{"You added more learners than the session has seats."}
	}
	return out, nil
}

// clashes is whether the teacher is already busy then: a session, a booked time or something in their calendar.
func clashes(ctx context.Context, q pgx.Tx, tutor int64, from, to time.Time) (bool, error) {
	sc, err := scheduleBetween(ctx, q, tutor, from, to)
	if err != nil {
		return false, err
	}
	if len(sc.held) > 0 {
		return true, nil
	}
	var busy bool
	err = q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM teacher_calendar_events e WHERE e.user_id = $1 AND (
		(NOT e.weekly AND e.starts_at < $3 AND e.starts_at + e.duration_minutes * interval '1 minute' > $2) OR
		(e.weekly AND e.starts_at < $3
		 AND extract(isodow FROM e.starts_at AT TIME ZONE 'Africa/Kampala') = extract(isodow FROM $2::timestamptz AT TIME ZONE 'Africa/Kampala')
		 AND (e.starts_at AT TIME ZONE 'Africa/Kampala')::time < ($3::timestamptz AT TIME ZONE 'Africa/Kampala')::time
		 AND ((e.starts_at + e.duration_minutes * interval '1 minute') AT TIME ZONE 'Africa/Kampala')::time
		     > ($2::timestamptz AT TIME ZONE 'Africa/Kampala')::time)))`, tutor, from, to).Scan(&busy)
	if err != nil {
		return false, fmt.Errorf("teacher %d calendar: %w", tutor, err)
	}
	return busy, nil
}

// CreateSession creates the teacher's session and invites the learners they added; each is told and pays to
// confirm their place.
func (s *PostgresStore) CreateSession(ctx context.Context, teacher int64, in SessionInput) (Session, error) {
	in, err := in.clean(time.Now())
	if err != nil {
		return Session{}, err
	}
	var id int64
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM tutor_profiles WHERE user_id = $1 FOR UPDATE`, teacher); err != nil {
			return fmt.Errorf("lock tutor: %w", err)
		}
		o, err := loadOffer(ctx, tx, teacher)
		if err != nil {
			return err
		}
		end := in.StartsAt.Add(time.Duration(in.Minutes) * time.Minute)
		busy, err := clashes(ctx, tx, teacher, in.StartsAt, end)
		if err != nil {
			return err
		}
		if busy {
			return errClash
		}
		for _, l := range in.Learners {
			var mine bool
			if err := tx.QueryRow(ctx, `SELECT $2::bigint IN (`+taughtSQL+`)`, teacher, l).Scan(&mine); err != nil {
				return fmt.Errorf("learner %d: %w", l, err)
			}
			if !mine {
				return errNotYourLearner
			}
		}
		if err := tx.QueryRow(ctx, `INSERT INTO tutoring_sessions (tutor_id, title, kind, starts_at, minutes, seats, price_minor, currency, open)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, teacher, in.Title, in.Mode, in.StartsAt, in.Minutes, in.Seats,
			in.PriceMinor, o.currency, in.Open).Scan(&id); err != nil {
			return fmt.Errorf("create session: %w", err)
		}
		return s.invite(ctx, tx, teacher, id, o, in)
	})
	if err != nil {
		return Session{}, err
	}
	return s.session(ctx, s.pool, id)
}

// invite adds each learner's place, waiting for their payment, and tells them.
func (s *PostgresStore) invite(ctx context.Context, tx pgx.Tx, teacher, id int64, o offer, in SessionInput) error {
	kind := kindSlot
	if in.Mode == modeGroup {
		kind = kindGroup
	}
	var name string
	if err := tx.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, teacher).Scan(&name); err != nil {
		return fmt.Errorf("teacher %d: %w", teacher, err)
	}
	when := in.StartsAt.In(o.loc).Format("Mon 2 Jan at 3:04 PM")
	q := s.q.WithTx(tx)
	for _, l := range in.Learners {
		var booking int64
		if err := tx.QueryRow(ctx, `INSERT INTO tutor_bookings (learner_id, tutor_id, subject, starts_at, minutes, price_minor, currency,
			status, idempotency_key, kind, session_id) VALUES ($1, $2, $3, $4, $5, $6, $7, 'invited', $8, $9, $10) RETURNING id`,
			l, teacher, in.Title, in.StartsAt, in.Minutes, in.PriceMinor, o.currency, fmt.Sprintf("invite-%d", id), kind, id).Scan(&booking); err != nil {
			return fmt.Errorf("invite learner %d: %w", l, err)
		}
		if err := inbox.Notify(ctx, q, l, inbox.Note{Kind: "tutoring", Title: "Tutoring: " + in.Title,
			Link: fmt.Sprintf("/checkout?booking=%d", booking),
			Body: fmt.Sprintf("%s added you to %s on %s. Pay %s %d to confirm your place.", name, in.Title, when, o.currency, in.PriceMinor)}); err != nil {
			return err
		}
	}
	return nil
}

// session is the session with its learners.
func (s *PostgresStore) session(ctx context.Context, q Querier, id int64) (Session, error) {
	var out Session
	err := q.QueryRow(ctx, `SELECT id, title, kind, starts_at, minutes, seats, price_minor, currency, open FROM tutoring_sessions WHERE id = $1`,
		id).Scan(&out.ID, &out.Title, &out.Mode, &out.StartsAt, &out.Minutes, &out.Seats, &out.PriceMinor, &out.Currency, &out.Open)
	if err != nil {
		return Session{}, fmt.Errorf("session %d: %w", id, err)
	}
	out.Currency = strings.TrimSpace(out.Currency)
	rows, err := q.Query(ctx, `SELECT u.id, u.full_name, b.status FROM tutor_bookings b JOIN accounts_user u ON u.id = b.learner_id
		WHERE b.session_id = $1 AND b.status <> 'cancelled' ORDER BY b.id`, id)
	if err != nil {
		return Session{}, fmt.Errorf("session %d learners: %w", id, err)
	}
	out.Learners, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (SessionLearner, error) {
		var l SessionLearner
		return l, r.Scan(&l.ID, &l.Name, &l.Status)
	})
	if err != nil {
		return Session{}, err
	}
	taken := 0
	for _, l := range out.Learners {
		if l.Status != statusPaymentFailed {
			taken++
		}
	}
	out.SeatsLeft = max(out.Seats-taken, 0)
	return out, nil
}

// teacherOnly answers 403 unless the signed-in user is a teacher.
func teacherOnly(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != teacherRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Tutoring sessions are for teachers.")
		return user, false
	}
	return user, true
}

func (h *Handler) myLearners(w http.ResponseWriter, r *http.Request) {
	user, ok := teacherOnly(w, r)
	if !ok {
		return
	}
	list, err := h.store.MyLearners(r.Context(), user.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func (h *Handler) createSession(w http.ResponseWriter, r *http.Request) {
	user, ok := teacherOnly(w, r)
	if !ok {
		return
	}
	var in SessionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the session's title, kind, time, length, seats and price.")
		return
	}
	out, err := h.store.CreateSession(r.Context(), user.ID, in)
	var bad invalidSession
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.Detail)
	case errors.Is(err, errNotYourLearner):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "You can add only learners you teach or have tutored.")
	case errors.Is(err, errNoTutor):
		httpx.WriteError(w, http.StatusConflict, "no_tutoring", "Set up tutoring on your storefront first: your subject and price.")
	case errors.Is(err, errClash):
		httpx.WriteError(w, http.StatusConflict, "collision", "That time clashes with something in your calendar. Pick a free slot.")
	case err != nil:
		serverError(w, err)
	default:
		httpx.WriteJSON(w, http.StatusCreated, out)
	}
}
