package syllabus

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Report says what an import added, updated and found missing. Missing topics and outcomes are in the database but
// no longer in the file: they are reported and kept, never deleted.
type Report struct {
	File            string
	TopicsAdded     int
	TopicsUpdated   int
	OutcomesAdded   int
	OutcomesUpdated int
	Activities      map[string]int // added, updated, kept (learners have started it)
	MissingTopics   []string
	MissingOutcomes []string
}

func (r Report) String() string {
	s := fmt.Sprintf("%s: topics %d added, %d updated; outcomes %d added, %d updated; activities %d added, %d updated, %d kept as learners started them or they were archived",
		r.File, r.TopicsAdded, r.TopicsUpdated, r.OutcomesAdded, r.OutcomesUpdated,
		r.Activities[activities.ImportAdded], r.Activities[activities.ImportUpdated], r.Activities[activities.ImportKept])
	if len(r.MissingTopics) > 0 {
		s += fmt.Sprintf("; kept topics no longer in the file: %v", r.MissingTopics)
	}
	if len(r.MissingOutcomes) > 0 {
		s += fmt.Sprintf("; kept outcomes no longer in the file: %v", r.MissingOutcomes)
	}
	return s
}

// target is what a file's names resolve to; topics and outcomes fill in as they are written.
type target struct {
	version, class, subject int64
	sources                 map[string]int64
	elements                map[string]int64 // kind/code
	constructs              map[int]int64    // the subject's assessment constructs, by number
	topics, outcomes        map[string]int64 // code
}

func (tg target) topic(code string) int64         { return tg.topics[code] }
func (tg target) outcome(code string) int64       { return tg.outcomes[code] }
func (tg target) element(kind, code string) int64 { return tg.elements[kind+"/"+code] }
func (tg target) construct(number int) int64      { return tg.constructs[number] }

// Import writes a checked file in the transaction. Every name is resolved before anything is written, so a file
// that names an unknown class, subject, source or element changes nothing.
func Import(ctx context.Context, tx pgx.Tx, name string, f File) (Report, error) {
	q := dbgen.New(tx)
	report := Report{File: name, Activities: map[string]int{}}
	tg, err := resolve(ctx, q, f)
	if err != nil {
		return report, fmt.Errorf("%s: %w", name, err)
	}
	before, err := q.SyllabusTopics(ctx, dbgen.SyllabusTopicsParams{VersionID: pgtype.Int8{Int64: tg.version, Valid: true},
		ClassLevelID: tg.class, SubjectID: tg.subject})
	if err != nil {
		return report, fmt.Errorf("%s: read topics: %w", name, err)
	}
	inFile := map[string]bool{}
	for i, t := range f.Topics {
		inFile[t.Code] = true
		if err := importTopic(ctx, q, tg, f, i, t, &report); err != nil {
			return report, fmt.Errorf("%s: topic %s: %w", name, t.Code, err)
		}
	}
	for _, t := range before {
		if !inFile[t.Code] {
			report.MissingTopics = append(report.MissingTopics, t.Code)
		}
	}
	if err := importActivities(ctx, tx, tg, f, &report); err != nil {
		return report, fmt.Errorf("%s: %w", name, err)
	}
	return report, nil
}

// importActivities writes each topic's Activity of Integration, its transfer task where it has one, and the subject's
// Project Work as Maple activities.
func importActivities(ctx context.Context, tx pgx.Tx, tg target, f File, report *Report) error {
	for _, t := range f.Topics {
		if t.Integration == nil { // an Advanced Secondary topic waiting for Maple's item (N5e)
			continue
		}
		_, did, err := activities.ImportMaple(ctx, tx, activityCode(t), integrationInput(tg.class, tg.subject, t, tg))
		if err != nil {
			return fmt.Errorf("topic %s: Activity of Integration: %w", t.Code, err)
		}
		report.Activities[did]++
		if t.Transfer == nil {
			continue
		}
		if _, did, err = activities.ImportMaple(ctx, tx, transferCode(t), transferInput(tg.class, tg.subject, t, tg)); err != nil {
			return fmt.Errorf("topic %s: transfer task: %w", t.Code, err)
		}
		report.Activities[did]++
	}
	for _, p := range f.Projects {
		_, did, err := activities.ImportMaple(ctx, tx, p.Code, projectInput(tg.class, tg.subject, p, tg))
		if err != nil {
			return fmt.Errorf("project %s: %w", p.Code, err)
		}
		report.Activities[did]++
	}
	return nil
}

func resolve(ctx context.Context, q *dbgen.Queries, f File) (target, error) {
	versions, err := q.SyllabusVersions(ctx, dbgen.SyllabusVersionsParams{LevelName: f.Level, VersionLabel: f.Version})
	if err != nil {
		return target{}, fmt.Errorf("read version: %w", err)
	}
	if len(versions) != 1 {
		return target{}, fmt.Errorf("%d versions labelled %q on %s, want one", len(versions), f.Version, f.Level)
	}
	v := versions[0]
	classes, err := q.SyllabusClass(ctx, dbgen.SyllabusClassParams{LevelID: v.LevelID, ClassName: f.Class})
	if err != nil || len(classes) != 1 {
		return target{}, fmt.Errorf("no single class %q on %s (%v)", f.Class, f.Level, err)
	}
	subjects, err := q.SyllabusSubject(ctx, dbgen.SyllabusSubjectParams{ClassLevelID: classes[0], SubjectName: f.Subject})
	if err != nil || len(subjects) != 1 {
		return target{}, fmt.Errorf("%s does not offer a single subject %q (%v)", f.Class, f.Subject, err)
	}
	tg := target{version: v.ID, class: classes[0], subject: subjects[0], sources: map[string]int64{}, elements: map[string]int64{},
		constructs: map[int]int64{}, topics: map[string]int64{}, outcomes: map[string]int64{}}
	sources, err := q.SyllabusSources(ctx, v.TrackID)
	if err != nil {
		return target{}, fmt.Errorf("read sources: %w", err)
	}
	for _, s := range sources {
		tg.sources[s.Code] = s.ID
	}
	elements, err := q.SyllabusElements(ctx, v.ID)
	if err != nil {
		return target{}, fmt.Errorf("read framework elements: %w", err)
	}
	for _, e := range elements {
		tg.elements[e.Kind+"/"+e.Code] = e.ID
	}
	constructs, err := q.SyllabusConstructs(ctx, dbgen.SyllabusConstructsParams{VersionID: v.ID, SubjectID: subjects[0]})
	if err != nil {
		return target{}, fmt.Errorf("read assessment constructs: %w", err)
	}
	for _, c := range constructs {
		tg.constructs[int(c.Number)] = c.ID
	}
	return tg, tg.check(f)
}

// check finds every source and element a file names before anything is written.
func (tg target) check(f File) error {
	var errs []error
	for _, t := range f.Topics {
		if _, ok := tg.sources[f.SourceOf(t)]; !ok {
			errs = append(errs, fmt.Errorf("topic %s: no source document %q", t.Code, f.SourceOf(t)))
		}
		if _, err := tg.elementIDs(t); err != nil {
			errs = append(errs, fmt.Errorf("topic %s: %w", t.Code, err))
		}
		if _, err := tg.constructIDs(t); err != nil {
			errs = append(errs, fmt.Errorf("topic %s: %w", t.Code, err))
		}
	}
	return errors.Join(errs...)
}

func (tg target) elementIDs(t Topic) ([]int64, error) {
	var ids []int64
	var errs []error
	for _, group := range []struct {
		kind  string
		codes []string
	}{{"generic_skill", t.Skills}, {"value", t.Values}, {"cross_cutting_issue", t.Issues}} {
		for _, code := range group.codes {
			id, ok := tg.elements[group.kind+"/"+code]
			if !ok {
				errs = append(errs, fmt.Errorf("no %s %q in the version's framework", group.kind, code))
				continue
			}
			if !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	}
	return ids, errors.Join(errs...)
}

// constructIDs finds the subject's assessment constructs the topic belongs to.
func (tg target) constructIDs(t Topic) ([]int64, error) {
	ids := []int64{}
	var errs []error
	for _, n := range t.Constructs {
		id, ok := tg.constructs[n]
		if !ok {
			errs = append(errs, fmt.Errorf("the subject has no assessment construct %d", n))
			continue
		}
		ids = append(ids, id)
	}
	return ids, errors.Join(errs...)
}

func importTopic(ctx context.Context, q *dbgen.Queries, tg target, f File, i int, t Topic, report *Report) error {
	params := dbgen.UpsertSyllabusTopicParams{
		Name: t.Name, Position: int32(i + 1), ClassLevelID: tg.class, SubjectID: tg.subject,
		VersionID: pgtype.Int8{Int64: tg.version, Valid: true}, Code: pgtype.Text{String: t.Code, Valid: true},
		Term: pgtype.Int2{Int16: int16(t.Term), Valid: true}, Periods: pgtype.Int2{Int16: int16(t.Periods), Valid: true},
		Strand: t.Strand, Competency: t.Competency, Activities: t.Activities, Assessment: t.Assessment,
		SourceDocumentID: pgtype.Int8{Int64: tg.sources[f.SourceOf(t)], Valid: true}, SourcePages: t.Pages,
	}
	if c, ok := f.choice(t); ok {
		params.ChoiceGroup = pgtype.Text{String: c.Code, Valid: true}
		params.ChoiceName = pgtype.Text{String: c.Name, Valid: true}
		params.ChoicePick = pgtype.Int2{Int16: int16(c.Pick), Valid: true}
	}
	row, err := q.UpsertSyllabusTopic(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return errors.New("the code is already used by another class or subject")
	}
	if err != nil {
		return fmt.Errorf("save: %w", err)
	}
	tg.topics[t.Code] = row.ID
	if row.Inserted {
		report.TopicsAdded++
	} else {
		report.TopicsUpdated++
	}
	ids, err := tg.elementIDs(t)
	if err != nil {
		return err
	}
	if err := q.SetSyllabusTopicElements(ctx, dbgen.SetSyllabusTopicElementsParams{TopicID: row.ID, ElementIds: ids}); err != nil {
		return fmt.Errorf("save framework elements: %w", err)
	}
	constructs, err := tg.constructIDs(t)
	if err != nil {
		return err
	}
	if err := q.SetSyllabusTopicConstructs(ctx, dbgen.SetSyllabusTopicConstructsParams{TopicID: row.ID, ConstructIds: constructs}); err != nil {
		return fmt.Errorf("save assessment constructs: %w", err)
	}
	subtopics := map[string]int64{}
	for j, s := range t.Subtopics {
		id, err := q.UpsertSyllabusSubtopic(ctx, dbgen.UpsertSyllabusSubtopicParams{TopicID: row.ID,
			Code: pgtype.Text{String: s.Code, Valid: true}, Name: s.Name, Position: int32(j + 1), Optional: s.Optional})
		if err != nil {
			return fmt.Errorf("save subtopic %s: %w", s.Code, err)
		}
		subtopics[s.Code] = id
	}
	return importOutcomes(ctx, q, tg, row.ID, t, subtopics, report)
}

func importOutcomes(ctx context.Context, q *dbgen.Queries, tg target, topic int64, t Topic, subtopics map[string]int64, report *Report) error {
	existing, err := q.SyllabusOutcomes(ctx, dbgen.SyllabusOutcomesParams{TopicID: topic, VersionID: tg.version})
	if err != nil {
		return fmt.Errorf("read outcomes: %w", err)
	}
	ids := map[string]int64{}
	for _, o := range existing {
		ids[o.Code] = o.ID
	}
	inFile := map[string]bool{}
	for j, o := range t.Outcomes {
		inFile[o.Code] = true
		sub := pgtype.Int8{}
		if o.Subtopic != "" {
			sub = pgtype.Int8{Int64: subtopics[o.Subtopic], Valid: true}
		}
		pages := o.Pages
		if pages == "" {
			pages = t.Pages
		}
		id, ok := ids[o.Code]
		if ok {
			err = q.UpdateSyllabusOutcome(ctx, dbgen.UpdateSyllabusOutcomeParams{ID: id, Description: o.Text,
				SubtopicID: sub, Position: int32(j + 1), Kinds: o.Kinds, SourcePages: pages})
			report.OutcomesUpdated++
		} else {
			id, err = q.InsertSyllabusOutcome(ctx, dbgen.InsertSyllabusOutcomeParams{Description: o.Text,
				Code: pgtype.Text{String: o.Code, Valid: true}, VersionID: tg.version, TopicID: topic, SubtopicID: sub,
				Position: int32(j + 1), Kinds: o.Kinds, SourcePages: pages})
			report.OutcomesAdded++
		}
		tg.outcomes[o.Code] = id
		if err != nil {
			return fmt.Errorf("save outcome %s: %w", o.Code, err)
		}
	}
	for _, o := range existing {
		if !inFile[o.Code] {
			report.MissingOutcomes = append(report.MissingOutcomes, o.Code)
		}
	}
	return nil
}
