// Package reminders is learners' own "Remind me" for anything on their schedule: a school live class
// they're in, a session of their bootcamp or study squad, an open class or tutoring they booked. A reminder goes out as
// a notification shortly before the start; Run sends due reminders once a minute, each exactly once.
package reminders

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/squadweek"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

const (
	path = "/api/v1/reminders/"
	// A reminder arrives this long before the start.
	lead = 15 * time.Minute
	// Reminders sent in one pass; the rest go on the next.
	batch = 100
	// Where a reminder's notification opens.
	scheduleLink = "/learn/live"
	squadsLink   = "/learn/squads"
)

var itemName = regexp.MustCompile(`^(live|camp|open|tutoring|squad):([0-9]{1,18})$`)

// Reminder is one of the person's reminders.
type Reminder struct {
	Item     string     `json:"item"`
	Title    string     `json:"title"`
	StartsAt time.Time  `json:"starts_at"`
	SendAt   time.Time  `json:"send_at"`
	SentAt   *time.Time `json:"sent_at"`
}

var (
	errBadItem  = errors.New("bad item")
	errNotFound = errors.New("not found")
	errStarted  = errors.New("already started")
)

// Store is what the handler needs from the database.
type Store interface {
	Add(ctx context.Context, user int64, item string, now time.Time) (Reminder, bool, error)
	Remove(ctx context.Context, user int64, item string) error
	Mine(ctx context.Context, user int64, now time.Time) ([]Reminder, error)
}

type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func at(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// subject is what an item is: its title and start, if the person can see it.
func subject(ctx context.Context, q *dbgen.Queries, user int64, item string) (string, time.Time, error) {
	m := itemName.FindStringSubmatch(item)
	if m == nil {
		return "", time.Time{}, errBadItem
	}
	id, err := strconv.ParseInt(m[2], 10, 64)
	if err != nil {
		return "", time.Time{}, errBadItem
	}
	var title string
	var start pgtype.Timestamptz
	switch m[1] {
	case "live":
		var r dbgen.LiveSessionForReminderRow
		r, err = q.LiveSessionForReminder(ctx, dbgen.LiveSessionForReminderParams{ID: id, StudentID: user})
		title, start = r.Title, r.StartsAt
	case "camp":
		var r dbgen.CampSessionForReminderRow
		r, err = q.CampSessionForReminder(ctx, dbgen.CampSessionForReminderParams{ID: id, LearnerID: user})
		title, start = r.Title, r.StartsAt
	case "tutoring":
		var r dbgen.TutoringForReminderRow
		r, err = q.TutoringForReminder(ctx, dbgen.TutoringForReminderParams{ID: id, LearnerID: user})
		title, start = r.Title, r.StartsAt
	case "squad":
		var r dbgen.SquadSessionForReminderRow
		r, err = q.SquadSessionForReminder(ctx, dbgen.SquadSessionForReminderParams{ID: id, UserID: user})
		title, start = r.Title, r.StartsAt
	default:
		var r dbgen.OpenClassForReminderRow
		r, err = q.OpenClassForReminder(ctx, id)
		title, start = r.Title, r.StartsAt
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", time.Time{}, errNotFound
	}
	if err != nil {
		return "", time.Time{}, fmt.Errorf("reminder item: %w", err)
	}
	return title, start.Time, nil
}

// Add sets a reminder for an item the person can see that hasn't started. created is false when they
// already had one (it is left as it was).
func (s *PostgresStore) Add(ctx context.Context, user int64, item string, now time.Time) (Reminder, bool, error) {
	title, start, err := subject(ctx, s.q, user, item)
	if err != nil {
		return Reminder{}, false, err
	}
	if !start.After(now) {
		return Reminder{}, false, errStarted
	}
	sendAt := start.Add(-lead)
	if sendAt.Before(now) {
		sendAt = now
	}
	before, err := s.Mine(ctx, user, now)
	if err != nil {
		return Reminder{}, false, err
	}
	for _, r := range before {
		if r.Item == item {
			return r, false, nil
		}
	}
	if squad, ok := strings.CutPrefix(item, "squad:"); ok {
		// Asking for this one says that they want the squad's reminders, whatever its switch said.
		if _, err := s.pool.Exec(ctx, `UPDATE study_squad_members m SET tell_sessions = true FROM study_squad_sessions e
			WHERE e.id = $1::bigint AND m.squad_id = e.squad_id AND m.user_id = $2 AND NOT m.tell_sessions`, squad, user); err != nil {
			return Reminder{}, false, fmt.Errorf("switch on a squad's reminders: %w", err)
		}
	}
	err = s.q.AddReminder(ctx, dbgen.AddReminderParams{UserID: user, Item: item, Title: title, StartsAt: at(start), SendAt: at(sendAt)})
	if err != nil {
		return Reminder{}, false, fmt.Errorf("add reminder: %w", err)
	}
	return Reminder{Item: item, Title: title, StartsAt: start, SendAt: sendAt}, true, nil
}

func (s *PostgresStore) Remove(ctx context.Context, user int64, item string) error {
	if !itemName.MatchString(item) {
		return errBadItem
	}
	if err := s.q.RemoveReminder(ctx, dbgen.RemoveReminderParams{UserID: user, Item: item}); err != nil {
		return fmt.Errorf("remove reminder: %w", err)
	}
	return nil
}

func (s *PostgresStore) Mine(ctx context.Context, user int64, now time.Time) ([]Reminder, error) {
	rows, err := s.q.MyReminders(ctx, dbgen.MyRemindersParams{UserID: user, StartsAt: at(now)})
	if err != nil {
		return nil, fmt.Errorf("my reminders: %w", err)
	}
	out := make([]Reminder, 0, len(rows))
	for _, r := range rows {
		x := Reminder{Item: r.Item, Title: r.Title, StartsAt: r.StartsAt.Time, SendAt: r.SendAt.Time}
		if r.SentAt.Valid {
			sent := r.SentAt.Time
			x.SentAt = &sent
		}
		out = append(out, x)
	}
	return out, nil
}

// Deliver sends every reminder due by now as a notification, each once, and says how many went out.
// Claiming and notifying happen in one transaction, so a failed send is retried on the next pass.
func (s *PostgresStore) Deliver(ctx context.Context, now time.Time) (int, error) {
	sent := 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		due, err := q.ClaimDueReminders(ctx, dbgen.ClaimDueRemindersParams{Now: at(now), Batch: batch})
		if err != nil {
			return fmt.Errorf("claim reminders: %w", err)
		}
		for _, r := range due {
			// Somebody who has left the class or the squad since is not told about it.
			if _, _, err := subject(ctx, q, r.UserID, r.Item); errors.Is(err, errNotFound) {
				continue
			} else if err != nil {
				return err
			}
			if squad, ok := strings.CutPrefix(r.Item, "squad:"); ok {
				var wanted bool
				if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM study_squad_sessions e JOIN study_squad_members m ON m.squad_id = e.squad_id
					WHERE e.id = $1::bigint AND m.user_id = $2 AND m.tell_sessions)`, squad, r.UserID).Scan(&wanted); err != nil {
					return fmt.Errorf("does the learner want the squad's reminders: %w", err)
				}
				if !wanted {
					continue
				}
			}
			note := inbox.Note{Kind: "reminder", Title: "Starting soon: " + r.Title,
				Body: "Starts at " + r.StartsAt.Time.In(schoolday.Zone).Format("15:04") + ". Open your classes to join.", Link: scheduleLink}
			if strings.HasPrefix(r.Item, "squad:") {
				note.Body, note.Link = "Starts at "+r.StartsAt.Time.In(schoolday.Zone).Format("15:04")+". Open your squad to join or to answer in writing.", squadsLink
			}
			if err := inbox.Notify(ctx, q, r.UserID, note); err != nil {
				return err
			}
		}
		sent = len(due)
		return nil
	})
	return sent, err
}

// Run delivers due class reminders, word of work that has opened and study reminders every interval until ctx ends.
func (s *PostgresStore) Run(ctx context.Context, every time.Duration) {
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		if n, err := s.Deliver(ctx, time.Now()); err != nil {
			slog.Error("reminders", "err", err)
		} else if n > 0 {
			slog.Info("reminders sent", "count", n)
		}
		if n, err := squadweek.Tell(ctx, s.pool, time.Now()); err != nil {
			slog.Error("squads' weeks", "err", err)
		} else if n > 0 {
			slog.Info("squads' weeks sent", "count", n)
		}
		if n, err := worknotes.TellOpened(ctx, s.pool, time.Now()); err != nil {
			slog.Error("work that opened", "err", err)
		} else if n > 0 {
			slog.Info("independent checks opened", "count", n)
		}
		if n, err := s.DeliverStudy(ctx, time.Now()); err != nil {
			slog.Error("study reminders", "err", err)
		} else if n > 0 {
			slog.Info("study reminders sent", "count", n)
		}
		if n, err := studyrecs.RemindFamilies(ctx, s.pool, time.Now()); err != nil {
			slog.Error("families' times", "err", err)
		} else if n > 0 {
			slog.Info("families reminded", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

// Handler serves the person's reminders.
type Handler struct {
	store       Store
	requireUser func(http.Handler) http.Handler
}

func NewHandler(store Store, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(path, h.list)
		r.Post(path, h.add)
		r.Delete(path, h.remove)
	})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	list, err := h.store.Mine(r.Context(), identity.UserFrom(r.Context()).ID, time.Now())
	if err != nil {
		serverError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func (h *Handler) add(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Item string `json:"item"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the item to be reminded about.")
		return
	}
	rem, created, err := h.store.Add(r.Context(), identity.UserFrom(r.Context()).ID, in.Item, time.Now())
	switch {
	case errors.Is(err, errBadItem):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Reminders are for a live class, a squad's study session, a bootcamp session, an open class or a tutoring session.")
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That isn't on your schedule.")
	case errors.Is(err, errStarted):
		httpx.WriteError(w, http.StatusConflict, "started", "This has already started.")
	case err != nil:
		serverError(w, err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, rem)
	default:
		httpx.WriteJSON(w, http.StatusOK, rem)
	}
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	err := h.store.Remove(r.Context(), identity.UserFrom(r.Context()).ID, r.URL.Query().Get("item"))
	switch {
	case errors.Is(err, errBadItem):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the item whose reminder to turn off.")
	case err != nil:
		serverError(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("reminders", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
