package activities

import "testing"

func TestANoticeOpensTheWorkWhereTheLearnerDoesIt(t *testing.T) {
	for name, c := range map[string]struct {
		work workNotice
		want string
	}{
		"an activity answered task by task, assessed": {workNotice{kind: KindIntegration, tasks: true, class: 49, activity: 18, outcome: "assessed"}, "/learn/assignments/activity/class-49/18?tab=results"},
		"the same activity, returned":                 {workNotice{kind: KindIntegration, tasks: true, class: 49, activity: 18, outcome: "returned"}, "/learn/assignments/activity/class-49/18"},
		"an activity with no tasks":                   {workNotice{kind: KindIntegration, class: 49, activity: 18, outcome: "assessed"}, "/learn/subjects/class-49?activity=18"},
		"a practical":                                 {workNotice{kind: KindPractical, class: 49, activity: 5, outcome: "assessed"}, "/learn/subjects/class-49?practical=5"},
		"a project of a learner with no class":        {workNotice{kind: KindProject, subject: 7, activity: 21, outcome: "assessed"}, "/learn/subjects/subject-7?project=21"},
	} {
		if got := c.work.link(); got != c.want {
			t.Errorf("%s opens %s, want %s", name, got, c.want)
		}
	}
}
