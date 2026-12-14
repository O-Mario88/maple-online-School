package schoolperm

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// logEntry is one line of the activity log as the page shows it.
type logEntry struct {
	ID     int64     `json:"id"`
	At     time.Time `json:"at"`
	User   string    `json:"user"`
	UserID *int64    `json:"user_id"`
	Kind   string    `json:"kind"`
	Action string    `json:"action"`
	Detail string    `json:"detail"`
	IP     string    `json:"ip"`
}

// actor is someone the log's user filter offers.
type actor struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// logFilter is the page's filters: a kind, a person and a range of days (EAT), all optional.
type logFilter struct {
	kind     string
	user     int64
	from, to *time.Time
}

// maxLog is the most entries one answer carries; the export carries them all.
const maxLog = 200

var kinds = []string{"records", "payments", "logins", "settings"}

func parseFilter(r *http.Request) (logFilter, string) {
	q := r.URL.Query()
	f := logFilter{kind: q.Get("kind")}
	if f.kind != "" && !slices.Contains(kinds, f.kind) {
		return f, "Filter by records, payments, logins or settings."
	}
	if s := q.Get("user"); s != "" {
		id, err := strconv.ParseInt(s, 10, 64)
		if err != nil {
			return f, "Choose a person from the list."
		}
		f.user = id
	}
	for _, d := range []struct {
		name string
		into **time.Time
		add  int
	}{{"from", &f.from, 0}, {"to", &f.to, 1}} {
		s := q.Get(d.name)
		if s == "" {
			continue
		}
		day, err := time.ParseInLocation(time.DateOnly, s, eat)
		if err != nil {
			return f, "Give dates as YYYY-MM-DD."
		}
		t := day.AddDate(0, 0, d.add)
		*d.into = &t
	}
	return f, ""
}

func (h *Handler) entries(ctx context.Context, school int64, f logFilter, limit int) ([]logEntry, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT id, at, actor, user_id, kind, action, detail, ip FROM school_activity
		WHERE school_id = $1 AND ($2 = '' OR kind = $2) AND ($3 = 0 OR user_id = $3)
		  AND ($4::timestamptz IS NULL OR at >= $4) AND ($5::timestamptz IS NULL OR at < $5)
		ORDER BY at DESC, seq DESC LIMIT $6`, school, f.kind, f.user, f.from, f.to, limit)
	if err != nil {
		return nil, fmt.Errorf("activity: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (logEntry, error) {
		var e logEntry
		err := row.Scan(&e.ID, &e.At, &e.User, &e.UserID, &e.Kind, &e.Action, &e.Detail, &e.IP)
		return e, err
	})
}

func (h *Handler) activity(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	f, bad := parseFilter(r)
	if bad != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad)
		return
	}
	ctx := r.Context()
	list, err := h.entries(ctx, school, f, maxLog)
	var actors []actor
	if err == nil {
		actors, err = h.actors(ctx, school)
	}
	if err != nil {
		serverError(w, "activity", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list, "actors": actors, "kinds": kinds})
}

// actors are the people who appear in the school's log, for its user filter.
func (h *Handler) actors(ctx context.Context, school int64) ([]actor, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT ON (a.user_id) a.user_id, COALESCE(NULLIF(u.full_name, ''), u.email)
		FROM school_activity a JOIN accounts_user u ON u.id = a.user_id
		WHERE a.school_id = $1 ORDER BY a.user_id`, school)
	if err != nil {
		return nil, fmt.Errorf("activity people: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (actor, error) {
		var a actor
		err := row.Scan(&a.ID, &a.Name)
		return a, err
	})
}

func (h *Handler) activityCSV(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	f, bad := parseFilter(r)
	if bad != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad)
		return
	}
	list, err := h.entries(r.Context(), school, f, 1_000_000)
	if err != nil {
		serverError(w, "export activity", err)
		return
	}
	rows := [][]string{{"When", "User", "Action", "Details", "IP Address"}}
	for _, e := range list {
		rows = append(rows, []string{e.At.In(eat).Format("Jan 2, 2006 3:04 PM"), e.User, e.Action, e.Detail, e.IP})
	}
	writeCSV(w, fmt.Sprintf("school-%d-activity.csv", school), rows)
}

func serverLog(action string, err error) {
	slog.Error("school settings: "+action, "err", err)
}
