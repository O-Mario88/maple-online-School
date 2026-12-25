package schoolday

import "time"

// dateOf is the calendar day it is in Kampala at t, as a date column holds it (midnight UTC).
func dateOf(t time.Time) time.Time {
	y, m, d := t.In(Zone).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// DaysSince counts the calendar days from a stored date to the day it is in Kampala at now.
func DaysSince(day, now time.Time) int {
	return int(dateOf(now).Sub(day).Hours() / 24)
}

// AgeOn is the age, on the day it is in Kampala at now, of someone born on a stored date.
func AgeOn(born, now time.Time) int {
	today := dateOf(now)
	age := today.Year() - born.Year()
	if today.Month() < born.Month() || (today.Month() == born.Month() && today.Day() < born.Day()) {
		age--
	}
	return age
}
