package mastery

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
)

const pathLearnerActivity = "/api/v1/learner/activity/"

const (
	// activityDaysDefault covers this month and this week; activityDaysMax two months.
	activityDaysDefault = 31
	activityDaysMax     = 62
)

// ActivityDay is a learner's learning time on one day, in minutes of each kind. Assignments and reading stay at zero
// until Maple times them; engagement never grants mastery.
type ActivityDay struct {
	Date        string  `json:"date"`
	Video       float64 `json:"video_minutes"`
	Practice    float64 `json:"practice_minutes"`
	Assignments float64 `json:"assignment_minutes"`
	Live        float64 `json:"live_minutes"`
	Reading     float64 `json:"reading_minutes"`
}

// activityDays reads the learner's learning time for the last `days` days to now, by day in loc: videos watched
// (lesson_watch_progress), practice papers (time allowed less time left; a finished paper with no time left recorded
// counts its time allowed) and live classes attended present or late (lessons_lessonattendance).
func (h *Handler) activityDays(ctx context.Context, learner int64, loc *time.Location, now time.Time, days int) ([]ActivityDay, error) {
	today := now.In(loc)
	since := time.Date(today.Year(), today.Month(), today.Day()-(days-1), 0, 0, 0, 0, loc)
	rows, err := h.pool.Query(ctx, `
		SELECT to_char(day, 'YYYY-MM-DD'), kind, sum(minutes)::float8
		FROM (
			SELECT (watched_at AT TIME ZONE $3)::date AS day, 'video' AS kind, seconds / 60.0 AS minutes
			FROM lesson_watch_progress WHERE user_id = $1 AND watched_at >= $2 AND watched_at <= $4
			UNION ALL
			SELECT (a.created_at AT TIME ZONE $3)::date, 'practice',
			       CASE WHEN a.seconds_left IS NOT NULL THEN greatest(p.minutes * 60 - a.seconds_left, 0) / 60.0
			            WHEN a.completed THEN p.minutes ELSE 0 END
			FROM practice_attempts a JOIN practice_papers p ON p.id = a.paper_id
			WHERE a.user_id = $1 AND a.created_at >= $2 AND a.created_at <= $4
			UNION ALL
			SELECT (recorded_at AT TIME ZONE $3)::date, 'live', coalesce(duration_minutes, 0)
			FROM lessons_lessonattendance
			WHERE student_id = $1 AND status IN ('present', 'late') AND recorded_at >= $2 AND recorded_at <= $4
		) t
		GROUP BY day, kind
		HAVING sum(minutes) > 0
		ORDER BY day, kind`, learner, since, loc.String(), now)
	if err != nil {
		return nil, fmt.Errorf("learner activity: %w", err)
	}
	defer rows.Close()
	out := []ActivityDay{}
	for rows.Next() {
		var date, kind string
		var minutes float64
		if err := rows.Scan(&date, &kind, &minutes); err != nil {
			return nil, fmt.Errorf("learner activity row: %w", err)
		}
		if len(out) == 0 || out[len(out)-1].Date != date {
			out = append(out, ActivityDay{Date: date})
		}
		day := &out[len(out)-1]
		switch kind {
		case "video":
			day.Video = minutes
		case "practice":
			day.Practice = minutes
		case "live":
			day.Live = minutes
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("learner activity rows: %w", err)
	}
	return out, nil
}

// learnerActivity serves the signed-in learner's learning time per day: ?tz= an IANA time zone (default UTC) and
// ?days= how many days back to today (default 31, at most 62).
func (h *Handler) learnerActivity(w http.ResponseWriter, r *http.Request) {
	user := h.userFrom(r.Context())
	if user.ID == 0 {
		httpx.WriteError(w, http.StatusUnauthorized, "unauthorized", "Sign in required.")
		return
	}
	h.serveActivity(w, r, user.ID)
}

// viewedActivity is a learner's learning time read by their class teacher or verified parent (learnerview).
func (h *Handler) viewedActivity(w http.ResponseWriter, r *http.Request) {
	if v, ok := learnerview.FromRequest(w, r, h.pool); ok {
		h.serveActivity(w, r, v.Learner.ID)
	}
}

func (h *Handler) serveActivity(w http.ResponseWriter, r *http.Request, learner int64) {
	loc := time.UTC
	if tz := r.URL.Query().Get("tz"); tz != "" {
		l, err := time.LoadLocation(tz)
		if err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_tz", "Unknown time zone.")
			return
		}
		loc = l
	}
	days := activityDaysDefault
	if v := r.URL.Query().Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > activityDaysMax {
			httpx.WriteError(w, http.StatusBadRequest, "invalid_days", fmt.Sprintf("days must be 1 to %d.", activityDaysMax))
			return
		}
		days = n
	}
	out, err := h.activityDays(r.Context(), learner, loc, time.Now(), days)
	if err != nil {
		slog.Error("learner activity failed", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read your learning time.")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"time_zone": loc.String(), "days": out})
}
