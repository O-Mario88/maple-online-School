package testkit

import "time"

// UgandaNow is the time now on Uganda's clock. Maple counts days, months and years by Uganda's date, so a test that
// says "today" or "this month" must too: between 21:00 and midnight UTC the server's own date is the day before.
func UgandaNow() time.Time { return time.Now().In(time.FixedZone("EAT", 3*60*60)) }
