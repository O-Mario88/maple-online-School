package roles

import "testing"

// Audit finding F-003: "Invited 1 person as a exam officer." and "as a dos."
func TestInvitationsNameTheRole(t *testing.T) {
	for role, want := range map[string][2]string{
		"exam_officer":  {"an exam officer", "exam officers"},
		"dos":           {"a Director of Studies", "Directors of Studies"},
		"ict_admin":     {"an ICT administrator", "ICT administrators"},
		"headteacher":   {"a head teacher", "head teachers"},
		"deputy":        {"a deputy head teacher", "deputy head teachers"},
		"counselor":     {"a counsellor", "counsellors"},
		"class_teacher": {"a class teacher", "class teachers"},
		"librarian":     {"a librarian", "librarians"},
	} {
		if got := [2]string{One(role), Many(role)}; got != want {
			t.Errorf("%s: %q, want %q", role, got, want)
		}
	}
}
