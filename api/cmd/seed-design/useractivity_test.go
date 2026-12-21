package main

import (
	"math"
	"slices"
	"testing"
)

func fullActivity() activitySample {
	return activitySample{
		Daily: 24_800, Weekly: 52_400, Monthly: 80_000, Lapsed: 3_345, Bands: [3]int{18_953, 22_855, 10_592}, PersonDays: 193_880, StudyMinutes: 38,
		Churned: 3_310, Returned: 820,
		Kept: []keptShare{{0, 1}, {1, .78}, {7, .55}, {14, .46}, {30, .38}, {60, .31}, {90, .26}, {180, .2}, {400, .12}},
		Products: []productSample{{"reading", 58_400, 26, 4.3, 12}, {"video", 50_100, 34, 3.8, 9}, {"live", 28_900, 42, 2.1, 15},
			{"practice", 46_700, 29, 5.2, 11}, {"squads", 19_600, 27, 2.7, 18}},
	}
}

func activityPeople() (recent, longer []activePerson) {
	id := int64(0)
	for b, n := range []int{4_820, 4_288, 4_000, 3_800, 3_600, 3_400} {
		for i := range n {
			id++
			recent = append(recent, activePerson{id: id, joined: b*blockDays + i*blockDays/n})
		}
	}
	for range 100_000 {
		id++
		longer = append(longer, activePerson{id: id})
	}
	return recent, longer
}

// activeIn is how many different people were active in each length of days ending on each day.
func activeIn(users []activeUser, end, length int) int {
	n := 0
	for _, u := range users {
		if slices.ContainsFunc(u.days, func(d activeDay) bool { return d.day >= end && d.day < end+length }) {
			n++
		}
	}
	return n
}

func TestTheActivityPlanAddsUpToTheSample(t *testing.T) {
	s := fullActivity()
	recent, longer := activityPeople()
	users, err := planActivity(s, recent, longer)
	if err != nil {
		t.Fatal(err)
	}
	for _, x := range []struct {
		name                string
		end, length, wanted int
	}{{"daily", 0, 1, s.Daily}, {"weekly", 0, 7, s.Weekly}, {"monthly", 0, 30, s.Monthly}} {
		if got := activeIn(users, x.end, x.length); got != x.wanted {
			t.Errorf("%s: %d, want %d", x.name, got, x.wanted)
		}
	}
	bands, lapsed, personDays, churned, back := [3]int{}, 0, 0, 0, 0
	studied := map[int]int{}
	var people, visits, minutes [productCount]int
	for _, u := range users {
		n, before, now, was := 0, false, false, false
		var used [productCount]bool
		last := -100
		for _, d := range u.days {
			if d.day == last {
				t.Fatalf("%d has day %d twice", u.id, d.day)
			}
			last = d.day
			if d.day > u.joined || d.day < u.last {
				t.Fatalf("%d joined on %d, left on %d and came on %d", u.id, u.joined, u.last, d.day)
			}
			switch {
			case d.day >= 0 && d.day < 7:
				n++
			case d.day >= 7 && d.day < 14:
				before = true
			}
			now = now || d.day >= 0 && d.day < 30
			was = was || d.day >= 30 && d.day < 60
			if d.day >= 0 && d.day < 30 {
				sum := 0
				for k := range productCount {
					sum += d.minutes[k]
					minutes[k] += d.minutes[k]
					visits[k] += d.visits[k]
					used[k] = used[k] || d.visits[k] > 0
				}
				if sum > 0 {
					studied[sum]++
				}
			}
		}
		for k := range productCount {
			if used[k] {
				people[k]++
			}
		}
		personDays += n
		switch {
		case n > 0:
			bands[bandOf(n)]++
		case before:
			lapsed++
		}
		if was && !now {
			churned++
		}
		if now && !was && u.joined >= 30 {
			back++
		}
	}
	if bands != s.Bands || lapsed != s.Lapsed || personDays != s.PersonDays {
		t.Errorf("the week: %v, %d lapsed, %d days", bands, lapsed, personDays)
	}
	if churned != s.Churned || back != s.Returned {
		t.Errorf("%d left and %d came back", churned, back)
	}
	days, half, median := 0, 0, 0
	for _, n := range studied {
		days += n
	}
	for m := 1; half*2 < days; m++ {
		half, median = half+studied[m], m
	}
	if median != s.StudyMinutes {
		t.Errorf("the usual day's learning is %d minutes of %d days", median, days)
	}
	for k, x := range s.Products {
		often, long := float64(visits[k])/float64(people[k]), float64(minutes[k])/float64(visits[k])
		if people[k] != x.Users || math.Abs(often-x.Visits) > 0.05 || math.Abs(long-float64(x.Minutes)) > 0.5 {
			t.Errorf("%s: %d people came %.2f times for %.1f minutes, want %+v", x.Key, people[k], often, long, x)
		}
	}
	for d := 5; d < 90; d += 5 {
		if month := activeIn(users, d, blockDays); month > s.Monthly || month < s.Monthly*9/10 {
			t.Errorf("%d were active in the 30 days up to day %d", month, d)
		}
	}
}

func TestTheEffortChartsLearnersStudyItsMinutes(t *testing.T) {
	var users []activeUser
	var ids []int64
	for i := range 40 {
		u := activeUser{activePerson: activePerson{id: int64(i + 1)}}
		for d := range 1 + i/4 {
			u.days = append(u.days, activeDay{day: d, minutes: [productCount]int{26, 34}, visits: [productCount]int{1, 1}})
		}
		users = append(users, u)
		if i%2 == 0 {
			ids = append(ids, u.id)
		}
	}
	chart := [][2]int{{160, 14}, {2_850, 93}, {600, 70}, {600, 46}, {2_400, 42}}
	picked, err := matchMinutes(users, ids, chart)
	if err != nil {
		t.Fatal(err)
	}
	found := map[[2]int]bool{}
	for _, u := range users {
		if mastery, ok := picked[u.id]; ok {
			found[[2]int{monthMinutes(u), mastery}] = true
			if u.id%2 == 0 {
				t.Errorf("%d isn't one of the learners", u.id)
			}
		}
	}
	for _, x := range chart {
		if !found[x] {
			t.Errorf("nobody studied %d minutes and mastered %d%%", x[0], x[1])
		}
	}
}
