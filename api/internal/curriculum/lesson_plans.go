package curriculum

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Lesson plans (§48): a lesson planned from a week of an approved scheme, with the resources learners use in it.

// LessonStrategies are the learner-centred teaching strategies a plan may name (any of them, none compulsory).
var LessonStrategies = []string{"discussion", "demonstration", "inquiry", "experiment", "group_work", "role_play",
	"field_work", "problem_solving", "question_and_answer", "case_study", "storytelling", "brainstorming"}

// LessonResourceKinds are what a plan attaches: library items, Activities of Integration, projects and practicals
// (activity), and exercises.
var LessonResourceKinds = []string{"library_item", "activity", "exercise"}

const (
	maxLessonResources = 20
	maxLessonMinutes   = 240
	maxLessonTitle     = 200
)

// LessonResource is a resource attached to, or offered for, a lesson plan.
type LessonResource struct {
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Title  string `json:"title"`
	Detail string `json:"detail"`
}

// LessonPlan is GET /api/v1/curriculum/lesson-plans/{id}/.
type LessonPlan struct {
	ID                 int64            `json:"id"`
	SchemeID           int64            `json:"scheme_id"`
	EntryID            int64            `json:"entry_id"`
	Week               int              `json:"week"`
	TopicName          string           `json:"topic_name"`
	Subtopic           string           `json:"subtopic"`
	ClassName          string           `json:"class_name"`
	SubjectName        string           `json:"subject_name"`
	Title              string           `json:"title"`
	Strategies         []string         `json:"strategies"`
	Minutes            *int             `json:"minutes"`
	PriorLearning      string           `json:"prior_learning"`
	Introduction       string           `json:"introduction"`
	Activities         string           `json:"activities"`
	Facilitation       string           `json:"facilitation"`
	Application        string           `json:"application"`
	Assessment         string           `json:"assessment"`
	Reflection         string           `json:"reflection"`
	FollowUp           string           `json:"follow_up"`
	OutcomeIDs         []int64          `json:"outcome_ids"`
	Resources          []LessonResource `json:"resources"`
	WeekOutcomes       []SchemeOutcome  `json:"week_outcomes"`
	AvailableResources []LessonResource `json:"available_resources"`
	// Chapter and Guide are the week's topic's approved chapters of Maple's learner's book and teacher's guide (N6d),
	// null when it has none or the week is on a supplementary topic.
	Chapter   *BookRef  `json:"chapter"`
	Guide     *BookRef  `json:"guide"`
	CanEdit   bool      `json:"can_edit"`
	UpdatedAt time.Time `json:"updated_at"`
}

// LessonResourceInput names a resource to attach: its kind and id.
type LessonResourceInput struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
}

// LessonPlanInput is a lesson plan as its author saves it.
type LessonPlanInput struct {
	Title         string                `json:"title"`
	Strategies    []string              `json:"strategies"`
	Minutes       *int                  `json:"minutes"`
	PriorLearning string                `json:"prior_learning"`
	Introduction  string                `json:"introduction"`
	Activities    string                `json:"activities"`
	Facilitation  string                `json:"facilitation"`
	Application   string                `json:"application"`
	Assessment    string                `json:"assessment"`
	Reflection    string                `json:"reflection"`
	FollowUp      string                `json:"follow_up"`
	OutcomeIDs    []int64               `json:"outcome_ids"`
	Resources     []LessonResourceInput `json:"resources"`
}

var errNoLessonPlan = refuse(http.StatusNotFound, "No such lesson plan.")

func (h *schemesHandler) planLesson(w http.ResponseWriter, r *http.Request) {
	scheme, ok1 := pathID(r, "id")
	entry, ok2 := pathID(r, "entry")
	if !ok1 || !ok2 {
		writeSchemeError(w, errNoScheme)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.inTx(w, r, http.StatusCreated, func(ctx context.Context, q *dbgen.Queries) (any, error) {
		id, err := createLessonPlan(ctx, q, user, scheme, entry)
		if err != nil {
			return nil, err
		}
		return loadLessonPlan(ctx, q, user, id)
	})
}

func (h *schemesHandler) getPlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoLessonPlan)
		return
	}
	p, err := loadLessonPlan(r.Context(), dbgen.New(h.pool), identity.UserFrom(r.Context()).ID, id)
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

func (h *schemesHandler) updatePlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoLessonPlan)
		return
	}
	var in LessonPlanInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeSchemeError(w, refuse(http.StatusBadRequest, "Send the lesson plan."))
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.inTx(w, r, http.StatusOK, func(ctx context.Context, q *dbgen.Queries) (any, error) {
		p, err := loadLessonPlan(ctx, q, user, id)
		if err != nil {
			return nil, err
		}
		if err := saveLessonPlan(ctx, q, p, in); err != nil {
			return nil, err
		}
		return loadLessonPlan(ctx, q, user, id)
	})
}

func (h *schemesHandler) removePlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		writeSchemeError(w, errNoLessonPlan)
		return
	}
	user := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		p, err := loadLessonPlan(r.Context(), q, user, id)
		if err != nil {
			return err
		}
		if !p.CanEdit {
			return refuse(http.StatusForbidden, "Only the lesson plan's author deletes it.")
		}
		return q.DeleteLessonPlan(r.Context(), id)
	})
	if err != nil {
		writeSchemeError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// createLessonPlan plans a lesson from a week of the author's approved scheme, starting from the week: its topic and
// subtopic as the title, its outcomes, learning activities and assessment methods.
func createLessonPlan(ctx context.Context, q *dbgen.Queries, user, scheme, entry int64) (int64, error) {
	s, err := loadScheme(ctx, q, user, scheme)
	if err != nil {
		return 0, err
	}
	i := slices.IndexFunc(s.Weeks, func(w SchemeWeek) bool { return w.ID == entry })
	if i < 0 {
		return 0, refuse(http.StatusNotFound, "No such week in this scheme.")
	}
	if s.AuthorID != user {
		return 0, refuse(http.StatusForbidden, "Only the scheme's author plans lessons from it.")
	}
	if s.Status != "approved" {
		return 0, refuse(http.StatusConflict, "Lessons are planned from an approved scheme of work.")
	}
	week := s.Weeks[i]
	title := week.TopicName
	if week.TopicID == nil {
		title = week.SupplementaryTopic
	}
	if week.Subtopic != "" {
		title += ": " + week.Subtopic
	}
	if r := []rune(title); len(r) > maxLessonTitle {
		title = string(r[:maxLessonTitle])
	}
	id, err := q.CreateLessonPlan(ctx, dbgen.CreateLessonPlanParams{EntryID: entry, Title: title,
		Activities: week.LearningActivities, Assessment: week.AssessmentMethods})
	if err != nil {
		return 0, fmt.Errorf("create lesson plan: %w", err)
	}
	if err := q.AddLessonPlanOutcomes(ctx, dbgen.AddLessonPlanOutcomesParams{PlanID: id, Ids: week.OutcomeIDs}); err != nil {
		return 0, fmt.Errorf("lesson outcomes: %w", err)
	}
	return id, nil
}

// loadLessonPlan reads a plan whose scheme the user may read; what may be attached is offered to its author only.
func loadLessonPlan(ctx context.Context, q *dbgen.Queries, user, id int64) (LessonPlan, error) {
	row, err := q.LessonPlan(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return LessonPlan{}, errNoLessonPlan
	}
	if err != nil {
		return LessonPlan{}, fmt.Errorf("lesson plan: %w", err)
	}
	s, err := loadScheme(ctx, q, user, row.SchemeID)
	if errors.Is(err, errNoScheme) {
		return LessonPlan{}, errNoLessonPlan
	}
	if err != nil {
		return LessonPlan{}, err
	}
	p := LessonPlan{ID: row.ID, SchemeID: row.SchemeID, EntryID: row.EntryID, Week: int(row.Week), TopicName: row.TopicName,
		Subtopic: row.Subtopic, ClassName: s.ClassName, SubjectName: s.SubjectName, Title: row.Title,
		Strategies: append([]string{}, row.Strategies...), PriorLearning: row.PriorLearning, Introduction: row.Introduction,
		Activities: row.Activities, Facilitation: row.Facilitation, Application: row.Application, Assessment: row.Assessment,
		Reflection: row.Reflection, FollowUp: row.FollowUp, CanEdit: s.AuthorID == user, UpdatedAt: row.UpdatedAt.Time,
		WeekOutcomes: []SchemeOutcome{}, AvailableResources: []LessonResource{}, Resources: []LessonResource{}}
	if row.Minutes.Valid {
		m := int(row.Minutes.Int32)
		p.Minutes = &m
	}
	if p.OutcomeIDs, err = q.LessonPlanOutcomes(ctx, id); err != nil {
		return LessonPlan{}, fmt.Errorf("lesson outcomes: %w", err)
	}
	weekOutcomes, err := q.EntryOutcomes(ctx, row.EntryID)
	if err != nil {
		return LessonPlan{}, fmt.Errorf("week outcomes: %w", err)
	}
	for _, o := range weekOutcomes {
		p.WeekOutcomes = append(p.WeekOutcomes, SchemeOutcome{ID: o.ID, Code: o.Code.String, Description: o.Description})
	}
	attached, err := q.LessonPlanResources(ctx, id)
	if err != nil {
		return LessonPlan{}, fmt.Errorf("lesson resources: %w", err)
	}
	for _, a := range attached {
		p.Resources = append(p.Resources, LessonResource{Kind: a.Kind, ID: a.Ref, Title: a.Title, Detail: a.Detail})
	}
	if row.TopicID.Valid {
		books, err := TopicBooks(ctx, q, []int64{row.TopicID.Int64})
		if err != nil {
			return LessonPlan{}, err
		}
		p.Chapter, p.Guide = books[row.TopicID.Int64].Chapter, books[row.TopicID.Int64].Guide
	}
	if p.CanEdit {
		if p.AvailableResources, err = availableResources(ctx, q, s, row.TopicID); err != nil {
			return LessonPlan{}, err
		}
	}
	return p, nil
}

// availableResources are those of the scheme's class and subject that the author's school may use: library items
// published for all of Maple or for the school (or the author's own), and Maple's or the school's published
// activities and exercises. Those on the week's topic come first.
func availableResources(ctx context.Context, q *dbgen.Queries, s Scheme, topic pgtype.Int8) ([]LessonResource, error) {
	school := pgtype.Int8{Int64: s.SchoolID, Valid: true}
	items, err := q.AvailableLibraryItems(ctx, dbgen.AvailableLibraryItemsParams{ClassLevelID: pgtype.Int8{Int64: s.ClassLevelID, Valid: true},
		SubjectID: pgtype.Int8{Int64: s.SubjectID, Valid: true}, AuthorID: s.AuthorID, InstitutionID: school, TopicID: topic})
	if err != nil {
		return nil, fmt.Errorf("available library items: %w", err)
	}
	activities, err := q.AvailableActivities(ctx, dbgen.AvailableActivitiesParams{ClassLevelID: s.ClassLevelID, SubjectID: s.SubjectID, InstitutionID: school})
	if err != nil {
		return nil, fmt.Errorf("available activities: %w", err)
	}
	exercises, err := q.AvailableExercises(ctx, dbgen.AvailableExercisesParams{ClassLevelID: s.ClassLevelID, SubjectID: s.SubjectID,
		InstitutionID: school, TopicID: topic})
	if err != nil {
		return nil, fmt.Errorf("available exercises: %w", err)
	}
	out := make([]LessonResource, 0, len(items)+len(activities)+len(exercises))
	for _, i := range items {
		out = append(out, LessonResource{Kind: "library_item", ID: i.Ref, Title: i.Title, Detail: i.Detail})
	}
	for _, a := range activities {
		out = append(out, LessonResource{Kind: "activity", ID: a.Ref, Title: a.Title, Detail: a.Detail})
	}
	for _, x := range exercises {
		out = append(out, LessonResource{Kind: "exercise", ID: x.Ref, Title: x.Title, Detail: x.Detail})
	}
	return out, nil
}

// lessonTexts are a plan's written parts with their limits (the database checks the same).
func lessonTexts(in *LessonPlanInput) []struct {
	name  string
	limit int
	value *string
} {
	return []struct {
		name  string
		limit int
		value *string
	}{
		{"prior learning", 2000, &in.PriorLearning}, {"introduction", 2000, &in.Introduction},
		{"learning activities", 4000, &in.Activities}, {"teacher facilitation", 2000, &in.Facilitation},
		{"practical application", 2000, &in.Application}, {"assessment", 2000, &in.Assessment},
		{"reflection", 2000, &in.Reflection}, {"follow-up learning", 2000, &in.FollowUp},
	}
}

func checkLessonPlan(p LessonPlan, in *LessonPlanInput) error {
	in.Title = strings.TrimSpace(in.Title)
	switch {
	case in.Title == "":
		return refuse(http.StatusBadRequest, "Give the lesson a title.")
	case len([]rune(in.Title)) > maxLessonTitle:
		return refuse(http.StatusBadRequest, "A lesson's title is at most 200 characters.")
	case in.Minutes != nil && (*in.Minutes < 1 || *in.Minutes > maxLessonMinutes):
		return refuse(http.StatusBadRequest, "A lesson lasts 1 to 240 minutes.")
	case len(in.Resources) > maxLessonResources:
		return refuse(http.StatusBadRequest, "Attach at most 20 resources to a lesson.")
	}
	for _, t := range lessonTexts(in) {
		*t.value = strings.TrimSpace(*t.value)
		if len([]rune(*t.value)) > t.limit {
			return refuse(http.StatusBadRequest, fmt.Sprintf("A lesson's %s is at most %d characters.", t.name, t.limit))
		}
	}
	for _, s := range in.Strategies {
		if !slices.Contains(LessonStrategies, s) {
			return refuse(http.StatusBadRequest, "Choose the lesson's strategies from the list.")
		}
	}
	for _, o := range in.OutcomeIDs {
		if !slices.ContainsFunc(p.WeekOutcomes, func(w SchemeOutcome) bool { return w.ID == o }) {
			return refuse(http.StatusBadRequest, "A lesson addresses only its week's learning outcomes.")
		}
	}
	for _, r := range in.Resources {
		if !slices.Contains(LessonResourceKinds, r.Kind) {
			return refuse(http.StatusBadRequest, "Attach library items, activities or exercises.")
		}
		if !slices.ContainsFunc(p.AvailableResources, func(a LessonResource) bool { return a.Kind == r.Kind && a.ID == r.ID }) {
			return refuse(http.StatusBadRequest, "Attach only resources of this class and subject that your school may use.")
		}
	}
	return nil
}

func saveLessonPlan(ctx context.Context, q *dbgen.Queries, p LessonPlan, in LessonPlanInput) error {
	if !p.CanEdit {
		return refuse(http.StatusForbidden, "Only the lesson plan's author changes it.")
	}
	if err := checkLessonPlan(p, &in); err != nil {
		return err
	}
	minutes := pgtype.Int4{}
	if in.Minutes != nil {
		minutes = pgtype.Int4{Int32: int32(*in.Minutes), Valid: true}
	}
	strategies := []string{}
	for _, s := range in.Strategies {
		if !slices.Contains(strategies, s) {
			strategies = append(strategies, s)
		}
	}
	if err := q.UpdateLessonPlan(ctx, dbgen.UpdateLessonPlanParams{ID: p.ID, Title: in.Title, Strategies: strategies, Minutes: minutes,
		PriorLearning: in.PriorLearning, Introduction: in.Introduction, Activities: in.Activities, Facilitation: in.Facilitation,
		Application: in.Application, Assessment: in.Assessment, Reflection: in.Reflection, FollowUp: in.FollowUp}); err != nil {
		return fmt.Errorf("update lesson plan: %w", err)
	}
	if err := q.ClearLessonPlanOutcomes(ctx, p.ID); err != nil {
		return fmt.Errorf("clear lesson outcomes: %w", err)
	}
	if err := q.AddLessonPlanOutcomes(ctx, dbgen.AddLessonPlanOutcomesParams{PlanID: p.ID, Ids: in.OutcomeIDs}); err != nil {
		return fmt.Errorf("lesson outcomes: %w", err)
	}
	if err := q.ClearLessonPlanResources(ctx, p.ID); err != nil {
		return fmt.Errorf("clear lesson resources: %w", err)
	}
	seen := map[LessonResourceInput]bool{}
	for _, r := range in.Resources {
		if seen[r] {
			continue
		}
		seen[r] = true
		params, err := resourceParams(p.ID, int32(len(seen)-1), r)
		if err != nil {
			return err
		}
		if err := q.AddLessonPlanResource(ctx, params); err != nil {
			return fmt.Errorf("attach resource: %w", err)
		}
	}
	return nil
}

func resourceParams(plan int64, position int32, r LessonResourceInput) (dbgen.AddLessonPlanResourceParams, error) {
	p := dbgen.AddLessonPlanResourceParams{PlanID: plan, Position: position, Kind: r.Kind}
	if r.Kind == "library_item" {
		if err := p.ItemID.Scan(r.ID); err != nil {
			return p, refuse(http.StatusBadRequest, "No such library item.")
		}
		return p, nil
	}
	id, err := strconv.ParseInt(r.ID, 10, 64)
	if err != nil {
		return p, refuse(http.StatusBadRequest, "No such resource.")
	}
	if r.Kind == "activity" {
		p.ActivityID = pgtype.Int8{Int64: id, Valid: true}
	} else {
		p.ExerciseID = pgtype.Int8{Int64: id, Valid: true}
	}
	return p, nil
}
