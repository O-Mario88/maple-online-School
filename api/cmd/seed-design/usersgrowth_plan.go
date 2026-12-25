package main

// The accounts and sign-up visits User Management's sample stands for, worked out before anything is stored: how many
// more Maple needs beside the people the other samples store, where and when they joined, and how each visit went.

import (
	"crypto/md5"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"
)

const (
	growthWindow = 30
	// growthSpan is how much of a window its people are spread over, so the figures hold for a day or so after seeding.
	growthSpan = 27 * 24 * time.Hour
	// joinedSpan is how much of a window its new accounts are spread over: all but the last day and a half, for the
	// same reason.
	joinedSpan = 57 * 12 * time.Hour
	// beforeSpare keeps the month before's first accounts inside it for a day after seeding.
	beforeSpare  = 26 * time.Hour
	oldestJoined = 1_100
	// joinsSpread is over how many days the people the other pages' samples stored joined.
	joinsSpread = 21
	// settledFrom is how many days ago the last account that never confirmed its address joined, after Engagement's
	// plan begins to follow newcomers.
	settledFrom = recentDays + 2
	// monthsBefore are the 30-day months between the page's two windows and settledFrom, each smaller than the next.
	monthsBefore = 4
	joinsShrink  = 0.94
)

type roleCount struct {
	Role  string `json:"role"`
	Count int    `json:"count"`
}

type growthShare struct {
	Key   string `json:"key"`
	Count int    `json:"count"`
}

type growthStage struct {
	Key   string      `json:"key"`
	Count int         `json:"count"`
	Roles []roleCount `json:"roles"`
}

type growthCountry struct {
	Code   string `json:"code"`
	Users  int    `json:"users"`
	Joined int    `json:"joined"`
	Before int    `json:"before"`
}

// accountAges are a country's accounts: all of them, those of the last window and those of the one before.
type accountAges struct{ total, joined, before int }

// recordedAccounts are the accounts the other samples store. old ones joined before the window.
type recordedAccounts struct {
	roles                      map[string]int
	country                    map[string]accountAges
	old, verified, verifiedOld int
	// today is how many joined since the day began.
	today int
	// learners are each country's with a confirmed address, and teachers those Maple has verified.
	learners, teachers map[string]int
}

type bulkAccount struct {
	country, role, name string
	joined              time.Time
	verifiedAt          *time.Time
	lastLogin           *time.Time
	// teaches is when Maple verified a teacher.
	teaches *time.Time
}

// dealer hands out keys so each comes up evenly through the deal and exactly as often as it should.
type dealer struct {
	keys        []string
	left, given []int
	total, n    int
}

func newDealer(keys []string, counts []int) *dealer {
	d := &dealer{keys: keys, left: counts, given: make([]int, len(keys))}
	for _, c := range counts {
		d.total += c
	}
	return d
}

func (d *dealer) next() string {
	d.n++
	best, most := 0, math.Inf(-1)
	for i, c := range d.left {
		owed := float64(c)*float64(d.n)/float64(d.total) - float64(d.given[i])
		if d.given[i] < c && owed > most {
			best, most = i, owed
		}
	}
	d.given[best]++
	return d.keys[best]
}

// evenly is whether item i of total is one of the picked, spread evenly through them.
func evenly(i, picked, total int) bool { return total > 0 && (i+1)*picked/total > i*picked/total }

// planAccounts makes the accounts the sample's counts still need. now is when the last of them joined and midnight
// when the day began. The page counts 30 days up to now and Retention 30 full days before today, so as many as joined
// today joined earlier on the day a month ago that only Retention's reach: both then count the same newcomers.
func planAccounts(s usersGrowthSample, markets []regionMarket, rec recordedAccounts, now, midnight time.Time) ([]bulkAccount, error) {
	keys, counts, err := bulkRoles(s, rec)
	if err != nil {
		return nil, err
	}
	var list []bulkAccount
	total, old, today := 0, 0, rec.today
	befores := make([]int, len(s.Countries))
	for k, c := range s.Countries {
		r := rec.country[c.Code]
		joined, before := c.Joined-r.joined, c.Before-r.before
		older := c.Users - r.total - joined - before
		if min(joined, before, older) < 0 {
			return nil, fmt.Errorf("%s holds more accounts (%+v) than the sample's %+v", c.Code, r, c)
		}
		total, old, befores[k] = total+c.Users, old+c.Users-c.Joined, before
		for i := range joined {
			at := now.Add(-time.Hour - share(i, joined, joinedSpan))
			if !at.Before(midnight) {
				today++
			}
			list = append(list, bulkAccount{country: c.Code, joined: at})
		}
		for _, joined := range olderJoins(older, c.Before, now) {
			list = append(list, bulkAccount{country: c.Code, joined: joined})
		}
	}
	early, monthAgo := max(0, now.Sub(midnight)), now.AddDate(0, 0, -growthWindow)
	if early == 0 {
		today = 0
	}
	for k, first := range scaledTo(befores, today) {
		if first > befores[k] {
			return nil, fmt.Errorf("%d joined today, more than the month before holds", today)
		}
		for i := range befores[k] {
			at := monthAgo.Add(-share(i, first, early))
			if i >= first {
				at = monthAgo.Add(-early - share(i-first, befores[k]-first, growthWindow*24*time.Hour-early-beforeSpare))
			}
			list = append(list, bulkAccount{country: s.Countries[k].Code, joined: at})
		}
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].joined.Before(list[j].joined) })
	deal := newDealer(keys, counts)
	if deal.total != len(list) {
		return nil, fmt.Errorf("the sample's roles leave %d accounts and its countries %d", deal.total, len(list))
	}
	for i := range list {
		list[i].role, list[i].name = deal.next(), personName(list[i].country, i)
	}
	if err := verify(list, s, rec, total, old, now); err != nil {
		return nil, err
	}
	if len(markets) == 0 {
		return list, nil
	}
	settled := sort.Search(len(list), func(i int) bool { return !list[i].joined.Before(now.AddDate(0, 0, -settledFrom)) })
	if err := settleLearners(list, settled, wantedOf(markets, func(m regionMarket) int { return m.Learners }, rec.learners)); err != nil {
		return nil, err
	}
	return list, verifyTeachers(list, wantedOf(markets, func(m regionMarket) int { return m.Teachers }, rec.teachers))
}

// olderJoins are when a country's accounts from before the page's windows joined: a little fewer each month back, and
// the rest evenly over the years before.
func olderJoins(older, before int, now time.Time) []time.Time {
	list := make([]time.Time, 0, older)
	from := now.AddDate(0, 0, -2*growthWindow-1)
	for m := range monthsBefore {
		n := min(scaled(before, math.Pow(joinsShrink, float64(m+1))), older-len(list))
		for i := range n {
			list = append(list, from.AddDate(0, 0, -m*growthWindow).Add(-share(i, n, growthWindow*24*time.Hour)))
		}
	}
	rest, settled := older-len(list), now.AddDate(0, 0, -settledFrom)
	for i := range rest {
		list = append(list, settled.Add(-share(i, rest, (oldestJoined-settledFrom)*24*time.Hour)))
	}
	return list
}

func share(i, n int, span time.Duration) time.Duration {
	return time.Duration((float64(i) + 0.5) / float64(n) * float64(span))
}

// bulkRoles are the accounts still needed of each role. The page's Admins are schools' and Maple's; the new ones are
// schools'.
func bulkRoles(s usersGrowthSample, rec recordedAccounts) ([]string, []int, error) {
	var keys []string
	var counts []int
	for _, r := range s.Summary.Roles {
		key, have := r.Role, rec.roles[r.Role]
		if key == "admin" {
			key, have = "institution", have+rec.roles["institution"]
		}
		if r.Count < have {
			return nil, nil, fmt.Errorf("the records hold %d %ss, more than the sample's %d", have, key, r.Count)
		}
		keys, counts = append(keys, key), append(counts, r.Count-have)
	}
	return keys, counts, nil
}

// verify gives the accounts their confirmed addresses, so the share confirmed now and before the window are the
// sample's. Everyone who joined since settledFrom confirmed theirs. list is in the order they joined.
func verify(list []bulkAccount, s usersGrowthSample, rec recordedAccounts, total, old int, now time.Time) error {
	joinedBefore := func(at time.Time) int {
		return sort.Search(len(list), func(i int) bool { return !list[i].joined.Before(at) })
	}
	settled, oldBulk := joinedBefore(now.AddDate(0, 0, -settledFrom)), joinedBefore(now.AddDate(0, 0, -growthWindow))
	then := int(math.Round(s.Evidence.VerifiedBefore*float64(old))) - rec.verifiedOld - (oldBulk - settled)
	since := int(math.Round(s.Evidence.VerifiedNow*float64(total))) - rec.verified - then - (len(list) - settled)
	if min(then, since) < 0 || then+since > settled {
		return fmt.Errorf("%d confirmed before and %d since don't fit in %d accounts", then, since, settled)
	}
	late := 0
	for i := range list {
		a, at := &list[i], list[i].joined.Add(10*time.Minute)
		switch {
		case i >= settled, evenly(i, then, settled):
		case late < since:
			at = now.Add(-time.Hour - share(late, since, growthSpan))
			late++
		default:
			continue
		}
		seen := now.Add(-time.Hour - time.Duration(math.Pow(float64(i*7919%997)/997, 2)*45*24*float64(time.Hour)))
		if seen.Before(at) {
			seen = at
		}
		a.verifiedAt, a.lastLogin = &at, &seen
	}
	if late != since {
		return fmt.Errorf("only %d of %d late confirmations placed", late, since)
	}
	return nil
}

var (
	eastFirst   = strings.Fields("Achieng Akello Amina Brenda Charles Daniel Esther Faith Gloria Hassan Irene Joel Kevin Lydia Moses Nancy Otieno Patience Robert Stella Timothy Violet Wanjiru Yusuf Zainab")
	westFirst   = strings.Fields("Abena Adaeze Akosua Bola Chidi Efua Emeka Funmi Ifeoma Kofi Kwame Ngozi Obinna Segun Tunde Uche Yaw Yemi")
	southFirst  = strings.Fields("Anele Bongani Dineo Kagiso Lerato Mpho Naledi Palesa Sipho Tebogo Thabo Zanele")
	growthNames = map[string][2][]string{
		"KE": {eastFirst, strings.Fields("Kamau Kiprotich Kiptoo Mutua Mwangi Njoroge Ochieng Odhiambo Omondi Wafula Wambui")},
		"NG": {westFirst, strings.Fields("Adeyemi Balogun Danjuma Eze Ibrahim Nwosu Obi Okafor Okonkwo Olawale")},
		"UG": {eastFirst, strings.Fields("Byaruhanga Kato Kizza Lubega Mugisha Nakato Namukasa Okello Opio Ssemakula Tumusiime")},
		"TZ": {eastFirst, strings.Fields("Juma Kimaro Komba Lyimo Massawe Mushi Mwakyusa Ngowi Nyerere Shayo")},
		"ZA": {southFirst, strings.Fields("Botha Dlamini Khumalo Mahlangu Mokoena Naidoo Ndlovu Nkosi Pillay Zulu")},
		"RW": {eastFirst, strings.Fields("Habimana Iradukunda Mukamana Niyonzima Nshimiyimana Uwase Uwimana")},
		"GH": {westFirst, strings.Fields("Addo Agyeman Asante Boateng Mensah Osei Owusu Sarpong")},
		"GB": {append(append([]string{}, eastFirst...), westFirst...), strings.Fields("Addo Kamau Mensah Mukasa Obi Okello Omondi Osei")},
	}
)

// personName makes a name for a made-up account from its country's.
func personName(country string, i int) string {
	n, ok := growthNames[country]
	if !ok {
		n = growthNames["UG"]
	}
	return n[0][i%len(n[0])] + " " + n[1][(i/len(n[0])+i)%len(n[1])]
}

// maxNameTries bounds the search for a free name: more than any country's first names times its surnames.
const maxNameTries = 1000

// avoidNames gives each made-up account whose name a stored person already has the country's next free name, so a
// search for a sample person finds them and not their namesakes (audit D-12). The plan it is given is unchanged.
func avoidNames(list []bulkAccount, taken map[string]bool) []bulkAccount {
	out := make([]bulkAccount, len(list))
	for i, a := range list {
		// Every first name with every surname is tried once at most.
		for k := 1; taken[a.name] && k <= maxNameTries; k++ {
			a.name = personName(a.country, i+k)
		}
		out[i] = a
	}
	return out
}

type visit struct {
	id                                       [16]byte
	source, role, step                       string
	visited                                  time.Time
	started, completed, activated, steppedAt *time.Time
	stops                                    []string
}

// planVisits makes the visits of one window, the sample's counts times scale. Those who left did so at a step: a
// learner's guardian, code or class first, everyone else before confirming their address. Those who finished paused at
// the email as often as the sample's count still asks.
func planVisits(s usersGrowthSample, to time.Time, span time.Duration, scale float64) ([]visit, error) {
	f := s.Summary.Funnel
	if len(f) != 4 {
		return nil, fmt.Errorf("the sample funnel has %d stages, not 4", len(f))
	}
	at := func(stage, role int) int { return scaled(f[stage].Roles[role].Count, scale) }
	stops, channelKeys, channels := map[string]int{}, []string{}, []int{}
	for _, x := range s.Summary.Stops {
		stops[x.Key] = scaled(x.Count, scale)
	}
	for _, x := range s.Summary.Channels {
		channelKeys, channels = append(channelKeys, x.Key), append(channels, x.Count)
	}
	var list []visit
	for r, role := range f[0].Roles {
		visited, started, completed, activated := at(0, r), at(1, r), at(2, r), at(3, r)
		if visited < started || started < completed || completed < activated {
			return nil, fmt.Errorf("the sample funnel grows for a %s: %d, %d, %d, %d", role.Role, visited, started, completed, activated)
		}
		for i := range visited {
			v := visit{role: role.Role, visited: to.Add(-2*time.Hour - share(i, visited, span))}
			if evenly(i, started, visited) {
				v.started = after(v.visited, 2*time.Minute)
			}
			list = append(list, v)
		}
		progress(list[len(list)-visited:], completed, activated, started)
	}
	finished := 0
	for i := range list {
		v := &list[i]
		if v.started == nil || v.completed != nil {
			if v.completed != nil {
				finished++
			}
			continue
		}
		v.step, v.steppedAt = "email_verification", after(v.visited, 6*time.Minute)
		for _, step := range []string{"guardian_consent", "claim_code", "class_choice"} {
			if v.role == "student" && stops[step] > 0 {
				v.step = step
				break
			}
		}
		stops[v.step]--
	}
	paused, k, came := max(0, stops["email_verification"]), 0, newDealer(channelKeys, scaledTo(channels, finished))
	left := newDealer(channelKeys, scaledTo(channels, len(list)-finished))
	for i := range list {
		v := &list[i]
		v.id = md5.Sum(fmt.Appendf(nil, "maple design visit %d %d", to.Unix(), i))
		if v.completed == nil {
			v.source = left.next()
			continue
		}
		v.source = came.next()
		if evenly(k, paused, finished) {
			v.stops = []string{"email_verification"}
		}
		k++
	}
	return list, nil
}

// progress finishes and activates that many of the visits that began.
func progress(list []visit, completed, activated, started int) {
	begun, done := 0, 0
	for i := range list {
		if list[i].started == nil {
			continue
		}
		if evenly(begun, completed, started) {
			list[i].completed = after(list[i].visited, 45*time.Minute)
			if evenly(done, activated, completed) {
				list[i].activated = after(list[i].visited, 70*time.Minute)
			}
			done++
		}
		begun++
	}
}

func after(t time.Time, d time.Duration) *time.Time {
	at := t.Add(d)
	return &at
}

func scaled(n int, by float64) int { return int(math.Round(float64(n) * by)) }

// scaledTo keeps the counts' proportions over another total; what rounding leaves goes to the first.
func scaledTo(counts []int, total int) []int {
	sum := 0
	for _, c := range counts {
		sum += c
	}
	out, left := make([]int, len(counts)), total
	for i, c := range counts {
		out[i] = c * total / max(1, sum)
		left -= out[i]
	}
	if len(out) > 0 {
		out[0] += left
	}
	return out
}
