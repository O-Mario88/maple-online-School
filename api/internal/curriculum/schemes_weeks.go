package curriculum

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The longest a week's parts may be (the database checks the same).
var weekTextLimits = []struct {
	name  string
	limit int
	get   func(*SchemeWeekInput) *string
}{
	{"supplementary topic", 120, func(w *SchemeWeekInput) *string { return &w.SupplementaryTopic }},
	{"subtopic", 200, func(w *SchemeWeekInput) *string { return &w.Subtopic }},
	{"competency", 1000, func(w *SchemeWeekInput) *string { return &w.Competency }},
	{"learning activities", 2000, func(w *SchemeWeekInput) *string { return &w.LearningActivities }},
	{"teaching resources", 1000, func(w *SchemeWeekInput) *string { return &w.TeachingResources }},
	{"assessment methods", 1000, func(w *SchemeWeekInput) *string { return &w.AssessmentMethods }},
	{"reflection", 2000, func(w *SchemeWeekInput) *string { return &w.Reflection }},
}

// saveWeeks replaces a scheme's weeks with what its author sent, checked against the curriculum. Changing a
// submitted or approved scheme returns it to draft; a reflection written after teaching does not.
func saveWeeks(ctx context.Context, q *dbgen.Queries, user int64, s Scheme, in []SchemeWeekInput) error {
	if s.AuthorID != user {
		return refuse(http.StatusForbidden, "Only the scheme's author changes it.")
	}
	weeks, err := checkWeeks(s, in)
	if err != nil {
		return err
	}
	var removed []int64
	for _, old := range s.Weeks {
		if !slices.ContainsFunc(weeks, func(w SchemeWeekInput) bool { return w.ID != nil && *w.ID == old.ID }) {
			removed = append(removed, old.ID)
		}
	}
	lessons, err := q.CountEntriesLessons(ctx, removed)
	if err != nil {
		return fmt.Errorf("count lessons: %w", err)
	}
	if lessons > 0 {
		return refuse(http.StatusConflict, "A week with lesson plans is kept; delete its lesson plans first.")
	}
	changed := weeksSignature(fromWeeks(s.Weeks)) != weeksSignature(weeks)
	if err := writeWeeks(ctx, q, s.ID, removed, weeks); err != nil {
		return err
	}
	if changed && (s.Status == "submitted" || s.Status == "approved") {
		return q.SetSchemeStatus(ctx, dbgen.SetSchemeStatusParams{ID: s.ID, Status: "draft"})
	}
	return q.TouchScheme(ctx, s.ID)
}

// checkWeeks trims and checks the weeks, and orders them by week as they will be kept.
func checkWeeks(s Scheme, in []SchemeWeekInput) ([]SchemeWeekInput, error) {
	if len(in) > maxSchemeWeeks {
		return nil, refuse(http.StatusBadRequest, "A scheme holds at most 40 weeks' entries.")
	}
	elements := map[int64]bool{}
	for _, e := range s.Elements {
		elements[e.ID] = true
	}
	seen := map[int64]bool{}
	out := make([]SchemeWeekInput, 0, len(in))
	for _, w := range in {
		for _, f := range weekTextLimits {
			p := f.get(&w)
			*p = strings.TrimSpace(*p)
			if len([]rune(*p)) > f.limit {
				return nil, refuse(http.StatusBadRequest, fmt.Sprintf("A week's %s is at most %d characters.", f.name, f.limit))
			}
		}
		if w.ID != nil {
			if seen[*w.ID] || !slices.ContainsFunc(s.Weeks, func(old SchemeWeek) bool { return old.ID == *w.ID }) {
				return nil, refuse(http.StatusBadRequest, "That week is not part of this scheme.")
			}
			seen[*w.ID] = true
		}
		if err := checkWeek(s, w, elements); err != nil {
			return nil, err
		}
		w.OutcomeIDs, w.ElementIDs = sortedUnique(w.OutcomeIDs), sortedUnique(w.ElementIDs)
		out = append(out, w)
	}
	slices.SortStableFunc(out, func(a, b SchemeWeekInput) int { return a.Week - b.Week })
	return out, nil
}

func checkWeek(s Scheme, w SchemeWeekInput, elements map[int64]bool) error {
	switch {
	case w.Week < 1 || w.Week > maxSchemeWeek:
		return refuse(http.StatusBadRequest, "A week is numbered 1 to 20.")
	case w.Periods != nil && (*w.Periods < 0 || *w.Periods > maxSchemePeriods):
		return refuse(http.StatusBadRequest, "A week has at most 40 periods.")
	case w.TopicID != nil && w.SupplementaryTopic != "":
		return refuse(http.StatusBadRequest, "A week is on an official topic or a supplementary one, not both.")
	case w.TopicID == nil && w.SupplementaryTopic == "":
		return refuse(http.StatusBadRequest, "Choose the week's topic, or name a supplementary topic.")
	case w.TopicID == nil && len(w.OutcomeIDs) > 0:
		return refuse(http.StatusBadRequest, "A supplementary topic has no official learning outcomes.")
	}
	for _, e := range w.ElementIDs {
		if !elements[e] {
			return refuse(http.StatusBadRequest, "A week develops the curriculum's generic skills and cross-cutting issues.")
		}
	}
	if w.TopicID == nil {
		return nil
	}
	i := slices.IndexFunc(s.Topics, func(t SchemeTopic) bool { return t.ID == *w.TopicID })
	if i < 0 {
		return refuse(http.StatusBadRequest, "That topic is not one of the class's topics in this subject.")
	}
	for _, o := range w.OutcomeIDs {
		if !slices.ContainsFunc(s.Topics[i].Outcomes, func(out SchemeOutcome) bool { return out.ID == o }) {
			return refuse(http.StatusBadRequest, "A week covers only its topic's learning outcomes.")
		}
	}
	return nil
}

func sortedUnique(ids []int64) []int64 {
	out := slices.Clone(ids)
	slices.Sort(out)
	return slices.Compact(out)
}

// fromWeeks is a scheme's weeks as input, to compare with what the author sends.
func fromWeeks(weeks []SchemeWeek) []SchemeWeekInput {
	out := make([]SchemeWeekInput, 0, len(weeks))
	for _, w := range weeks {
		id := w.ID
		out = append(out, SchemeWeekInput{ID: &id, Week: w.Week, TopicID: w.TopicID, SupplementaryTopic: w.SupplementaryTopic,
			Subtopic: w.Subtopic, Competency: w.Competency, LearningActivities: w.LearningActivities,
			TeachingResources: w.TeachingResources, AssessmentMethods: w.AssessmentMethods, Periods: w.Periods,
			Reflection: w.Reflection, OutcomeIDs: sortedUnique(w.OutcomeIDs), ElementIDs: sortedUnique(w.ElementIDs)})
	}
	return out
}

// weeksSignature is everything about the weeks but their reflections, which a teacher writes after teaching.
func weeksSignature(weeks []SchemeWeekInput) string {
	var b strings.Builder
	for _, w := range weeks {
		fmt.Fprintf(&b, "%v|%d|%v|%q|%q|%q|%q|%q|%q|%v|%v|%v\n", deref(w.ID), w.Week, deref(w.TopicID), w.SupplementaryTopic,
			w.Subtopic, w.Competency, w.LearningActivities, w.TeachingResources, w.AssessmentMethods, deref(w.Periods),
			w.OutcomeIDs, w.ElementIDs)
	}
	return b.String()
}

func deref[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}

func writeWeeks(ctx context.Context, q *dbgen.Queries, scheme int64, removed []int64, weeks []SchemeWeekInput) error {
	if err := q.DeleteSchemeEntries(ctx, dbgen.DeleteSchemeEntriesParams{SchemeID: scheme, Ids: removed}); err != nil {
		return fmt.Errorf("remove weeks: %w", err)
	}
	if err := q.ClearSchemeEntryOutcomes(ctx, scheme); err != nil {
		return fmt.Errorf("clear week outcomes: %w", err)
	}
	if err := q.ClearSchemeEntryElements(ctx, scheme); err != nil {
		return fmt.Errorf("clear week elements: %w", err)
	}
	for i, w := range weeks {
		topic := pgtype.Int8{}
		if w.TopicID != nil {
			topic = pgtype.Int8{Int64: *w.TopicID, Valid: true}
		}
		periods := pgtype.Int4{}
		if w.Periods != nil {
			periods = pgtype.Int4{Int32: int32(*w.Periods), Valid: true}
		}
		var id int64
		if w.ID != nil {
			id = *w.ID
			if err := q.UpdateSchemeEntry(ctx, dbgen.UpdateSchemeEntryParams{ID: id, SchemeID: scheme, Position: int32(i),
				Week: int32(w.Week), TopicID: topic, SupplementaryTopic: w.SupplementaryTopic, Subtopic: w.Subtopic,
				Competency: w.Competency, LearningActivities: w.LearningActivities, TeachingResources: w.TeachingResources,
				AssessmentMethods: w.AssessmentMethods, Periods: periods, Reflection: w.Reflection}); err != nil {
				return fmt.Errorf("update week: %w", err)
			}
		} else {
			var err error
			if id, err = q.InsertSchemeEntry(ctx, dbgen.InsertSchemeEntryParams{SchemeID: scheme, Position: int32(i),
				Week: int32(w.Week), TopicID: topic, SupplementaryTopic: w.SupplementaryTopic, Subtopic: w.Subtopic,
				Competency: w.Competency, LearningActivities: w.LearningActivities, TeachingResources: w.TeachingResources,
				AssessmentMethods: w.AssessmentMethods, Periods: periods, Reflection: w.Reflection}); err != nil {
				return fmt.Errorf("add week: %w", err)
			}
		}
		if err := q.AddSchemeEntryOutcomes(ctx, dbgen.AddSchemeEntryOutcomesParams{EntryID: id, Ids: w.OutcomeIDs}); err != nil {
			return fmt.Errorf("week outcomes: %w", err)
		}
		if err := q.AddSchemeEntryElements(ctx, dbgen.AddSchemeEntryElementsParams{EntryID: id, Ids: w.ElementIDs}); err != nil {
			return fmt.Errorf("week elements: %w", err)
		}
	}
	return nil
}
