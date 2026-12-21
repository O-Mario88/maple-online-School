package tutoring

// The tutoring sessions a learner may enrol in, for their Live Classes page (Edwin, 21 Dec 2026: tutoring is part
// of the live lessons). Teachers schedule and open them (sessions.go); enrolling books a place (times.go).

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// maxOpenSessions is the most sessions offered at once.
const maxOpenSessions = 30

// OpenSession is a session a learner may enrol in. It carries no room: that comes with a paid place.
type OpenSession struct {
	ID         int64     `json:"id"`
	Title      string    `json:"title"`
	Mode       string    `json:"mode"`
	Subject    string    `json:"subject"`
	Tutor      int64     `json:"tutor"`
	TutorName  string    `json:"tutor_name"`
	PhotoURL   *string   `json:"photo_url"`
	StartsAt   time.Time `json:"starts_at"`
	EndsAt     time.Time `json:"ends_at"`
	Minutes    int       `json:"minutes"`
	PriceMinor int64     `json:"price_minor"`
	Currency   string    `json:"currency"`
	SeatsLeft  int       `json:"seats_left"`
	// Recommended is true when the learner's own teacher runs it, or it is in a subject they study.
	Recommended bool `json:"recommended"`
}

// OpenSessions is the sessions the learner may still enrol in: open, with seats left, soon enough to book, and none
// they already have a place in. The recommended ones come first, then the soonest.
func (s *PostgresStore) OpenSessions(ctx context.Context, learner int64, now time.Time) ([]OpenSession, error) {
	rows, err := s.pool.Query(ctx, `
		WITH mine AS (
			SELECT c.teacher_id, lower(sub.name) AS subject,
				CASE WHEN l.name ~ '^P[0-9]' THEN 'primary' WHEN l.name ~ '^S[1-4]$' THEN 'o-level' WHEN l.name ~ '^S[56]$' THEN 'a-level' ELSE '' END AS stage
			FROM classes_classenrollment e
			JOIN classes_class c ON c.id = e.enrolled_class_id
			JOIN curriculum_classlevel l ON l.id = c.class_level_id
			LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
			LEFT JOIN curriculum_subject sub ON sub.id = i.subject_id
			WHERE e.student_id = $1 AND e.status = 'active'
		), offered AS (
			SELECT t.*, p.subject, u.full_name, t.seats - (SELECT count(*) FROM tutor_bookings b
				WHERE b.session_id = t.id AND b.status IN ('invited', 'awaiting_payment', 'requested', 'booked')) AS seats_left
			FROM tutoring_sessions t
			JOIN tutor_profiles p ON p.user_id = t.tutor_id
			JOIN accounts_user u ON u.id = t.tutor_id
			WHERE t.open AND p.available AND u.is_active AND t.starts_at > $2 AND t.starts_at <= $3
			  AND NOT EXISTS (SELECT 1 FROM tutor_bookings b
			                  WHERE b.session_id = t.id AND b.learner_id = $1 AND b.status <> 'cancelled')
		)
		SELECT o.id, o.title, o.kind, o.subject, o.tutor_id, o.full_name, o.starts_at, o.minutes, o.price_minor, o.currency, o.seats_left,
			(EXISTS (SELECT 1 FROM mine WHERE mine.teacher_id = o.tutor_id
				-- A tutor's subject may name its stage ("O-Level Mathematics") or join two ("Biology & Chemistry").
				OR (position(mine.subject IN lower(o.subject)) > 0
				    AND (lower(o.subject) !~ '(primary|o-level|a-level)' OR (mine.stage <> '' AND position(mine.stage IN lower(o.subject)) > 0))))
			 OR EXISTS (SELECT 1 FROM tutor_bookings b WHERE b.learner_id = $1 AND b.tutor_id = o.tutor_id AND b.status IN ('booked', 'done')))
			AS recommended
		FROM offered o WHERE o.seats_left > 0
		ORDER BY recommended DESC, o.starts_at, o.id LIMIT $4`, learner, now, now.AddDate(0, 0, daysAhead), maxOpenSessions)
	if err != nil {
		return nil, fmt.Errorf("sessions open to learner %d: %w", learner, err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (OpenSession, error) {
		var o OpenSession
		if err := r.Scan(&o.ID, &o.Title, &o.Mode, &o.Subject, &o.Tutor, &o.TutorName, &o.StartsAt, &o.Minutes, &o.PriceMinor,
			&o.Currency, &o.SeatsLeft, &o.Recommended); err != nil {
			return o, err
		}
		o.Currency = strings.TrimSpace(o.Currency)
		o.EndsAt = o.StartsAt.Add(time.Duration(o.Minutes) * time.Minute)
		return o, nil
	})
}

func (h *Handler) openSessions(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Enrolling in a tutoring session is for learners.")
		return
	}
	list, err := h.store.OpenSessions(r.Context(), user.ID, time.Now())
	if err != nil {
		serverError(w, err)
		return
	}
	tutors := make([]int64, 0, len(list))
	for _, o := range list {
		tutors = append(tutors, o.Tutor)
	}
	links, err := h.photos.Links(r.Context(), tutors)
	if err != nil {
		serverError(w, err)
		return
	}
	for i := range list {
		if link, ok := links[list[i].Tutor]; ok {
			list[i].PhotoURL = &link
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}
