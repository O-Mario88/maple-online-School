package cocurricular

// The words of NCDC's Guidelines on the Utilisation of School Time between 2:55 pm and 4:30 pm (2024): the eight
// kinds of activity (pp. 3–12), the six areas of clubs (pp. 6–8) and the record's eight areas, each described in its
// own few words rather than scored (pp. 12–14). The keys match the CHECK constraints of migration 00087.

// Option is a stored value and the words shown for it.
type Option struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// Area is one area of a learner's co-curricular record and the words a patron chooses from.
type Area struct {
	Key      string   `json:"key"`
	Label    string   `json:"label"`
	Optional bool     `json:"optional"`
	Options  []Option `json:"options"`
}

var kinds = []Option{
	{"self_study", "Self-study"},
	{"debate", "Debates"},
	{"project_work", "Project work"},
	{"club", "Clubs and societies"},
	{"games_sports", "Games and sports"},
	{"community_work", "Community work"},
	{"field_visit", "Field visits"},
	{"guidance_counselling", "Guidance and counselling"},
}

var clubAreas = []Option{
	{"academic", "Academic"},
	{"service", "Humanitarian and service"},
	{"environment", "Environment and sustainability"},
	{"enterprise", "Entrepreneurship and innovation"},
	{"arts_media", "Arts, culture and media"},
	{"sports_wellness", "Sports and wellness"},
}

var areas = []Area{
	{Key: "attendance", Label: "Attendance and punctuality", Options: []Option{{"excellent", "Excellent"}, {"good", "Good"}, {"fair", "Fair"}, {"needs_improvement", "Needs improvement"}}},
	{Key: "participation", Label: "Participation and involvement", Options: []Option{{"active", "Active"}, {"moderate", "Moderate"}, {"minimal", "Minimal"}, {"not_engaged", "Not engaged"}}},
	{Key: "interest", Label: "Interest and motivation", Options: []Option{{"high", "High"}, {"average", "Average"}, {"low", "Low"}}},
	{Key: "teamwork", Label: "Teamwork and cooperation", Options: []Option{{"outstanding", "Outstanding"}, {"satisfactory", "Satisfactory"}, {"needs_support", "Needs support"}}},
	{Key: "initiative", Label: "Initiative and creativity", Options: []Option{{"frequently", "Frequently shows"}, {"occasionally", "Occasionally"}, {"rarely", "Rarely"}}},
	{Key: "leadership", Label: "Leadership", Optional: true, Options: []Option{{"strong", "Strong"}, {"developing", "Developing"}, {"not_demonstrated", "Not demonstrated"}}},
	{Key: "skills", Label: "Skill development", Options: []Option{{"excellent", "Excellent"}, {"good", "Good"}, {"basic", "Basic"}, {"yet_to_develop", "Yet to develop"}}},
	{Key: "conduct", Label: "Behaviour and conduct", Options: []Option{{"exemplary", "Exemplary"}, {"acceptable", "Acceptable"}, {"needs_guidance", "Needs guidance"}}},
}

// rosterKinds keep a roster of turns: community work and field visits (guideline pp. 9–11).
var rosterKinds = map[string]bool{"community_work": true, "field_visit": true}

func hasOption(opts []Option, v string) bool {
	for _, o := range opts {
		if o.Value == v {
			return true
		}
	}
	return false
}

func areaOptions(key string) []Option {
	for _, a := range areas {
		if a.Key == key {
			return a.Options
		}
	}
	return nil
}

// The co-curricular block of the Lower Secondary timetable, from 2:55 to 4:30 pm. A primary school sets its own.
const (
	blockStart = "14:55"
	blockEnd   = "16:30"
)
