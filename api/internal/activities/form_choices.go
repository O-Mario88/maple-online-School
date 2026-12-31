package activities

import (
	"context"
	"fmt"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
)

// What the teacher's activity form is filled from: the classes a teacher writes for and, for one of them, the
// curriculum's own records, its squads and learners, and what a task or a follow-up may name. Each list holds only
// what saving the activity accepts.

// FormClass is a class an activity can be written for.
type FormClass struct {
	ID             int64  `json:"id"`
	Title          string `json:"title"`
	Stream         string `json:"stream"`
	ClassLevelID   int64  `json:"class_level_id"`
	Level          string `json:"level"`
	EducationLevel string `json:"education_level"`
	Country        string `json:"country"`
	InstitutionID  int64  `json:"institution_id"`
	Institution    string `json:"institution"`
	SubjectID      int64  `json:"subject_id"`
	Subject        string `json:"subject"`
	Learners       int32  `json:"learners"`
	// ByConstructs says the subject is assessed by constructs, on bases of assessment this form does not hold.
	ByConstructs bool `json:"by_constructs"`
	// Exam is the national examination the class leads to, such as UCE; "" where it leads to none.
	Exam string `json:"exam"`
}

// NamedID is a record by its id and name.
type NamedID struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// FormOutcome is a learning outcome of a topic.
type FormOutcome struct {
	ID         int64  `json:"id"`
	Text       string `json:"text"`
	SubtopicID *int64 `json:"subtopic_id"`
}

// FormTopic is a topic of the class's subject. Term is 0 where the curriculum names none; Verified says it comes from
// a syllabus Maple holds; Skills are the generic skills its syllabus builds with it.
type FormTopic struct {
	ID        int64         `json:"id"`
	Name      string        `json:"name"`
	Term      int32         `json:"term"`
	Verified  bool          `json:"verified"`
	Skills    []int64       `json:"skills"`
	Subtopics []NamedID     `json:"subtopics"`
	Outcomes  []FormOutcome `json:"outcomes"`
}

// FormLearner is a learner of the class.
type FormLearner struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Photo string `json:"photo"`
}

// FormTask is a follow-up task a rule may name, with the outcomes it is marked on. Marks is null where it is marked
// by level alone.
type FormTask struct {
	ID       int64   `json:"id"`
	Title    string  `json:"title"`
	Minutes  *int32  `json:"minutes"`
	Marks    *int32  `json:"marks"`
	Outcomes []int64 `json:"outcomes"`
}

// FormChoices is everything the form offers for one class.
type FormChoices struct {
	Class         FormClass      `json:"class"`
	Topics        []FormTopic    `json:"topics"`
	Skills        []NamedID      `json:"skills"`
	Squads        []NamedID      `json:"squads"`
	Learners      []FormLearner  `json:"learners"`
	Resources     []TaskResource `json:"resources"`
	FollowUpTasks []FormTask     `json:"follow_up_tasks"`
	// Approaches are the ways of reading a book report may be on, with what Maple proposes for each.
	Approaches []Approach `json:"reading_approaches"`
	// Papers are the past papers of the class's subject and curriculum that can be set for it, the newest first.
	Papers []FormPaper `json:"papers"`
}

// FormPaper is a past paper Maple holds with its questions.
type FormPaper struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Label   string `json:"label"`
	Minutes int    `json:"minutes"`
	Marks   int    `json:"marks"`
	// Questions counts every question and Written those the teacher marks.
	Questions int `json:"questions"`
	Written   int `json:"written"`
}

func (s *store) formClasses(ctx context.Context, user identity.User) ([]FormClass, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return nil, err
	}
	if len(schools) == 0 {
		return nil, errForbidden
	}
	rows, err := dbgen.New(s.pool).FormClasses(ctx, dbgen.FormClassesParams{TeacherID: user.ID, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("form classes: %w", err)
	}
	out := make([]FormClass, 0, len(rows))
	for _, r := range rows {
		out = append(out, FormClass{ID: r.ID, Title: r.Title, Stream: r.Stream, ClassLevelID: r.ClassLevelID, Level: r.Level,
			EducationLevel: r.EducationLevel, Country: r.Country, InstitutionID: r.InstitutionID, Institution: r.Institution,
			SubjectID: r.SubjectID, Subject: r.Subject, Learners: r.Learners, ByConstructs: r.ByConstructs, Exam: r.Exam})
	}
	return out, nil
}

func (s *store) formChoices(ctx context.Context, user identity.User, class int64) (FormChoices, error) {
	classes, err := s.formClasses(ctx, user)
	if err != nil {
		return FormChoices{}, err
	}
	for _, c := range classes {
		if c.ID == class {
			return s.choicesOf(ctx, c)
		}
	}
	return FormChoices{}, errNotFound
}

func (s *store) choicesOf(ctx context.Context, c FormClass) (FormChoices, error) {
	q := dbgen.New(s.pool)
	out := FormChoices{Class: c, Approaches: approaches}
	var err error
	if out.Topics, err = formTopics(ctx, q, c); err != nil {
		return out, err
	}
	if out.Skills, err = formSkills(ctx, q, c); err != nil {
		return out, err
	}
	squads, err := q.FormSquads(ctx, c.ID)
	if err != nil {
		return out, fmt.Errorf("form squads: %w", err)
	}
	out.Squads = make([]NamedID, 0, len(squads))
	for _, r := range squads {
		out.Squads = append(out.Squads, NamedID{ID: r.ID, Name: r.Name})
	}
	if out.Learners, err = s.formLearners(ctx, q, c); err != nil {
		return out, err
	}
	resources, err := q.FormResources(ctx, dbgen.FormResourcesParams{SubjectID: c.SubjectID, ClassLevelID: c.ClassLevelID, School: c.InstitutionID})
	if err != nil {
		return out, fmt.Errorf("form resources: %w", err)
	}
	out.Resources = make([]TaskResource, 0, len(resources))
	for _, r := range resources {
		out.Resources = append(out.Resources, TaskResource{ID: r.ID, Title: r.Title, Kind: r.ContentType})
	}
	tasks, err := q.FormFollowUpTasks(ctx, dbgen.FormFollowUpTasksParams{School: c.InstitutionID, ClassLevelID: c.ClassLevelID, SubjectID: c.SubjectID})
	if err != nil {
		return out, fmt.Errorf("form follow-up tasks: %w", err)
	}
	if out.Papers, err = formPapers(ctx, s.pool, c); err != nil {
		return out, err
	}
	out.FollowUpTasks = make([]FormTask, 0, len(tasks))
	for _, r := range tasks {
		out.FollowUpTasks = append(out.FollowUpTasks, FormTask{ID: r.ID, Title: r.Title, Minutes: positive(r.Minutes), Marks: positive(r.Marks), Outcomes: r.Outcomes})
	}
	return out, nil
}

func formPapers(ctx context.Context, db dbgen.DBTX, c FormClass) ([]FormPaper, error) {
	rows, err := db.Query(ctx, `
		SELECT p.id, p.exam, p.subject_name, p.year, p.paper, practice_paper_label(p.id), p.minutes, sum(q.marks)::int, count(*)::int, count(*) FILTER (WHERE q.kind = 'written')::int
		FROM practice_papers p JOIN practice_questions q ON q.paper_id = p.id
		WHERE p.published AND lower(p.subject_name) = lower($1)
		  AND (p.curriculum_neutral OR p.curriculum_id = (SELECT el.track_id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2))
		GROUP BY p.id HAVING count(*) FILTER (WHERE q.kind = 'choice') > 0
		ORDER BY p.year DESC, p.exam, p.paper, p.id`, c.Subject, c.ClassLevelID)
	if err != nil {
		return nil, fmt.Errorf("form papers: %w", err)
	}
	defer rows.Close()
	out := []FormPaper{}
	for rows.Next() {
		var p FormPaper
		var exam, subject, paper string
		var year int
		if err := rows.Scan(&p.ID, &exam, &subject, &year, &paper, &p.Label, &p.Minutes, &p.Marks, &p.Questions, &p.Written); err != nil {
			return nil, fmt.Errorf("form papers: %w", err)
		}
		p.Name = setpapers.Name(exam, subject, year, paper)
		out = append(out, p)
	}
	return out, rows.Err()
}

func formTopics(ctx context.Context, q *dbgen.Queries, c FormClass) ([]FormTopic, error) {
	rows, err := q.FormTopics(ctx, dbgen.FormTopicsParams{ClassLevelID: c.ClassLevelID, SubjectID: c.SubjectID})
	if err != nil {
		return nil, fmt.Errorf("form topics: %w", err)
	}
	ids := make([]int64, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	subtopics, err := q.FormSubtopics(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("form subtopics: %w", err)
	}
	outcomes, err := q.FormOutcomes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("form outcomes: %w", err)
	}
	subtopicsOf, outcomesOf := map[int64][]NamedID{}, map[int64][]FormOutcome{}
	for _, r := range subtopics {
		subtopicsOf[r.TopicID] = append(subtopicsOf[r.TopicID], NamedID{ID: r.ID, Name: r.Name})
	}
	for _, r := range outcomes {
		outcomesOf[r.TopicID] = append(outcomesOf[r.TopicID], FormOutcome{ID: r.ID, Text: r.Description, SubtopicID: int64Ptr(r.SubtopicID)})
	}
	out := make([]FormTopic, 0, len(rows))
	for _, r := range rows {
		out = append(out, FormTopic{ID: r.ID, Name: r.Name, Term: r.Term, Verified: r.Verified, Skills: append([]int64{}, r.Skills...),
			Subtopics: append([]NamedID{}, subtopicsOf[r.ID]...), Outcomes: append([]FormOutcome{}, outcomesOf[r.ID]...)})
	}
	return out, nil
}

// formSkills are the generic skills of the class's curriculum; none where its level has no curriculum yet.
func formSkills(ctx context.Context, q *dbgen.Queries, c FormClass) ([]NamedID, error) {
	fit, err := q.ActivityClassFit(ctx, dbgen.ActivityClassFitParams{ClassLevelID: c.ClassLevelID, SubjectID: c.SubjectID})
	if err != nil {
		return nil, fmt.Errorf("form curriculum: %w", err)
	}
	rows, err := q.FormSkills(ctx, fit.VersionID)
	if err != nil {
		return nil, fmt.Errorf("form skills: %w", err)
	}
	out := make([]NamedID, 0, len(rows))
	for _, r := range rows {
		out = append(out, NamedID{ID: r.ID, Name: r.Name})
	}
	return out, nil
}

func (s *store) formLearners(ctx context.Context, q *dbgen.Queries, c FormClass) ([]FormLearner, error) {
	rows, err := q.FormLearners(ctx, c.ID)
	if err != nil {
		return nil, fmt.Errorf("form learners: %w", err)
	}
	links := map[int64]string{}
	if s.photos != nil && len(rows) > 0 {
		ids := make([]int64, 0, len(rows))
		for _, r := range rows {
			ids = append(ids, r.ID)
		}
		if links, err = s.photos(ctx, q, ids); err != nil {
			return nil, fmt.Errorf("form learners' photos: %w", err)
		}
	}
	out := make([]FormLearner, 0, len(rows))
	for _, r := range rows {
		// The photo a learner uploaded themselves comes before a picture kept for them.
		photo := links[r.ID]
		if photo == "" && r.Picture != "" {
			photo = picturePrefix + r.Picture
		}
		out = append(out, FormLearner{ID: r.ID, Name: r.Name, Photo: photo})
	}
	return out, nil
}

// positive is n, or nil for a figure the record does not hold.
func positive(n int32) *int32 {
	if n <= 0 {
		return nil
	}
	return &n
}

func (s *Service) formClasses(w http.ResponseWriter, r *http.Request) {
	out, err := s.store.formClasses(r.Context(), identity.UserFrom(r.Context()))
	write(w, http.StatusOK, map[string]any{"results": out}, err)
}

func (s *Service) formChoices(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.formChoices(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}
