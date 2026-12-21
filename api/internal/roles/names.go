package roles

import "strings"

// names holds what a role is called in a sentence: one person with the article, and several. A role that reads well
// as it is stored ("class_teacher") isn't listed.
var names = map[string][2]string{
	"headteacher":  {"a head teacher", "head teachers"},
	"deputy":       {"a deputy head teacher", "deputy head teachers"},
	"dos":          {"a Director of Studies", "Directors of Studies"},
	"counselor":    {"a counsellor", "counsellors"},
	"exam_officer": {"an exam officer", "exam officers"},
	"ict_admin":    {"an ICT administrator", "ICT administrators"},
}

// One names one person in the role, with its article: "an exam officer".
func One(role string) string {
	if n, ok := names[role]; ok {
		return n[0]
	}
	return "a " + plain(role)
}

// Many names several people in the role: "class teachers".
func Many(role string) string {
	if n, ok := names[role]; ok {
		return n[1]
	}
	return plain(role) + "s"
}

func plain(role string) string { return strings.ReplaceAll(role, "_", " ") }
