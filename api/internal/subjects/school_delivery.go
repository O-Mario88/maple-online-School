package subjects

// A school's curriculum delivery for its leaders (docs/curriculum-cbc.md, 7e; specification §54): for each class, and
// for each subject across the school's classes, how many of its topics were taught and have published resources, the
// lessons held, whether the term's scheme of work is approved and how many of its weeks were reflected on, the
// learning outcomes assessed and how much of the class has been assessed on them, the activities not everyone has
// handed in, how much of the class has handed in its Activities of Integration, projects and practicals, and how many
// learners need support. A class opens to its topics and to the next steps its teacher reads (7d). It reads the
// records a class's next steps are read from and stores nothing. Only the school's leaders (roles.Leaders) read it.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pathSchoolDelivery = "/api/v1/curriculum/schools/{school}/delivery/"
	schemeApproved     = "approved"
)

var (
	errNoDeliverySchool = errors.New("no such school")
	errNotSchoolLeader  = errors.New("not a leader of the school")
	errNotSchoolClass   = errors.New("not a class of the school")
)

// DeliveryCounts is how a class's curriculum, or a subject's across the school's classes, is being delivered.
type DeliveryCounts struct {
	// Topics is the topics taught: a lesson on them has been held, or a scheme of work week on them reflected on.
	Topics Count `json:"topics"`
	// Resourced is the topics with a published resource the class can open.
	Resourced    Count `json:"resourced"`
	Resources    int   `json:"resources"`
	OwnResources int   `json:"own_resources"`
	Lessons      int   `json:"lessons"`
	// Schemes is the term's schemes of work approved, one expected for each class and subject.
	Schemes Count `json:"schemes"`
	// SchemeWeeks is the weeks planned in them that the teacher has reflected on.
	SchemeWeeks Count `json:"scheme_weeks"`
	// Outcomes is the learning outcomes a teacher has assessed any of the class on.
	Outcomes Count `json:"outcomes"`
	// Assessment is how much of the continuous assessment is done: each learner on each outcome.
	Assessment Count `json:"assessment"`
	// Outstanding is the activities not every learner has handed in: the school's own, and those of Maple's someone in
	// the class has started.
	Outstanding int `json:"outstanding"`
	// Integration, Projects and Practicals are each learner's hand-ins of each such activity; returned work is not
	// handed in until the learner hands it in again.
	Integration Count `json:"integration"`
	Projects    Count `json:"projects"`
	Practicals  Count `json:"practicals"`
	ToSupport   int   `json:"to_support"`
}

// ClassDelivery is a class's row.
type ClassDelivery struct {
	Class       Person `json:"class"`
	LevelName   string `json:"level_name"`
	SubjectName string `json:"subject_name"`
	Teacher     string `json:"teacher"`
	Learners    int    `json:"learners"`
	DeliveryCounts
}

// SubjectDelivery is a subject's row: its classes added up.
type SubjectDelivery struct {
	Subject Person `json:"subject"`
	Classes int    `json:"classes"`
	DeliveryCounts
}

// TopicDelivery is one of a class's topics.
type TopicDelivery struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	SubjectName  string `json:"subject_name"`
	Taught       bool   `json:"taught"`
	Lessons      int    `json:"lessons"`
	Resources    int    `json:"resources"`
	OwnResources int    `json:"own_resources"`
	SchemeWeeks  Count  `json:"scheme_weeks"`
	Outcomes     Count  `json:"outcomes"`
}

// SchoolDelivery is GET /api/v1/curriculum/schools/{school}/delivery/.
type SchoolDelivery struct {
	Classes  []ClassDelivery   `json:"classes"`
	Subjects []SubjectDelivery `json:"subjects"`
}

// ClassDeliveryDetail is GET /api/v1/curriculum/schools/{school}/delivery/classes/{class}/: the class's row, each of
// its subjects when it has no one subject, its topics and its next steps.
type ClassDeliveryDetail struct {
	Delivery ClassDelivery     `json:"delivery"`
	Subjects []SubjectDelivery `json:"subjects"`
	Topics   []TopicDelivery   `json:"topics"`
	Support  ClassSupport      `json:"support"`
}

// deliveryInput is everything a class's delivery is worked out from.
type deliveryInput struct {
	support   classInput
	teacher   string
	topics    []dbgen.DeliveryTopicsRow
	lessons   []dbgen.DeliveryLessonsRow
	resources []dbgen.DeliveryResourcesRow
	schemes   []dbgen.DeliverySchemesRow
}

// deliveryUnit is a class read for one subject.
type deliveryUnit struct {
	subject Person
	counts  DeliveryCounts
	topics  []TopicDelivery
}

func (h *Handler) schoolDelivery(w http.ResponseWriter, r *http.Request) {
	classes, ok := h.deliveryClasses(w, r)
	if !ok {
		return
	}
	ins := make([]deliveryInput, 0, len(classes))
	for _, c := range classes {
		in, err := h.deliveryInputOf(r.Context(), c)
		if err != nil {
			serverError(w, "school delivery", err)
			return
		}
		ins = append(ins, in)
	}
	httpx.WriteJSON(w, http.StatusOK, schoolDeliveryOf(ins))
}

func (h *Handler) classDelivery(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "class"), 10, 64)
	if err != nil || id <= 0 {
		deliveryError(w, errNotSchoolClass)
		return
	}
	classes, ok := h.deliveryClasses(w, r)
	if !ok {
		return
	}
	i := slices.IndexFunc(classes, func(c dbgen.DeliveryClassesRow) bool { return c.ID == id })
	if i < 0 {
		deliveryError(w, errNotSchoolClass)
		return
	}
	in, err := h.deliveryInputOf(r.Context(), classes[i])
	if err != nil {
		serverError(w, "class delivery", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, classDeliveryDetailOf(in))
}

// deliveryClasses is the school's classes when the user leads it, else it writes why not.
func (h *Handler) deliveryClasses(w http.ResponseWriter, r *http.Request) ([]dbgen.DeliveryClassesRow, bool) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		deliveryError(w, errNoDeliverySchool)
		return nil, false
	}
	s, err := h.q.OfferingSchool(r.Context(), dbgen.OfferingSchoolParams{UserID: identity.UserFrom(r.Context()).ID, LeaderRoles: roles.Leaders, School: school})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		deliveryError(w, errNoDeliverySchool)
		return nil, false
	case err != nil:
		serverError(w, "delivery school", err)
		return nil, false
	case !s.Leads:
		deliveryError(w, errNotSchoolLeader)
		return nil, false
	}
	classes, err := h.q.DeliveryClasses(r.Context(), school)
	if err != nil {
		serverError(w, "delivery classes", err)
		return nil, false
	}
	return classes, true
}

func deliveryError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errNotSchoolLeader):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's leaders read its curriculum delivery.")
	case errors.Is(err, errNotSchoolClass):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That class isn't one of the school's.")
	default:
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	}
}

// deliveryInputOf reads the class as its next steps are read, then its topics, lessons, resources and schemes of work.
func (h *Handler) deliveryInputOf(ctx context.Context, c dbgen.DeliveryClassesRow) (deliveryInput, error) {
	support, err := h.classInputOf(ctx, c.ID)
	if err != nil {
		return deliveryInput{}, err
	}
	in := deliveryInput{support: support, teacher: c.Teacher}
	level, subject, school := support.class.ClassLevelID, support.class.SubjectID, support.class.InstitutionID
	if in.topics, err = h.q.DeliveryTopics(ctx, dbgen.DeliveryTopicsParams{ClassLevelID: level, SubjectID: subject}); err != nil {
		return in, fmt.Errorf("topics: %w", err)
	}
	topics := make([]int64, 0, len(in.topics))
	for _, t := range in.topics {
		topics = append(topics, t.ID)
	}
	if in.lessons, err = h.q.DeliveryLessons(ctx, dbgen.DeliveryLessonsParams{ClassID: c.ID, TopicIds: topics}); err != nil {
		return in, fmt.Errorf("lessons: %w", err)
	}
	if in.resources, err = h.q.DeliveryResources(ctx, dbgen.DeliveryResourcesParams{TopicIds: topics,
		SchoolID: pgtype.Int8{Int64: school, Valid: true}, ClassID: pgtype.Int8{Int64: c.ID, Valid: true}}); err != nil {
		return in, fmt.Errorf("resources: %w", err)
	}
	if in.schemes, err = h.q.DeliverySchemes(ctx, dbgen.DeliverySchemesParams{SchoolID: school, ClassLevelID: level, SubjectID: subject}); err != nil {
		return in, fmt.Errorf("schemes: %w", err)
	}
	return in, nil
}

// schoolDeliveryOf is each class's row, and each subject's, its classes added up, by name.
func schoolDeliveryOf(ins []deliveryInput) SchoolDelivery {
	out := SchoolDelivery{Classes: make([]ClassDelivery, 0, len(ins)), Subjects: []SubjectDelivery{}}
	bySubject := map[int64]int{}
	for _, in := range ins {
		units := deliveryUnitsOf(in)
		out.Classes = append(out.Classes, classRowOf(in, units))
		for _, u := range units {
			i, ok := bySubject[u.subject.ID]
			if !ok {
				i = len(out.Subjects)
				bySubject[u.subject.ID] = i
				out.Subjects = append(out.Subjects, SubjectDelivery{Subject: u.subject})
			}
			s := out.Subjects[i]
			out.Subjects[i] = SubjectDelivery{Subject: s.Subject, Classes: s.Classes + 1, DeliveryCounts: addCounts(s.DeliveryCounts, u.counts)}
		}
	}
	slices.SortStableFunc(out.Subjects, func(a, b SubjectDelivery) int { return strings.Compare(a.Subject.Name, b.Subject.Name) })
	return out
}

// classDeliveryOf is a class's row and its topics, its subjects' in name order.
func classDeliveryOf(in deliveryInput) (ClassDelivery, []TopicDelivery) {
	units := deliveryUnitsOf(in)
	topics := []TopicDelivery{}
	for _, u := range units {
		topics = append(topics, u.topics...)
	}
	return classRowOf(in, units), topics
}

func classDeliveryDetailOf(in deliveryInput) ClassDeliveryDetail {
	units := deliveryUnitsOf(in)
	out := ClassDeliveryDetail{Delivery: classRowOf(in, units), Subjects: []SubjectDelivery{}, Topics: []TopicDelivery{},
		Support: classSupportOf(in.support)}
	for _, u := range units {
		out.Topics = append(out.Topics, u.topics...)
		if !in.support.class.SubjectID.Valid {
			out.Subjects = append(out.Subjects, SubjectDelivery{Subject: u.subject, Classes: 1, DeliveryCounts: u.counts})
		}
	}
	return out
}

// classRowOf adds the class's subjects up; a learner who needs support in more than one is counted once.
func classRowOf(in deliveryInput, units []deliveryUnit) ClassDelivery {
	c := in.support.class
	row := ClassDelivery{Class: Person{ID: c.ID, Name: c.Title}, LevelName: c.LevelName, SubjectName: c.SubjectName,
		Teacher: in.teacher, Learners: len(in.support.learners)}
	for _, u := range units {
		row.DeliveryCounts = addCounts(row.DeliveryCounts, u.counts)
	}
	row.ToSupport = len(classSupportOf(in.support).ToSupport)
	return row
}

// deliveryUnitsOf reads the class for each of its subjects in name order: its own subject, else each its level teaches.
func deliveryUnitsOf(in deliveryInput) []deliveryUnit {
	subjects := []Person{}
	add := func(id int64, name string) {
		if !slices.ContainsFunc(subjects, func(p Person) bool { return p.ID == id }) {
			subjects = append(subjects, Person{ID: id, Name: name})
		}
	}
	if c := in.support.class; c.SubjectID.Valid {
		add(c.SubjectID.Int64, c.SubjectName)
	}
	for _, t := range in.topics {
		add(t.SubjectID, t.SubjectName)
	}
	for _, o := range in.support.outcomes {
		add(o.SubjectID, o.SubjectName)
	}
	slices.SortStableFunc(subjects, func(a, b Person) int { return strings.Compare(a.Name, b.Name) })
	units := make([]deliveryUnit, 0, len(subjects))
	for _, s := range subjects {
		units = append(units, unitOf(in, s))
	}
	return units
}

// unitOf reads the class for one subject.
func unitOf(in deliveryInput, subject Person) deliveryUnit {
	support := supportFor(in.support, subject.ID)
	assessed, pairs := assessmentOf(support)
	weeks, schemes := schemeWeeksOf(in.schemes, subject.ID)
	u := deliveryUnit{subject: subject, topics: topicsOf(in, subject.ID, weeks, support.outcomes, assessed)}
	c := &u.counts
	for _, t := range u.topics {
		c.Topics.Of++
		c.Resourced.Of++
		if t.Taught {
			c.Topics.Done++
		}
		if t.Resources > 0 {
			c.Resourced.Done++
		}
		c.Resources += t.Resources
		c.OwnResources += t.OwnResources
		c.Lessons += t.Lessons
	}
	c.Schemes = schemes
	for _, w := range weeks {
		c.SchemeWeeks.Of++
		if w.Reflected {
			c.SchemeWeeks.Done++
		}
	}
	c.Outcomes = Count{Done: len(assessed), Of: len(support.outcomes)}
	c.Assessment = Count{Done: pairs, Of: len(support.learners) * len(support.outcomes)}
	c.Outstanding, c.Integration, c.Projects, c.Practicals = handInsOf(support)
	c.ToSupport = len(classSupportOf(support).ToSupport)
	return u
}

// supportFor is the class's next-steps input narrowed to one subject's outcomes, exercises and activities.
func supportFor(in classInput, subject int64) classInput {
	out := in
	out.outcomes = slices.DeleteFunc(slices.Clone(in.outcomes), func(o dbgen.SupportOutcomesRow) bool { return o.SubjectID != subject })
	out.exercises = slices.DeleteFunc(slices.Clone(in.exercises), func(e dbgen.SupportExercisesRow) bool { return e.SubjectID != subject })
	out.activities = slices.DeleteFunc(slices.Clone(in.activities), func(a dbgen.SupportActivitiesRow) bool { return a.SubjectID != subject })
	return out
}

// assessmentOf is the outcomes a teacher has assessed any of the class's learners on, and how many learner-outcome
// pairs they have assessed.
func assessmentOf(in classInput) (map[int64]bool, int) {
	learners, outcomes := map[int64]bool{}, map[int64]bool{}
	for _, l := range in.learners {
		learners[l.ID] = true
	}
	for _, o := range in.outcomes {
		outcomes[o.ID] = true
	}
	assessed, pairs := map[int64]bool{}, map[learnerOutcome]bool{}
	for _, e := range in.evidence {
		if !learners[e.LearnerID] || !outcomes[e.CompetencyID] || !slices.Contains([]string{levelFurtherPractice, levelDeveloping, levelDemonstrating}, e.Level) {
			continue
		}
		assessed[e.CompetencyID] = true
		pairs[learnerOutcome{e.LearnerID, e.CompetencyID}] = true
	}
	return assessed, len(pairs)
}

// schemeWeeksOf is the subject's planned weeks, each once, and whether its scheme of work is approved.
func schemeWeeksOf(rows []dbgen.DeliverySchemesRow, subject int64) ([]dbgen.DeliverySchemesRow, Count) {
	weeks, seen, schemes := []dbgen.DeliverySchemesRow{}, map[int64]bool{}, Count{Of: 1}
	for _, s := range rows {
		if s.SubjectID != subject {
			continue
		}
		if s.Status == schemeApproved {
			schemes.Done = 1
		}
		if s.EntryID.Valid && !seen[s.EntryID.Int64] {
			seen[s.EntryID.Int64] = true
			weeks = append(weeks, s)
		}
	}
	return weeks, schemes
}

// topicsOf is the subject's topics: a topic is taught once a lesson on it has been held or a week planned on it has
// been reflected on.
func topicsOf(in deliveryInput, subject int64, weeks []dbgen.DeliverySchemesRow, outcomes []dbgen.SupportOutcomesRow, assessed map[int64]bool) []TopicDelivery {
	lessons, resources := map[int64]int{}, map[int64]dbgen.DeliveryResourcesRow{}
	for _, l := range in.lessons {
		lessons[l.TopicID] = int(l.Held)
	}
	for _, r := range in.resources {
		resources[r.TopicID] = r
	}
	out := []TopicDelivery{}
	for _, t := range in.topics {
		if t.SubjectID != subject {
			continue
		}
		td := TopicDelivery{ID: t.ID, Name: t.Name, SubjectName: t.SubjectName, Lessons: lessons[t.ID],
			Resources: int(resources[t.ID].Items), OwnResources: int(resources[t.ID].Own)}
		for _, w := range weeks {
			if w.TopicID.Valid && w.TopicID.Int64 == t.ID {
				td.SchemeWeeks.Of++
				if w.Reflected {
					td.SchemeWeeks.Done++
				}
			}
		}
		for _, o := range outcomes {
			if o.TopicID == t.ID {
				td.Outcomes.Of++
				if assessed[o.ID] {
					td.Outcomes.Done++
				}
			}
		}
		td.Taught = td.Lessons > 0 || td.SchemeWeeks.Done > 0
		out = append(out, td)
	}
	return out
}

// handInsOf is how many activities not every learner has handed in, and each learner's hand-ins by kind. Of Maple's
// library only the activities someone in the class has started count; the school's own always do.
func handInsOf(in classInput) (outstanding int, integration, projects, practicals Count) {
	returned, handedIn := attemptStates(in.attempts)
	started := map[int64]bool{}
	for _, a := range in.attempts {
		started[a.ActivityID] = true
	}
	for _, a := range in.activities {
		if !a.Own && !started[a.ID] {
			continue
		}
		done, given := 0, 0
		for _, l := range in.learners {
			key := learnerOutcome{l.ID, a.ID}
			if in.notGiven[key] {
				continue
			}
			given++
			if handedIn[key] && !returned[key] {
				done++
			}
		}
		if done < given {
			outstanding++
		}
		got := Count{Done: done, Of: given}
		switch a.Kind {
		case activities.KindIntegration:
			integration = Count{Done: integration.Done + got.Done, Of: integration.Of + got.Of}
		case activities.KindProject:
			projects = Count{Done: projects.Done + got.Done, Of: projects.Of + got.Of}
		case activities.KindPractical:
			practicals = Count{Done: practicals.Done + got.Done, Of: practicals.Of + got.Of}
		}
	}
	return outstanding, integration, projects, practicals
}

func addCount(a, b Count) Count { return Count{Done: a.Done + b.Done, Of: a.Of + b.Of} }

func addCounts(a, b DeliveryCounts) DeliveryCounts {
	return DeliveryCounts{
		Topics: addCount(a.Topics, b.Topics), Resourced: addCount(a.Resourced, b.Resourced),
		Resources: a.Resources + b.Resources, OwnResources: a.OwnResources + b.OwnResources, Lessons: a.Lessons + b.Lessons,
		Schemes: addCount(a.Schemes, b.Schemes), SchemeWeeks: addCount(a.SchemeWeeks, b.SchemeWeeks),
		Outcomes: addCount(a.Outcomes, b.Outcomes), Assessment: addCount(a.Assessment, b.Assessment),
		Outstanding: a.Outstanding + b.Outstanding, Integration: addCount(a.Integration, b.Integration),
		Projects: addCount(a.Projects, b.Projects), Practicals: addCount(a.Practicals, b.Practicals),
		ToSupport: a.ToSupport + b.ToSupport,
	}
}
