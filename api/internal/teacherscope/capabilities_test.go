package teacherscope

import (
	"slices"
	"testing"
)

func TestCapabilitiesFollowTheRolesHeldAtOneSchool(t *testing.T) {
	cases := []struct {
		name  string
		roles []string
		want  []string
	}{
		{"subject teacher teaches fully", []string{"subject_teacher"}, teachingCaps},
		{"registrar works there without teaching", []string{"registrar"}, []string{}},
		{"ICT administrator does not teach", []string{"ict_admin"}, []string{}},
		{"counsellor reads learners only", []string{"counselor"}, []string{CapLearnersRead}},
		{"librarian authors resources only", []string{"librarian"}, []string{CapResourcesAuthor}},
		{"roles add up", []string{"librarian", "counselor"}, []string{CapLearnersRead, CapResourcesAuthor}},
		{"no roles, nothing", nil, []string{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := Capabilities(c.roles); !slices.Equal(got, c.want) {
				t.Fatalf("Capabilities(%v) = %v, want %v", c.roles, got, c.want)
			}
		})
	}
}

func TestMainRolePrefersLeadersThenTeachers(t *testing.T) {
	if got := MainRole([]string{"subject_teacher", "dos"}); got != "dos" {
		t.Fatalf("MainRole = %q, want dos", got)
	}
	if got := MainRole([]string{"subject_teacher", "class_teacher"}); got != "class_teacher" {
		t.Fatalf("MainRole = %q, want class_teacher", got)
	}
	if got := MainRole(nil); got != "" {
		t.Fatalf("MainRole(nil) = %q", got)
	}
}
