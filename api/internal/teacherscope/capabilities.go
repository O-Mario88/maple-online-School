package teacherscope

import "slices"

// The teaching capabilities a school role carries (Edwin's institution teacher navigation proposal, 15 Dec 2026).
// A school place alone does not grant every teacher tool: the menu and the sidebar API name what each role may do.
// They describe the menu; each API still checks its own records (a class's teacher, an assessment's author).
const (
	CapClassesRead      = "classes.read"
	CapAttendanceRecord = "attendance.record"
	CapAssignmentsGrade = "assignments.grade"
	CapLearnersRead     = "learners.read"
	CapLiveHost         = "live.host"
	CapResourcesAuthor  = "resources.author"
)

// teachingCaps is everything a class's own teacher does.
var teachingCaps = []string{CapClassesRead, CapAttendanceRecord, CapAssignmentsGrade, CapLearnersRead, CapLiveHost, CapResourcesAuthor}

// roleCaps lists each role's capabilities. Roles not listed (the registrar, the ICT administrator, finance staff)
// work at the school without teaching, so they carry none.
var roleCaps = map[string][]string{
	"class_teacher":   teachingCaps,
	"subject_teacher": teachingCaps,
	"headteacher":     teachingCaps,
	"deputy":          teachingCaps,
	"dos":             teachingCaps,
	"exam_officer":    {CapClassesRead, CapAssignmentsGrade, CapLearnersRead},
	"librarian":       {CapResourcesAuthor},
	"counselor":       {CapLearnersRead},
}

// Capabilities joins the capabilities of every role a person holds at one school, in a fixed order.
func Capabilities(schoolRoles []string) []string {
	out := []string{}
	for _, c := range teachingCaps {
		for _, r := range schoolRoles {
			if slices.Contains(roleCaps[r], c) {
				out = append(out, c)
				break
			}
		}
	}
	return out
}

// rolePriority orders a person's roles at one school, to name the one the menu shows: leaders first, then teachers.
var rolePriority = []string{"headteacher", "deputy", "dos", "exam_officer", "class_teacher", "subject_teacher", "librarian", "counselor", "ict_admin", "registrar"}

// MainRole is the role to show for someone holding schoolRoles at one school.
func MainRole(schoolRoles []string) string {
	for _, r := range rolePriority {
		if slices.Contains(schoolRoles, r) {
			return r
		}
	}
	if len(schoolRoles) > 0 {
		return schoolRoles[0]
	}
	return ""
}
