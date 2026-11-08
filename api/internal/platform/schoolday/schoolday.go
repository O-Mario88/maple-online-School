// Package schoolday reads days the way Maple's schools keep them: Kampala time (UTC+3, no daylight saving).
package schoolday

import (
	"net/http"
	"time"
)

// Zone is the schools' clock.
var Zone = time.FixedZone("EAT", 3*60*60)

// Range reads ?from= and ?to= (YYYY-MM-DD Kampala days, to included) as the instants that bound them,
// at most maxDays apart.
func Range(r *http.Request, maxDays int) (time.Time, time.Time, bool) {
	from, err1 := time.ParseInLocation(time.DateOnly, r.URL.Query().Get("from"), Zone)
	to, err2 := time.ParseInLocation(time.DateOnly, r.URL.Query().Get("to"), Zone)
	end := to.AddDate(0, 0, 1)
	if err1 != nil || err2 != nil || !end.After(from) || end.Sub(from) > time.Duration(maxDays)*24*time.Hour {
		return time.Time{}, time.Time{}, false
	}
	return from, end, true
}
