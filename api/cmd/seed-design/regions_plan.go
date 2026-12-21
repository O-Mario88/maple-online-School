package main

// What Users & Growth › Regions' sample asks of the accounts User Management's seeder makes up: how many of each
// country's learners have confirmed their address, and which of its teachers Maple has verified.

import (
	"fmt"
	"slices"
)

const (
	studentRole = "student"
	teacherRole = "teacher"
	parentRole  = "parent"
)

type regionMarket struct {
	Code     string `json:"code"`
	Learners int    `json:"learners"`
	Teachers int    `json:"teachers"`
	Schools  int    `json:"schools"`
	// Opened is how many of the schools joined in the last month.
	Opened     int     `json:"opened"`
	Conversion float64 `json:"conversion"`
	MRR        int     `json:"mrr"`
}

// settleLearners gives each country its confirmed learners. A learner who never confirmed, or one a country has too
// many of, changes places with a confirmed parent, so how many there are of each role, in each country and with a
// confirmed address all stay. Only those who joined before settled change: the newcomers' roles are counted by month.
func settleLearners(list []bulkAccount, settled int, want map[string]int) error {
	have, parents := map[string]int{}, map[string][]int{}
	for _, a := range list {
		if a.role == studentRole && a.verifiedAt != nil {
			have[a.country]++
		}
	}
	// Those too many must change places, so they go before those who never confirmed.
	var over, never []int
	for i, a := range list[:settled] {
		confirmed := a.verifiedAt != nil
		switch {
		case a.role == studentRole && !confirmed:
			never = append(never, i)
		case a.role == studentRole && have[a.country] > want[a.country]:
			over = append(over, i)
			have[a.country]--
		case a.role == parentRole && confirmed:
			parents[a.country] = append(parents[a.country], i)
		}
	}
	spare := slices.Concat(over, never)
	countries := make([]string, 0, len(want))
	for c := range want {
		countries = append(countries, c)
	}
	slices.Sort(countries)
	for _, c := range countries {
		need := want[c] - have[c]
		if need < 0 || need > min(len(spare), len(parents[c])) {
			return fmt.Errorf("%s needs %d more confirmed learners; %d learners can change places with its %d parents", c, need, len(spare), len(parents[c]))
		}
		for k := range need {
			// Evenly through the years, so no month's parents all become learners.
			p, s := parents[c][k*len(parents[c])/need], spare[k]
			list[p].role, list[s].role = list[s].role, list[p].role
		}
		spare = spare[need:]
	}
	if len(spare) > len(never) {
		return fmt.Errorf("%d confirmed learners too many", len(spare)-len(never))
	}
	return nil
}

// verifyTeachers marks each country's first teachers as those Maple has verified.
func verifyTeachers(list []bulkAccount, want map[string]int) error {
	left := map[string]int{}
	for c, n := range want {
		left[c] = n
	}
	for i := range list {
		a := &list[i]
		if a.role != teacherRole || a.verifiedAt == nil || left[a.country] <= 0 {
			continue
		}
		at := *a.verifiedAt
		a.teaches = &at
		left[a.country]--
	}
	for c, n := range left {
		if n != 0 {
			return fmt.Errorf("%s has %d too few teachers to verify", c, n)
		}
	}
	return nil
}
