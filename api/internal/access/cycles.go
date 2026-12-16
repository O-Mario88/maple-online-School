package access

// A pass is paid a cycle at a time. Learners' longer passes cost less a month (Edwin, 10 Dec 2026): a Termly Pass is
// 4 months at 10% off and an Annual one 12 months at 20% off. Schools' plans are priced per school, without it.

var cycleMonths = map[string]int{"Monthly": 1, "Termly": 4, "Annual": 12}

// learnerCycleDiscount is the percentage off a learner's pass for each cycle.
var learnerCycleDiscount = map[string]int64{"Termly": 10, "Annual": 20}

// CycleMonths is how many months a cycle pays for; 0 for one that isn't a cycle.
func CycleMonths(billing string) int { return cycleMonths[billing] }

// CycleCharge is what one cycle of a plan costs its payer, in the plan's currency units; 0 for an unknown cycle.
func CycleCharge(payer string, monthly int64, billing string) int64 {
	gross := monthly * int64(cycleMonths[billing])
	if payer != "learner" {
		return gross
	}
	return gross * (100 - learnerCycleDiscount[billing]) / 100
}
