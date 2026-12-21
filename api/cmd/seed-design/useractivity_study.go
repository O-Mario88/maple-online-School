package main

// How long the people of the activity plan learn on their days, and where: reading, videos, live classes, practice
// and study squads.

import (
	"cmp"
	"fmt"
	"math"
	"slices"
)

const (
	productCount = 5
	// liveProduct is live classes' place among the products.
	liveProduct = 2
	// studyShare is the part of a person's days they learn on; on the others they only look in.
	studyShare = 0.9
	// minuteSteps spread a product's minutes evenly around its usual ones.
	minuteSteps = 9
)

// productStride shuffles people differently for each product.
var productStride = [productCount]float64{0.7548776662, 0.5698402910, 0.8191725134, 0.6710436067, 0.5497004779}

type productSample struct {
	Key     string  `json:"key"`
	Users   int     `json:"users"`
	Minutes int     `json:"minutes"`
	Visits  float64 `json:"visits"`
	Change  float64 `json:"change"`
}

// study gives the people of the days from first up to end their minutes, each product used by as many people, as
// often and for as long as the sample says, and by fewer in each month back.
func (p *activityPlan) study(first, end int, products []productSample, months int) error {
	if len(products) != productCount {
		return fmt.Errorf("the sample has %d products, not %d", len(products), productCount)
	}
	type person struct {
		days []activeDay
		used int
	}
	var people []person
	for i := range p.users {
		d := p.users[i].days
		lo, _ := slices.BinarySearchFunc(d, first, func(x activeDay, day int) int { return x.day - day })
		hi, _ := slices.BinarySearchFunc(d, end, func(x activeDay, day int) int { return x.day - day })
		if hi > lo {
			people = append(people, person{days: d[lo:hi]})
		}
	}
	for k, x := range products {
		users := scaled(x.Users, math.Pow(1+x.Change/100, -float64(months)))
		if users > len(people) {
			return fmt.Errorf("%s has %d people of %d", x.Key, users, len(people))
		}
		order := make([]int, len(people))
		for i := range order {
			order[i] = i
		}
		// People who come often are the likelier to use each part of Maple.
		key := func(i int) float64 {
			return math.Mod(float64(i+1)*productStride[k], 1) - math.Min(float64(len(people[i].days)), 6)/20
		}
		slices.SortFunc(order, func(a, c int) int { return cmp.Compare(key(a), key(c)) })
		order = order[:users]
		slices.Sort(order)
		visits, room, seen, given := scaled(users, x.Visits)-users, 0, 0, 0
		for _, i := range order {
			room += len(people[i].days) - 1
		}
		if visits > room {
			return fmt.Errorf("%s: %d more visits than days", x.Key, visits-room)
		}
		for _, i := range order {
			q := &people[i]
			seen += len(q.days) - 1
			n := 1
			if room > 0 {
				n += seen*visits/room - given
				given = seen * visits / room
			}
			m := min(len(q.days), max(n, int(math.Ceil(studyShare*float64(len(q.days))))))
			for t := range n {
				d := &q.days[((t*m/n+q.used*(m/3+1)+i%m)%m+i%len(q.days))%len(q.days)]
				d.visits[k] = 1
				d.minutes[k] = x.Minutes + ((i+t*4)%minuteSteps-minuteSteps/2)*x.Minutes/(minuteSteps+3)
			}
			q.used++
		}
	}
	return nil
}
