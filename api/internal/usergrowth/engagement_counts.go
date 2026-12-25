package usergrowth

import (
	"context"
	"fmt"
	"math/bits"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	weekLength  = 7
	monthLength = 30
	// maskDays is how many days fit in one of a person's masks.
	maskDays = 62
	masks    = 3
	// maxLearners is how many assessed learners the effort chart is drawn from.
	maxLearners = 5000
)

// productKeys are the parts of Maple in the page's order; each is a pair of columns of user_activity_days.
var productKeys = []string{"reading", "video", "live", "practice", "squads"}

// engagementCounts is what the analytics service is told: how many people did what, and nobody's name.
type engagementCounts struct {
	Days       int             `json:"days"`
	Active     activeCount     `json:"active"`
	Study      [][2]int64      `json:"study"`
	Week       weekCount       `json:"week"`
	Attendance attendanceCount `json:"attendance"`
	Products   []productCount  `json:"products"`
	Learners   [][2]float64    `json:"learners"`
	Grading    gradingCount    `json:"grading"`
	Lessons    beforeAndNow    `json:"lessons"`
	Digests    digestCount     `json:"digests"`
	Replies    beforeAndNow    `json:"replies"`
}

type activeCount struct {
	Daily   int64 `json:"daily"`
	Weekly  int64 `json:"weekly"`
	Monthly int64 `json:"monthly"`
	// Window is everyone active in the page's own period, whom its products are shares of.
	Window int64 `json:"window"`
}

// weekCount is the last week by how many days people came: Lapsed were about the week before and not since.
type weekCount struct {
	Lapsed     int64    `json:"lapsed"`
	Bands      [3]int64 `json:"bands"`
	PersonDays int64    `json:"person_days"`
}

type attendanceCount struct {
	Expected int64 `json:"expected"`
	Attended int64 `json:"attended"`
}

type productCount struct {
	Key         string `json:"key"`
	Users       int64  `json:"users"`
	Minutes     int64  `json:"minutes"`
	Visits      int64  `json:"visits"`
	UsersBefore *int64 `json:"users_before"`
}

type gradingCount struct {
	Minutes       int64 `json:"minutes"`
	Pieces        int64 `json:"pieces"`
	MinutesBefore int64 `json:"minutes_before"`
	PiecesBefore  int64 `json:"pieces_before"`
}

type digestCount struct {
	Sent         int64 `json:"sent"`
	Opened       int64 `json:"opened"`
	SentBefore   int64 `json:"sent_before"`
	OpenedBefore int64 `json:"opened_before"`
}

type beforeAndNow struct {
	Now    int64 `json:"now"`
	Before int64 `json:"before"`
}

// readPeople reads each person's days as masks, one bit a day back from the last full day, and counts from them who
// was active on each day of the window, in the 7 days up to it and in the 30.
func (h *Handler) readPeople(ctx context.Context, seg segment, win dayWindow, out *Engagement, counts *engagementCounts) error {
	var a arguments
	through := a.add(win.through)
	first := a.add(max(win.days+monthLength, 2*weekLength) - 2)
	where := seg.people("a.user_id", &a)
	if seg.platform != "" {
		where += " AND a.platform = " + a.add(seg.platform)
	}
	columns := make([]string, masks)
	for i := range columns {
		columns[i] = fmt.Sprintf("bit_or(CASE WHEN off BETWEEN %d AND %d THEN 1::bigint << (off - %d) ELSE 0 END)", i*maskDays, (i+1)*maskDays-1, i*maskDays)
	}
	rows, err := h.pool.Query(ctx, `SELECT `+strings.Join(columns, ", ")+` FROM (SELECT user_id, `+through+`::date - day AS off FROM user_activity_days a
		WHERE day <= `+through+`::date AND day >= `+through+`::date - `+first+`::int`+where+`) d GROUP BY user_id`, a.list...)
	if err != nil {
		return fmt.Errorf("people's days: %w", err)
	}
	trend := make([]TrendDay, win.days)
	var days [masks]int64
	var came int64
	_, err = pgx.ForEachRow(rows, []any{&days[0], &days[1], &days[2]}, func() error {
		if lastSeen(days) < win.days {
			came++
		}
		countTrend(trend, days)
		countWeek(&counts.Week, days[0])
		return nil
	})
	if err != nil {
		return fmt.Errorf("people's days: %w", err)
	}
	counts.Active = activeCount{Daily: trend[0].Daily, Weekly: trend[0].Weekly, Monthly: trend[0].Monthly, Window: came}
	out.Daily, out.Weekly, out.Monthly = counts.Active.Daily, counts.Active.Weekly, counts.Active.Monthly
	out.Trend = make([]TrendDay, win.days)
	for i, d := range trend {
		d.Day = win.through.AddDate(0, 0, -i).Format(time.DateOnly)
		out.Trend[win.days-1-i] = d
	}
	return nil
}

// lastSeen is how many days before the last full day someone last came.
func lastSeen(days [masks]int64) int {
	for i, mask := range days {
		if mask != 0 {
			return i*maskDays + bits.TrailingZeros64(uint64(mask))
		}
	}
	return masks * maskDays
}

// countTrend adds one person to the days they count on. trend[i] is i days before the last full day.
func countTrend(trend []TrendDay, days [masks]int64) {
	nearest := masks * maskDays * 2
	for off := min(len(trend)+monthLength, masks*maskDays) - 1; off >= 0; off-- {
		if days[off/maskDays]>>(off%maskDays)&1 == 1 {
			nearest = off
		}
		if off >= len(trend) {
			continue
		}
		since := nearest - off
		if since == 0 {
			trend[off].Daily++
		}
		if since < weekLength {
			trend[off].Weekly++
		}
		if since < monthLength {
			trend[off].Monthly++
		}
	}
}

func countWeek(week *weekCount, recent int64) {
	n := 0
	for off := range weekLength {
		n += int(recent >> off & 1)
	}
	switch {
	case n == 0:
		if recent>>weekLength&(1<<weekLength-1) != 0 {
			week.Lapsed++
		}
		return
	case n <= 2:
		week.Bands[0]++
	case n <= 4:
		week.Bands[1]++
	default:
		week.Bands[2]++
	}
	week.PersonDays += int64(n)
}

// readDays counts the use of each part of Maple, in the window, each day of it and in the window before, and how long
// people's days of learning were.
func (h *Handler) readDays(ctx context.Context, seg segment, win dayWindow, out *Engagement, counts *engagementCounts) error {
	var a arguments
	from, through, before := a.add(win.from()), a.add(win.through), a.add(win.from().AddDate(0, 0, -win.days))
	where := seg.people("a.user_id", &a)
	if seg.platform != "" {
		where += " AND a.platform = " + a.add(seg.platform)
	}
	var person, all, daily, total []string
	for _, k := range productKeys {
		person = append(person, fmt.Sprintf(`COALESCE(sum(%[1]s_min) FILTER (WHERE day >= %[2]s::date), 0) AS %[1]s_min,
			COALESCE(sum(%[1]s_visits) FILTER (WHERE day >= %[2]s::date), 0) AS %[1]s_visits, COALESCE(sum(%[1]s_visits) FILTER (WHERE day < %[2]s::date), 0) AS %[1]s_was`, k, from))
		all = append(all, fmt.Sprintf(`count(*) FILTER (WHERE %[1]s_visits > 0), COALESCE(sum(%[1]s_min), 0)::bigint, COALESCE(sum(%[1]s_visits), 0)::bigint, count(*) FILTER (WHERE %[1]s_was > 0)`, k))
		daily = append(daily, fmt.Sprintf("count(*) FILTER (WHERE %s_visits > 0)", k))
		total = append(total, k+"_min")
	}
	counts.Products = make([]productCount, len(productKeys))
	was := make([]int64, len(productKeys))
	into := make([]any, 0, 4*len(productKeys))
	for i, k := range productKeys {
		p := &counts.Products[i]
		p.Key = k
		into = append(into, &p.Users, &p.Minutes, &p.Visits, &was[i])
	}
	if err := h.pool.QueryRow(ctx, `SELECT `+strings.Join(all, ", ")+` FROM (SELECT `+strings.Join(person, ", ")+` FROM user_activity_days a
		WHERE day >= `+before+`::date AND day <= `+through+`::date`+where+` GROUP BY user_id) p`, a.list...).Scan(into...); err != nil {
		return fmt.Errorf("products: %w", err)
	}
	// The window before counts only when Maple was already keeping people's days throughout it.
	var kept bool
	if err := h.pool.QueryRow(ctx, `SELECT COALESCE(min(day) <= $1::date, false) FROM user_activity_days`, win.from().AddDate(0, 0, -win.days)).Scan(&kept); err != nil {
		return fmt.Errorf("first day kept: %w", err)
	}
	out.Products = make([]ProductUse, len(productKeys))
	for i, p := range counts.Products {
		if kept {
			counts.Products[i].UsersBefore = &was[i]
		}
		out.Products[i] = ProductUse{Key: p.Key, Users: p.Users, Daily: make([]int64, win.days)}
	}
	if err := h.readEachDay(ctx, seg, win, daily, out); err != nil {
		return err
	}
	return h.readStudy(ctx, seg, win, strings.Join(total, " + "), counts)
}

func (h *Handler) readEachDay(ctx context.Context, seg segment, win dayWindow, columns []string, out *Engagement) error {
	var a arguments
	from, through := a.add(win.from()), a.add(win.through)
	where := seg.onDays(from, through, &a)
	rows, err := h.pool.Query(ctx, `SELECT day - `+from+`::date, `+strings.Join(columns, ", ")+` FROM user_activity_days a WHERE `+where+` GROUP BY day`, a.list...)
	if err != nil {
		return fmt.Errorf("products by day: %w", err)
	}
	var day int
	n := make([]int64, len(productKeys))
	into := []any{&day}
	for i := range n {
		into = append(into, &n[i])
	}
	if _, err := pgx.ForEachRow(rows, into, func() error {
		for i := range n {
			out.Products[i].Daily[day] = n[i]
		}
		return nil
	}); err != nil {
		return fmt.Errorf("products by day: %w", err)
	}
	return nil
}

// onDays is the segment's rows of user_activity_days a between two of the arguments' days.
func (s segment) onDays(from, through string, a *arguments) string {
	where := "day >= " + from + "::date AND day <= " + through + "::date" + s.people("a.user_id", a)
	if s.platform != "" {
		where += " AND a.platform = " + a.add(s.platform)
	}
	return where
}

// readStudy counts days of learning by how long they were.
func (h *Handler) readStudy(ctx context.Context, seg segment, win dayWindow, total string, counts *engagementCounts) error {
	var a arguments
	from, through := a.add(win.from()), a.add(win.through)
	rows, err := h.pool.Query(ctx, `SELECT (`+total+`)::bigint AS studied, count(*) FROM user_activity_days a WHERE `+seg.onDays(from, through, &a)+`
		AND `+total+` > 0 GROUP BY 1`, a.list...)
	if err != nil {
		return fmt.Errorf("study time: %w", err)
	}
	counts.Study, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) ([2]int64, error) {
		var x [2]int64
		return x, row.Scan(&x[0], &x[1])
	})
	if err != nil {
		return fmt.Errorf("study time: %w", err)
	}
	return nil
}

// readLearners reads assessed learners' minutes and mastery, without saying whose they are.
func (h *Handler) readLearners(ctx context.Context, seg segment, win dayWindow, _ *Engagement, counts *engagementCounts) error {
	var a arguments
	from, through := a.add(win.from()), a.add(win.through)
	total := make([]string, len(productKeys))
	for i, k := range productKeys {
		total[i] = "a." + k + "_min"
	}
	rows, err := h.pool.Query(ctx, `WITH m AS (SELECT learner_id, avg(weighted_mastery_score)::float8 AS mastery FROM learner_skill_mastery
			WHERE weighted_mastery_score IS NOT NULL AND evidence_sufficiency <> 'insufficient' GROUP BY learner_id ORDER BY md5(learner_id::text) LIMIT `+a.add(maxLearners)+`)
		SELECT sum(`+strings.Join(total, " + ")+`)::float8, m.mastery FROM m JOIN user_activity_days a ON a.user_id = m.learner_id
		WHERE `+seg.onDays(from, through, &a)+` GROUP BY m.learner_id, m.mastery`, a.list...)
	if err != nil {
		return fmt.Errorf("effort and mastery: %w", err)
	}
	counts.Learners, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) ([2]float64, error) {
		var x [2]float64
		return x, row.Scan(&x[0], &x[1])
	})
	if err != nil {
		return fmt.Errorf("effort and mastery: %w", err)
	}
	return nil
}
