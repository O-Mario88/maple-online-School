package main

// The days people used Maple that Users & Growth › Engagement's sample stands for (and Retention's after it), worked
// out before anything is stored. The sample gives how many were active on the last full day, in its last 7 days and in
// its last 30, and how often; the plan gives each person their days, so the page's figures are counted and not typed.
//
// Days are counted back from the last full day: 0 is yesterday, 29 the first of the last 30 days, and -1 is today.

import (
	"fmt"
	"math"
	"slices"
	"sort"
)

const (
	activityToday  = -1
	activityBlocks = 6
	blockDays      = 30
	daysAWeek      = 7
	// recentDays is how long ago someone may have joined for the plan to say when they left: all of its days.
	recentDays = activityBlocks * blockDays
	// quietFrom is the day of each block from which occasional people come once and some regulars rest.
	quietFrom = 2 * daysAWeek
	golden    = 0.6180339887498949
	// older is the joining day of someone who joined before the plan's days begin.
	older = math.MaxInt32
	// lapsingDays is how often someone comes who was away in the last week.
	lapsingDays = 3
	// monthShrink is how much smaller each month before was, in people leaving and coming back.
	monthShrink = 0.96
	// weekGain is how much likelier each week's newcomers are to stay than those a week before, of the share who leave.
	weekGain = 0.02
	// keptSeen is how long after a day of someone's stay, on average, the sample's share of it was taken.
	keptSeen = 21
)

// blockWeeks are the weeks a block falls into, the last one longer.
var blockWeeks = [4][2]int{{0, 7}, {7, 14}, {14, 21}, {21, 30}}

// dayWeights are how busy the days of a week are beside each other.
var dayWeights = []int{248, 285, 294, 290, 280, 272, 270, 262, 276}

type keptShare struct {
	Day   int     `json:"day"`
	Share float64 `json:"share"`
}

type activitySample struct {
	Daily   int `json:"daily"`
	Weekly  int `json:"weekly"`
	Monthly int `json:"monthly"`
	// Lapsed people were active in the week before the last one and not since.
	Lapsed int `json:"lapsed"`
	// Bands are how many came on 1-2, 3-4 and 5 or more days of the last week; PersonDays is what their days add up to.
	Bands      [3]int `json:"bands"`
	PersonDays int    `json:"personDays"`
	// StudyMinutes is the middle day's learning, among days with any.
	StudyMinutes int `json:"studyMinutes"`
	// SchoolKept is Kept among the schools' people, who stay longer.
	SchoolKept []keptShare `json:"-"`
	// Churned left in the last 30 days and Returned came back.
	Churned  int             `json:"churned"`
	Returned int             `json:"returned"`
	Kept     []keptShare     `json:"kept"`
	Products []productSample `json:"products"`
}

// activePerson is someone who may use Maple: the day they joined, or came back, and the last day they came
// (activityToday if they still do).
type activePerson struct {
	id           int64
	joined, last int
	// school people belong to a sample school, bulk ones are made up and back ones came back after a while away.
	school, bulk, back bool
}

type activeDay struct {
	day     int
	minutes [productCount]int
	visits  [productCount]int
}

// habit is how a person who has been on Maple a while uses it.
type habit string

const (
	regular    habit = "regular"    // every week
	resting    habit = "resting"    // every week but the quiet half of the month
	occasional habit = "occasional" // once a month
	lapsing    habit = "lapsing"    // not in the first week of a month
	fresh      habit = "fresh"      // not in the second
)

type activeUser struct {
	activePerson
	habit habit
	// in is the blocks they are active in.
	in   [activityBlocks]bool
	week int
	days []activeDay
}

type activityPlan struct {
	s     activitySample
	users []activeUser
	// recents is how many of the users, the first ones, joined within recentDays.
	recents int
}

// planActivity gives people their days. recent joined within recentDays; longer joined before, the likeliest to be
// active first.
func planActivity(s activitySample, recent, longer []activePerson) ([]activeUser, error) {
	p := &activityPlan{s: s, recents: len(recent)}
	kept := s.keptBy(recent)
	seen := map[bool]int{}
	for i, r := range recent {
		r.last = activityToday
		seen[r.school]++
		if left := r.joined - keptFor(keptWhen(kept[r.school], r.joined), math.Mod(float64(seen[r.school])*golden, 1)); left > 0 {
			r.last = left
		}
		u := activeUser{activePerson: r, habit: regular, week: []int{4, 2, 3, 6, 3, 1, 4, 5}[i%8]}
		for b := range activityBlocks {
			u.in[b] = r.joined >= b*blockDays && r.last < (b+1)*blockDays
		}
		p.users = append(p.users, u)
	}
	if err := p.choose(longer); err != nil {
		return nil, err
	}
	for b := range activityBlocks {
		for w := range blockWeeks {
			if err := p.fillWeek(b, w); err != nil {
				return nil, err
			}
		}
	}
	p.fillToday()
	for i := range p.users {
		slices.SortFunc(p.users[i].days, func(a, b activeDay) int { return a.day - b.day })
	}
	for b := range activityBlocks {
		if err := p.study(b*blockDays, (b+1)*blockDays, p.s.Products, b); err != nil {
			return nil, err
		}
	}
	today := make([]productSample, len(p.s.Products))
	for i, x := range p.s.Products {
		today[i] = x
		today[i].Users, today[i].Visits = scaled(x.Users, x.Visits/blockDays), 1
	}
	if err := p.study(activityToday, 0, today, 0); err != nil {
		return nil, err
	}
	return p.users, nil
}

// keptBy is the share kept of the schools' people and of everyone else, which together keep the sample's.
func (s activitySample) keptBy(recent []activePerson) map[bool][]keptShare {
	schools := 0
	for _, r := range recent {
		if r.school {
			schools++
		}
	}
	if schools == 0 || len(s.SchoolKept) != len(s.Kept) {
		return map[bool][]keptShare{true: s.Kept, false: s.Kept}
	}
	part, others := float64(schools)/float64(len(recent)), make([]keptShare, len(s.Kept))
	for i, k := range s.Kept {
		others[i] = k
		if part < 1 {
			others[i].Share = (k.Share - part*s.SchoolKept[i].Share) / (1 - part)
		}
	}
	return map[bool][]keptShare{true: s.SchoolKept, false: others}
}

// keptWhen is the share kept of the people who joined so many days ago: each week's newcomers stay a little better.
func keptWhen(kept []keptShare, joined int) []keptShare {
	out := make([]keptShare, len(kept))
	most := 1.0
	for i, k := range kept {
		weeks := float64(k.Day+keptSeen-joined) / daysAWeek
		most = min(most, k.Share*(1+weekGain*(1-k.Share)*weeks))
		out[i] = keptShare{k.Day, most}
	}
	return out
}

// keptFor is how many days someone stays who outlasts that share of the people who joined with them.
func keptFor(kept []keptShare, rank float64) int {
	for i := 1; i < len(kept); i++ {
		a, b := kept[i-1], kept[i]
		if rank >= b.Share {
			part := (a.Share - rank) / (a.Share - b.Share)
			return a.Day + int(math.Ceil(part*float64(b.Day-a.Day))) - 1
		}
	}
	return older
}

// choose picks the people who joined long ago, so that each block has its people: those who stay, those who left and
// those who came back.
func (p *activityPlan) choose(longer []activePerson) error {
	var active, gone [activityBlocks]int
	for _, u := range p.users {
		for b := range activityBlocks {
			if u.in[b] {
				active[b]++
			}
			if b > 0 && u.in[b] && !u.in[b-1] {
				gone[b-1]++
			}
		}
	}
	var left, back [activityBlocks - 1]int
	stay := p.s.Monthly - active[0]
	for b := range left {
		scale := math.Pow(monthShrink, float64(b))
		left[b], back[b] = max(0, scaled(p.s.Churned, scale)-gone[b]), scaled(p.s.Returned, scale)
		stay -= back[b]
	}
	next := 0
	take := func(n int, in func(b int) bool, spread func(i int, a *activePerson)) error {
		if n < 0 || next+n > len(longer) {
			return fmt.Errorf("%d people to choose and %d older accounts left", n, len(longer)-next)
		}
		for i, a := range longer[next : next+n] {
			a.joined, a.last = older, activityToday
			spread(i, &a)
			u := activeUser{activePerson: a, habit: regular}
			for b := range activityBlocks {
				u.in[b] = in(b)
			}
			p.users = append(p.users, u)
		}
		next += n
		return nil
	}
	if err := take(stay, func(int) bool { return true }, func(int, *activePerson) {}); err != nil {
		return err
	}
	for b := range left {
		// They leave and come back through the month, not all as it turns.
		if err := take(left[b], func(i int) bool { return i > b }, func(i int, a *activePerson) { a.last = (b+1)*blockDays + i*7%blockDays }); err != nil {
			return err
		}
		if err := take(back[b], func(i int) bool { return i <= b }, func(i int, a *activePerson) { a.joined, a.back = b*blockDays+i*7%blockDays, true }); err != nil {
			return err
		}
	}
	return p.chooseHabits(p.users[p.recents : p.recents+stay])
}

// chooseHabits spreads the habits among those who stay so the last two weeks hold the sample's people.
func (p *activityPlan) chooseHabits(stay []activeUser) error {
	come, lapse := p.s.Weekly, p.s.Lapsed
	for i := range p.users {
		if i >= p.recents && i < p.recents+len(stay) {
			continue
		}
		switch u := &p.users[i]; {
		case u.about(i, 0, 0):
			come--
		case u.about(i, 0, 1):
			lapse--
		}
	}
	rare := len(stay) - come - lapse
	freshOnes := come / 11
	rest := rare*daysAWeek/(blockDays-quietFrom) + come/28
	if min(lapse, rare, come-freshOnes-rest) < 0 {
		return fmt.Errorf("%d people stay: %d every week, %d lapsing and %d now and then don't fit", len(stay), come, lapse, rare)
	}
	deal := newDealer([]string{string(regular), string(resting), string(occasional), string(lapsing), string(fresh)},
		[]int{come - freshOnes - rest, rest, rare, lapse, freshOnes})
	for i := range stay {
		stay[i].habit = habit(deal.next())
	}
	return nil
}

// about is whether user i comes at all in week w of block b.
func (u *activeUser) about(i, b, w int) bool {
	from, to := b*blockDays+blockWeeks[w][0], b*blockDays+blockWeeks[w][1]
	if !u.in[b] || u.joined < from || u.last >= to {
		return false
	}
	switch u.habit {
	case resting:
		return w < 2
	case lapsing:
		return w != 0
	case fresh:
		return w != 1
	case occasional:
		d := b*blockDays + occasionalDay(i)
		return d >= from && d < to
	default:
		return true
	}
}

// occasionalDay is the day of each month an occasional person comes, so any 30 days hold one of them.
func occasionalDay(i int) int { return quietFrom + i*7%(blockDays-quietFrom) }

// fillWeek gives everyone about in a week their days, filling each day to its share.
func (p *activityPlan) fillWeek(b, w int) error {
	from := b*blockDays + blockWeeks[w][0]
	length := blockWeeks[w][1] - blockWeeks[w][0]
	var who []int
	for i := range p.users {
		if p.users[i].about(i, b, w) {
			who = append(who, i)
		}
	}
	if b == 0 && w == 0 {
		if err := p.band(who); err != nil {
			return err
		}
	}
	type visit struct{ user, n int }
	list, total := make([]visit, len(who)), 0
	for k, i := range who {
		u := &p.users[i]
		n := u.week
		if n == 0 {
			n = lapsingDays
		}
		n = max(min((n*length+daysAWeek/2)/daysAWeek, u.open(from, length)), u.ends(from, length))
		if u.habit == occasional {
			n = 1
		}
		list[k], total = visit{i, n}, total+n
	}
	left := scaledTo(dayWeights[:length], total)
	if b == 0 && w == 0 {
		left = append([]int{p.s.Daily}, scaledTo(dayWeights[1:length], total-p.s.Daily)...)
	}
	// Those with the least choice of days go first.
	choice := func(v visit) int { return p.users[v.user].open(from, length) - v.n }
	sort.SliceStable(list, func(x, y int) bool {
		if cx, cy := choice(list[x]), choice(list[y]); cx != cy {
			return cx < cy
		}
		return list[x].n > list[y].n
	})
	for _, v := range list {
		u := &p.users[v.user]
		order := make([]int, 0, length)
		for d := range length {
			if u.joined >= from+d && u.last <= from+d {
				order = append(order, d)
			}
		}
		must := func(d int) bool {
			return u.joined == from+d || u.last == from+d || u.habit == occasional && b*blockDays+occasionalDay(v.user) == from+d
		}
		sort.SliceStable(order, func(x, y int) bool {
			if must(order[x]) != must(order[y]) {
				return must(order[x])
			}
			return left[order[x]] > left[order[y]]
		})
		for _, d := range order[:v.n] {
			left[d]--
			u.days = append(u.days, activeDay{day: from + d})
		}
	}
	return nil
}

// open is how many days of a week a person was on Maple at all.
func (u *activeUser) open(from, length int) int {
	return min(u.joined, from+length-1) - max(u.last, from) + 1
}

// ends is how many days of a week a person must have come on: the day they joined and the last day they came.
func (u *activeUser) ends(from, length int) int {
	n := 0
	if u.joined < from+length {
		n++
	}
	if u.last >= from && u.last != u.joined {
		n++
	}
	return n
}

// band decides how many days each of the last week's people came, to the sample's bands and total.
func (p *activityPlan) band(who []int) error {
	bands, total := p.s.Bands, p.s.PersonDays
	var rest []int
	for _, i := range who {
		u := &p.users[i]
		if i >= p.recents && u.open(0, daysAWeek) == daysAWeek {
			rest = append(rest, i)
			continue
		}
		if u.week == 0 {
			u.week = lapsingDays
		}
		n := max(min(u.week, u.open(0, daysAWeek)), u.ends(0, daysAWeek))
		bands[bandOf(n)]--
		total -= n
	}
	if min(bands[0], bands[1], bands[2]) < 0 {
		return fmt.Errorf("new people fill more than a band of the week: %v left", bands)
	}
	most, least := [3]int{2, 4, 7}, [3]int{1, 3, 5}
	over, room := -total, 0
	for b, n := range bands {
		over += n * most[b]
		room += n * (most[b] - least[b])
	}
	if over < 0 || over > room {
		return fmt.Errorf("%d days for bands %v of the week don't fit", total, bands)
	}
	deal, unit := newDealer([]string{"0", "1", "2"}, bands[:]), 0
	for _, i := range rest {
		b := int(deal.next()[0] - '0')
		n := most[b]
		for range most[b] - least[b] {
			if evenly(unit, over, room) {
				n--
			}
			unit++
		}
		p.users[i].week = n
	}
	return nil
}

func bandOf(days int) int {
	switch {
	case days <= 2:
		return 0
	case days <= 4:
		return 1
	default:
		return 2
	}
}

// fillToday is a day like the last one, so the figures hold for the day after the sample is stored.
func (p *activityPlan) fillToday() {
	var pool []int
	for i := range p.users {
		u := &p.users[i]
		switch {
		case u.joined == activityToday:
			u.days = append(u.days, activeDay{day: activityToday})
		case u.last == activityToday && u.about(i, 0, 0):
			pool = append(pool, i)
		}
	}
	for k, i := range pool {
		if evenly(k, p.s.Daily, len(pool)) {
			p.users[i].days = append(p.users[i].days, activeDay{day: activityToday})
		}
	}
}
