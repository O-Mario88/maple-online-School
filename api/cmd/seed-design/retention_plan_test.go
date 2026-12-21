package main

import (
	"math"
	"slices"
	"sync"
	"testing"
)

func schoolCurve() []keptShare {
	return []keptShare{{0, 1}, {1, .83}, {7, .61}, {14, .52}, {30, .44}, {60, .36}, {90, .3}, {180, .24}, {400, .15}}
}

// joiners are the plan's people, one newcomer in twelve a school's and everyone made up. Each test gets its own.
func joiners(t *testing.T) []activeUser {
	t.Helper()
	users, err := plannedOnce()
	if err != nil {
		t.Fatal(err)
	}
	return slices.Clone(users)
}

var plannedOnce = sync.OnceValues(func() ([]activeUser, error) {
	recent, longer := activityPeople()
	for i := range recent {
		recent[i].school, recent[i].bulk = i%12 == 0, true
	}
	for i := range longer {
		longer[i].school, longer[i].bulk = i%20 == 0, true
	}
	s := fullActivity()
	s.SchoolKept = schoolCurve()
	return planActivity(s, recent, longer)
})

func TestNewcomersStayAsTheSampleSays(t *testing.T) {
	users := joiners(t)
	kept := func(mark int, in func(activeUser) bool) float64 {
		n, stayed := 0, 0
		for _, u := range users {
			// A day is judged once it is a week old, and the page's 30 days are those judged in them.
			if seen := u.joined - mark - 6; seen < 0 || seen >= blockDays || u.back || !in(u) {
				continue
			}
			n++
			if u.joined-max(u.days[0].day, 0) >= mark {
				stayed++
			}
		}
		return float64(stayed) / float64(n)
	}
	for _, x := range []struct {
		mark                int
		all, school, others float64
	}{{1, .78, .83, .77}, {7, .55, .61, .545}, {30, .38, .44, .375}, {90, .26, .3, .256}} {
		for name, y := range map[string]struct {
			want float64
			in   func(activeUser) bool
		}{"everyone": {x.all, func(activeUser) bool { return true }}, "schools": {x.school, func(u activeUser) bool { return u.school }},
			"others": {x.others, func(u activeUser) bool { return !u.school }}} {
			if got := kept(x.mark, y.in); math.Abs(got-y.want) > 0.012 {
				t.Errorf("%s on day %d: %.3f, want %.3f", name, x.mark, got, y.want)
			}
		}
	}
}

func TestSchoolsPeopleComeBackAsTheSampleSays(t *testing.T) {
	for _, want := range []float64{.86, .8} {
		users := joiners(t)
		if err := settleTerm(users, 170, 81, want); err != nil {
			t.Fatal(err)
		}
		ids := map[int64]bool{}
		n, back := 0, 0
		for _, u := range users {
			if ids[u.id] {
				t.Fatalf("%d is there twice", u.id)
			}
			ids[u.id] = true
			if u.school && u.cameWithin(81, 170) {
				n++
				back += index(u.cameWithin(activityToday, 80))
			}
		}
		if got := float64(back) / float64(n); math.Abs(got-want) > 0.001 {
			t.Errorf("%.3f of %d came back, want %.2f", got, n, want)
		}
	}
}

func TestEveryoneWhoLeftStoppedSomewhere(t *testing.T) {
	users := joiners(t)
	learners := map[int64]bool{}
	for _, u := range users {
		learners[u.id] = u.id%4 != 0
	}
	reasons := []leaveReason{{"class", 1_125}, {"assignment", 795}, {"checkout", 563}, {"access", 298}}
	why, err := whyLeft(users, learners, reasons)
	if err != nil {
		t.Fatal(err)
	}
	counts, lost := map[string]int{}, 0
	for _, u := range users {
		if u.days[0].day < 30 || u.days[0].day > 59 {
			continue
		}
		lost++
		key, ok := why[u.id]
		counts[key]++
		live := false
		for _, d := range u.days {
			live = live || d.visits[liveProduct] > 0
		}
		if !ok || key == "class" && live || key == "" && !live || (key == "checkout" || key == "assignment") && !learners[u.id] {
			t.Fatalf("%d left at %q (known %v), in class %v", u.id, key, ok, live)
		}
	}
	if lost != fullActivity().Churned || len(why) < lost {
		t.Errorf("%d left and %d have a reason", lost, len(why))
	}
	for _, r := range reasons {
		if counts[r.Key] != r.Count {
			t.Errorf("%s: %d, want %d", r.Key, counts[r.Key], r.Count)
		}
	}
	if _, err := whyLeft(users, nil, reasons); err == nil {
		t.Error("only learners can leave work unfinished")
	}
}

func TestFreeMonthsArePaidForAsTheSampleSays(t *testing.T) {
	var people []trialPerson
	for i := range 270 * 100 {
		people = append(people, trialPerson{id: int64(i + 1), joined: i % 270, stay: min(i%270, i*37%120), failed: i%50 == 0})
	}
	paid := planPayments(people, trialShares{First: .49, Last: .55, Before: .46, InMonth: 32. / 52})
	share := func(from, to int) float64 {
		n, k := 0, 0
		for _, p := range people {
			if p.joined < from || p.joined >= to {
				continue
			}
			n++
			if after, ok := paid[p.id]; ok {
				k++
				if after < 1 || after > judgedDays || after > p.stay || p.failed {
					t.Fatalf("%+v paid after %d days", p, after)
				}
			}
		}
		return float64(k) / float64(n)
	}
	if now, before := share(45, 75), share(75, 105); math.Abs(now-.52) > 0.003 || math.Abs(before-.46) > 0.003 {
		t.Errorf("%.3f paid, and %.3f before", now, before)
	}
	if first, last := share(74, 75), share(45, 46); math.Abs(first-.49) > 0.011 || math.Abs(last-.55) > 0.011 {
		t.Errorf("from %.2f to %.2f", first, last)
	}
	inMonth, all := 0, 0
	for _, after := range paid {
		all++
		inMonth += index(after <= freeDays)
	}
	if part := float64(inMonth) / float64(all); part < .6 || part > .72 {
		t.Errorf("%.2f of payers paid within the month", part)
	}
}
