package teacherearnings

import (
	"errors"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	monthKey   = "2006-01"
	rangeMonth = "month"
	// barMonths is how many months the earnings chart shows; a year for the 12-month and all-time ranges.
	barMonths     = 6
	yearBarMonths = 12
	// Brought-forward measures (teacher_earnings_brought_forward).
	measureEarned  = "earned"
	measurePaidOut = "paid_out"
	measureSold    = "resources_sold"
)

var (
	kampala     = time.FixedZone("EAT", 3*60*60)
	errBadMonth = errors.New("not a month")
)

// period is what the page counts: one Kampala calendar month, or the last N days, or all time.
type period struct {
	key, month, label string
	from, to          time.Time // [from, to); a zero from is all time
	prevFrom          time.Time // the period before [prevFrom, from); zero when there is none
	lastBar           time.Time // the first day of the chart's last month
	barCount          int
}

// choosePeriod reads ?month=YYYY-MM or ?range=; with neither, the page opens at the newest month with earnings.
func choosePeriod(rawRange, rawMonth string, now, newest time.Time) (period, error) {
	rawMonth = strings.TrimSpace(rawMonth)
	if rawMonth == "" && strings.TrimSpace(rawRange) == "" {
		rawMonth = newest.In(kampala).Format(monthKey)
	}
	if rawMonth != "" {
		from, err := time.ParseInLocation(monthKey, rawMonth, kampala)
		if err != nil {
			return period{}, errBadMonth
		}
		to := from.AddDate(0, 1, 0)
		return period{
			key: rangeMonth, month: rawMonth,
			label: from.Format("Jan 2, 2006") + " – " + to.AddDate(0, 0, -1).Format("Jan 2, 2006"),
			from:  from, to: to, prevFrom: from.AddDate(0, -1, 0), lastBar: from, barCount: barMonths,
		}, nil
	}
	key, days, label := normalizeRange(rawRange)
	local := now.In(kampala)
	p := period{key: key, label: label, to: now.Add(time.Nanosecond),
		lastBar: time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, kampala), barCount: barMonths}
	if key == "12m" || key == "all" {
		p.barCount = yearBarMonths
	}
	if days > 0 {
		p.from = now.AddDate(0, 0, -days)
		p.prevFrom = p.from.AddDate(0, 0, -days)
	}
	return p, nil
}

func (p period) allTime() bool { return p.from.IsZero() }

// holds says whether a moment (or a month brought forward, by its first day) falls in the period.
func (p period) holds(at time.Time) bool {
	return (p.from.IsZero() || !at.Before(p.from)) && at.Before(p.to)
}

// before says whether a moment falls in the period just before this one, which growth is measured against.
func (p period) before(at time.Time) bool {
	return !p.prevFrom.IsZero() && !at.Before(p.prevFrom) && at.Before(p.from)
}

// chart is the monthly earnings chart: classes taught for the teacher's own learners, and the rest.
type chart struct {
	list  []MonthlyBar
	index map[string]int
}

func (p period) bars() chart {
	c := chart{list: make([]MonthlyBar, p.barCount), index: make(map[string]int, p.barCount)}
	for i := range c.list {
		m := p.lastBar.AddDate(0, i-p.barCount+1, 0)
		key := m.Format(monthKey)
		c.list[i] = MonthlyBar{MonthKey: key, Label: m.Format("Jan 2006")}
		c.index[key] = i
	}
	return c
}

func (c chart) add(month, source string, amount int64) {
	i, ok := c.index[month]
	if !ok {
		return
	}
	if source == "byos_class" {
		c.list[i].ByosMinor += amount
	} else {
		c.list[i].MarketplaceMinor += amount
	}
}

// count adds an earning to the period's totals by its kind; earnings of no known kind count in the total only.
func (s *Summary) count(source string, amount int64) {
	s.TotalMinor += amount
	switch source {
	case "byos_class":
		s.ByosMinor += amount
	case "marketplace_class":
		s.MarketplaceMinor += amount
	case "resource_sale":
		s.ResourcesMinor += amount
	}
}

// newestMonth is the newest month the teacher has earnings in, recorded or brought forward; now when none.
func newestMonth(records []dbgen.ListTeacherEarningRecordsRow, carried []dbgen.ListTeacherEarningsBroughtForwardRow) time.Time {
	var newest time.Time
	for _, r := range records {
		if r.EarnedAt.Time.After(newest) {
			newest = r.EarnedAt.Time
		}
	}
	for _, c := range carried {
		if !strings.HasPrefix(c.Measure, measureEarned) || c.Period == "all" {
			continue
		}
		if m, err := time.ParseInLocation(monthKey, c.Period, kampala); err == nil && m.After(newest) {
			newest = m
		}
	}
	if newest.IsZero() {
		return time.Now()
	}
	return newest
}

// countCarried adds what was brought forward from before the teacher's records: earnings to lifetime, the chart and
// the period they fall in, payouts to what was withdrawn. It answers what falls in the period before, for growth.
func (s *Summary) countCarried(p period, bars chart, carried []dbgen.ListTeacherEarningsBroughtForwardRow) int64 {
	var prev int64
	for _, c := range carried {
		if c.Measure == measurePaidOut {
			s.WithdrawnMinor += c.Amount
			continue
		}
		if c.Measure == measureSold {
			if m, err := time.ParseInLocation(monthKey, c.Period, kampala); err == nil && p.holds(m) {
				s.ResourcesSold += int(c.Amount)
			}
			continue
		}
		s.LifetimeMinor += c.Amount
		source := strings.TrimPrefix(c.Measure, measureEarned+":")
		if c.Period == "all" {
			if p.allTime() {
				s.count(source, c.Amount)
			}
			continue
		}
		month, err := time.ParseInLocation(monthKey, c.Period, kampala)
		if err != nil {
			continue
		}
		bars.add(c.Period, source, c.Amount)
		switch {
		case p.holds(month):
			s.count(source, c.Amount)
		case p.before(month):
			prev += c.Amount
		}
	}
	return prev
}
