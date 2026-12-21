package main

// What Users & Growth › Retention's sample asks of the people in the activity plan: how many of the schools' people
// came back from one term to the next, where those who left had got to, and who paid after their free month.

import (
	"cmp"
	"fmt"
	"math"
	"slices"
)

const (
	// lostFrom is how many days ago the last day of someone the page's last 30 days lost was, at the latest.
	lostFrom = blockDays
	// freeDays is a free month, and judgedDays that and the fortnight after it.
	freeDays   = 30
	judgedDays = 45
	// paidDays is how long ago people joined whose first payment the sample holds: enough for 90 days beside the 90
	// before them.
	paidDays = 270
	// firstPaid is how soon after joining anyone pays.
	firstPaid = 3
)

type leaveReason struct {
	Key   string `json:"key"`
	Count int    `json:"count"`
}

type trialShares struct {
	// First and Last are the shares who paid of those who signed up on the first and last of the page's 30 days, and
	// Before of those who did earlier.
	First  float64 `json:"first"`
	Last   float64 `json:"last"`
	Before float64 `json:"before"`
	// InMonth is how many of the payers paid before their free month ended.
	InMonth float64 `json:"inMonth"`
}

func (u activeUser) cameWithin(from, to int) bool {
	return slices.ContainsFunc(u.days, func(d activeDay) bool { return d.day >= from && d.day <= to })
}

// settleTerm makes want the share of the schools' people active from first to last days ago who came again after last,
// by giving some of them the days of people outside the schools and those people theirs.
func settleTerm(users []activeUser, first, last int, want float64) error {
	var members, returned int
	var swap [2][2][]int
	for i, u := range users {
		if !u.cameWithin(last, first) {
			continue
		}
		back := u.cameWithin(activityToday, last-1)
		if u.school {
			members++
			if back {
				returned++
			}
		}
		if u.bulk && u.joined == older {
			swap[index(u.school)][index(back)] = append(swap[index(u.school)][index(back)], i)
		}
	}
	extra := returned - int(math.Round(want*float64(members)))
	from, to := swap[1][index(extra > 0)], swap[0][index(extra <= 0)]
	n := max(extra, -extra)
	if n > min(len(from), len(to)) {
		return fmt.Errorf("%d of the schools' %d people should change places with others and %d can", n, members, min(len(from), len(to)))
	}
	for k := range n {
		a, b := &users[from[k*len(from)/n]], &users[to[k*len(to)/n]]
		a.activePerson, b.activePerson = b.activePerson, a.activePerson
		a.joined, b.joined, a.last, b.last = b.joined, a.joined, b.last, a.last
	}
	return nil
}

func index(yes bool) int {
	if yes {
		return 1
	}
	return 0
}

// whyLeft says where everyone the last 30 days lost had got to, as many at each point as the sample says, and those of
// the months before in proportion; the rest joined a class and nothing says why they left. Only a made-up learner can
// have an unfinished payment or assignment.
func whyLeft(users []activeUser, learners map[int64]bool, reasons []leaveReason) (map[int64]string, error) {
	months := make([][]leaver, activityBlocks)
	for _, u := range users {
		if len(u.days) == 0 || u.days[0].day < lostFrom || u.days[0].day >= recentDays {
			continue
		}
		live := slices.ContainsFunc(u.days, func(d activeDay) bool { return d.visits[liveProduct] > 0 })
		b := u.days[0].day / blockDays
		months[b] = append(months[b], leaver{u.id, live, learners[u.id], u.bulk})
	}
	out := map[int64]string{}
	lately := max(1, len(months[1]))
	for b, lost := range months[1:] {
		counts, rest := map[string]int{}, len(lost)
		for _, r := range reasons {
			counts[r.Key] = r.Count * len(lost) / lately
			rest -= counts[r.Key]
		}
		counts[""] = rest
		if err := giveReasons(lost, counts, out); err != nil && b == 0 {
			return nil, err
		}
	}
	return out, nil
}

// leaver is someone who left: whether they were ever in a live class, are a learner and were made up.
type leaver struct {
	id                  int64
	live, learner, bulk bool
}

// giveReasons adds to out where each of the people lost had got to, need of each. It says if some of them fit nowhere.
func giveReasons(lost []leaver, need map[string]int, out map[int64]string) error {
	stuck := 0
	// Those with the fewest points they can have left at go first.
	choice := func(l leaver) int { return index(l.bulk) + index(l.learner) }
	slices.SortStableFunc(lost, func(a, b leaver) int { return cmp.Compare(choice(a), choice(b)) })
	for _, l := range lost {
		options := []string{map[bool]string{true: "", false: "class"}[l.live]}
		if l.bulk {
			options = append(options, "access")
		}
		if l.learner {
			options = append(options, "assignment", "checkout")
		}
		placed := false
		for _, key := range options {
			if need[key] > 0 {
				need[key]--
				out[l.id], placed = key, true
				break
			}
		}
		if !placed {
			stuck++
		}
	}
	if stuck > 0 {
		return fmt.Errorf("%d people left, and the sample's reasons have no room for %d of them: %v", len(lost), stuck, need)
	}
	return nil
}

// trialPerson is someone who had a free month: when they joined, how many days they stayed, and whether their payment
// never went through.
type trialPerson struct {
	id           int64
	joined, stay int
	failed       bool
}

// planPayments is how many days after joining each person first paid, for those who did. Of the people of one day,
// those who stayed longest pay.
func planPayments(people []trialPerson, s trialShares) map[int64]int {
	days := map[int][]trialPerson{}
	for _, p := range people {
		if p.joined < paidDays {
			days[p.joined] = append(days[p.joined], p)
		}
	}
	out, owed, late, paid := map[int64]int{}, 0.0, 0, 0
	for joined := paidDays - 1; joined >= 0; joined-- {
		list := days[joined]
		slices.SortStableFunc(list, func(a, b trialPerson) int {
			return cmp.Or(index(a.failed)-index(b.failed), cmp.Compare(b.stay, a.stay))
		})
		share := s.Before
		if ago := joined - judgedDays; ago < blockDays {
			share = s.Last + (s.First-s.Last)*float64(max(ago, 0))/(blockDays-1)
		}
		owed += share * float64(len(list))
		n := int(math.Round(owed))
		owed -= float64(n)
		for _, p := range list[:min(n, len(list))] {
			if p.failed || p.stay < 1 {
				continue
			}
			paid++
			after := firstPaid + int(p.id*13%(freeDays-firstPaid))
			if lateOnes := int(math.Round(float64(paid) * (1 - s.InMonth))); late < lateOnes && p.stay > freeDays {
				late++
				after = freeDays + 1 + int(p.id*13%(judgedDays-freeDays-1))
			}
			if after = min(after, p.stay); after <= joined {
				out[p.id] = after
			}
		}
	}
	return out
}
