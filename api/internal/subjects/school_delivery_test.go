package subjects

import (
	"testing"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

func id8(v int64) pgtype.Int8 { return pgtype.Int8{Int64: v, Valid: true} }

// deliveryClass is 7d's class of four (Mathematics, subject 9) with three topics: Fractions taught in two lessons
// with three resources, one the school's own; Decimals taught by a reflected scheme week; Percentages planned in the
// scheme with one resource and not taught yet.
func deliveryClass() deliveryInput {
	support := supportClass()
	support.class.SubjectID = id8(9)
	for i := range support.outcomes {
		support.outcomes[i].SubjectID = 9
	}
	for i := range support.activities {
		support.activities[i].SubjectID = 9
	}
	for i := range support.exercises {
		support.exercises[i].SubjectID = 9
	}
	return deliveryInput{
		support: support,
		teacher: "Sarah N.",
		topics: []dbgen.DeliveryTopicsRow{
			{ID: 10, Name: "Fractions", SubjectID: 9, SubjectName: "Mathematics"},
			{ID: 11, Name: "Decimals", SubjectID: 9, SubjectName: "Mathematics"},
			{ID: 12, Name: "Percentages", SubjectID: 9, SubjectName: "Mathematics"},
		},
		lessons:   []dbgen.DeliveryLessonsRow{{TopicID: 10, Held: 2}},
		resources: []dbgen.DeliveryResourcesRow{{TopicID: 10, Items: 3, Own: 1}, {TopicID: 12, Items: 1}},
		schemes: []dbgen.DeliverySchemesRow{
			{SubjectID: 9, Status: "approved", EntryID: id8(1), TopicID: id8(11), Reflected: true},
			{SubjectID: 9, Status: "approved", EntryID: id8(2), TopicID: id8(12)},
		},
	}
}

func TestAClassReadsWhatWasTaughtPublishedAssessedAndHandedIn(t *testing.T) {
	c, topics := classDeliveryOf(deliveryClass())
	if c.Class.Name != "S1 Maths" || c.Teacher != "Sarah N." || c.Learners != 4 || c.SubjectName != "Mathematics" {
		t.Errorf("class = %+v", c)
	}
	want := DeliveryCounts{
		Topics: Count{Done: 2, Of: 3}, Resourced: Count{Done: 2, Of: 3}, Resources: 4, OwnResources: 1, Lessons: 2,
		Schemes: Count{Done: 1, Of: 1}, SchemeWeeks: Count{Done: 1, Of: 2},
		Outcomes: Count{Done: 2, Of: 3}, Assessment: Count{Done: 5, Of: 12},
		Outstanding: 1, Integration: Count{Done: 1, Of: 4}, Projects: Count{}, Practicals: Count{}, ToSupport: 3,
	}
	if c.DeliveryCounts != want {
		t.Errorf("counts =\n%+v\nwant\n%+v", c.DeliveryCounts, want)
	}
	if len(topics) != 3 {
		t.Fatalf("topics = %+v", topics)
	}
	fractions := TopicDelivery{ID: 10, Name: "Fractions", SubjectName: "Mathematics", Taught: true, Lessons: 2, Resources: 3, OwnResources: 1,
		Outcomes: Count{Done: 2, Of: 2}}
	if topics[0] != fractions {
		t.Errorf("a topic with lessons held is taught: %+v", topics[0])
	}
	if !topics[1].Taught || topics[1].SchemeWeeks != (Count{Done: 1, Of: 1}) || topics[1].Outcomes != (Count{Of: 1}) {
		t.Errorf("a topic whose scheme week was reflected on is taught: %+v", topics[1])
	}
	if topics[2].Taught || topics[2].SchemeWeeks != (Count{Of: 1}) {
		t.Errorf("a planned week not reflected on is not yet taught: %+v", topics[2])
	}
}

func TestASchemeNotApprovedCountsItsWeeksButNotItsApproval(t *testing.T) {
	in := deliveryClass()
	for i := range in.schemes {
		in.schemes[i].Status = "submitted"
	}
	c, _ := classDeliveryOf(in)
	if c.Schemes != (Count{Of: 1}) || c.SchemeWeeks != (Count{Done: 1, Of: 2}) {
		t.Errorf("schemes = %+v, weeks = %+v", c.Schemes, c.SchemeWeeks)
	}
}

// A class with no subject is read for each subject on its level; its row adds them up, and a learner who needs support
// in both is counted once.
func TestAClassWithoutASubjectIsReadSubjectBySubject(t *testing.T) {
	in := deliveryClass()
	in.support.class.SubjectID = pgtype.Int8{}
	in.support.class.SubjectName = ""
	in.topics = append(in.topics, dbgen.DeliveryTopicsRow{ID: 20, Name: "Cells", SubjectID: 8, SubjectName: "Biology"})
	in.support.outcomes = append(in.support.outcomes, dbgen.SupportOutcomesRow{ID: 200, TopicID: 20, TopicName: "Cells", SubjectID: 8, SubjectName: "Biology", Description: "Names cell parts"})
	in.support.evidence = append(in.support.evidence, dbgen.SupportEvidenceRow{LearnerID: 1, CompetencyID: 200, Level: "developing"})
	units := deliveryUnitsOf(in)
	if len(units) != 2 || units[0].subject.Name != "Biology" || units[1].subject.Name != "Mathematics" {
		t.Fatalf("units = %+v", units)
	}
	if units[0].counts.Topics != (Count{Of: 1}) || units[0].counts.Outcomes != (Count{Done: 1, Of: 1}) || units[0].counts.ToSupport != 1 {
		t.Errorf("biology = %+v", units[0].counts)
	}
	c, _ := classDeliveryOf(in)
	if c.SubjectName != "" || c.Topics != (Count{Done: 2, Of: 4}) || c.Outcomes != (Count{Done: 3, Of: 4}) || c.ToSupport != 3 {
		t.Errorf("class = %+v", c)
	}
}

func TestSubjectsAddUpTheirClassesInNameOrder(t *testing.T) {
	maths, biology := deliveryClass(), deliveryClass()
	biology.support.class.ID, biology.support.class.SubjectID, biology.support.class.SubjectName = 8, id8(8), "Biology"
	for i := range biology.topics {
		biology.topics[i].SubjectID, biology.topics[i].SubjectName = 8, "Biology"
	}
	for i := range biology.support.outcomes {
		biology.support.outcomes[i].SubjectID, biology.support.outcomes[i].SubjectName = 8, "Biology"
	}
	for i := range biology.support.activities {
		biology.support.activities[i].SubjectID = 8
	}
	for i := range biology.support.exercises {
		biology.support.exercises[i].SubjectID = 8
	}
	for i := range biology.schemes {
		biology.schemes[i].SubjectID = 8
	}
	again := deliveryClass()
	again.support.class.ID = 9
	report := schoolDeliveryOf([]deliveryInput{maths, biology, again})
	if len(report.Classes) != 3 || len(report.Subjects) != 2 {
		t.Fatalf("report = %+v", report)
	}
	if report.Subjects[0].Subject.Name != "Biology" || report.Subjects[1].Subject.Name != "Mathematics" || report.Subjects[1].Classes != 2 {
		t.Errorf("subjects = %+v", report.Subjects)
	}
	m := report.Subjects[1]
	if m.Topics != (Count{Done: 4, Of: 6}) || m.Assessment != (Count{Done: 10, Of: 24}) || m.ToSupport != 6 || m.Lessons != 4 {
		t.Errorf("mathematics adds up its two classes: %+v", m.DeliveryCounts)
	}
}

// Maple's library offers every class its activities; one counts for a class once the school sets its own or someone in
// the class starts one of Maple's, so a class never owes the whole library.
func TestOnlyActivitiesTheClassTookUpAreOwed(t *testing.T) {
	in := deliveryClass()
	in.support.activities = append(in.support.activities,
		dbgen.SupportActivitiesRow{ID: 61, Kind: "project", Title: "A Maple project no one started", SubjectID: 9},
		dbgen.SupportActivitiesRow{ID: 62, Kind: "practical", Title: "The school's own practical", SubjectID: 9, Own: true})
	c, _ := classDeliveryOf(in)
	if c.Outstanding != 2 || c.Projects != (Count{}) || c.Practicals != (Count{Of: 4}) || c.Integration != (Count{Done: 1, Of: 4}) {
		t.Errorf("outstanding = %d, projects = %+v, practicals = %+v, integration = %+v", c.Outstanding, c.Projects, c.Practicals, c.Integration)
	}
}
