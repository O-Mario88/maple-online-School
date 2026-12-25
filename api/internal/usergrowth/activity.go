package usergrowth

import (
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	activityPath = "/api/v1/activity/"
	minutesADay  = 1440
)

// platforms are what the app runs on.
var platforms = map[string]bool{"web": true, "ios": true, "android": true}

// areas are the parts of Maple whose minutes are learning; "" is anywhere else.
var areas = map[string]string{
	"":         "",
	"reading":  "reading",
	"video":    "video",
	"live":     "live",
	"practice": "practice",
	"squads":   "squads",
}

// reportActivity keeps that the person has Maple open now, and a minute of learning when they are at it. The app
// reports every minute it is in front. A second report inside the same minute, from another tab or device, adds
// nothing, and so does one after midnight for the day before: a day is East Africa's. missed is how many reports
// before it couldn't reach Maple.
func (h *Handler) reportActivity(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Area     string `json:"area"`
		Platform string `json:"platform"`
		Missed   int    `json:"missed"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the activity as JSON.")
		return
	}
	area, ok := areas[in.Area]
	if !ok || !platforms[in.Platform] || in.Missed < 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "That isn't a part of Maple or a platform we know.")
		return
	}
	user := identity.UserFrom(r.Context()).ID
	err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), reportSQL(area), user, h.now().In(eat).Format("2006-01-02"), in.Platform, area, h.now(), min(in.Missed, minutesADay)); err != nil {
			return fmt.Errorf("report activity: %w", err)
		}
		if area == "" {
			return nil
		}
		// Their first learning or teaching finishes the way through sign-up.
		if _, err := tx.Exec(r.Context(), `UPDATE signup_journeys SET activated_at = $2
			WHERE user_id = $1 AND completed_at IS NOT NULL AND activated_at IS NULL`, user, h.now()); err != nil {
			return fmt.Errorf("activate the visit: %w", err)
		}
		return nil
	})
	if err != nil {
		fail(w, "activity", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// reportSQL adds the minute to the area's columns. area is one of the areas above, never what the request said.
func reportSQL(area string) string {
	if area == "" {
		return `INSERT INTO user_activity_days AS a (user_id, day, platform, area, seen_at, missed_min) VALUES ($1, $2::date, $3, $4, $5, $6)
			ON CONFLICT (user_id, day) DO UPDATE SET area = excluded.area, seen_at = excluded.seen_at, missed_min = LEAST(a.missed_min + excluded.missed_min, 1440)
			WHERE excluded.seen_at - a.seen_at >= interval '50 seconds'`
	}
	return fmt.Sprintf(`INSERT INTO user_activity_days AS a (user_id, day, platform, area, seen_at, missed_min, %[1]s_min, %[1]s_visits)
		VALUES ($1, $2::date, $3, $4, $5, $6, 1, 1)
		ON CONFLICT (user_id, day) DO UPDATE SET area = excluded.area, seen_at = excluded.seen_at, missed_min = LEAST(a.missed_min + excluded.missed_min, 1440), %[1]s_min = LEAST(a.%[1]s_min + 1, 1440),
			%[1]s_visits = a.%[1]s_visits + CASE WHEN a.area = excluded.area AND excluded.seen_at - a.seen_at < interval '30 minutes' THEN 0 ELSE 1 END
		WHERE excluded.seen_at - a.seen_at >= interval '50 seconds'`, area)
}
