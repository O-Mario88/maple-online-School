package kicd

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Report says what an import added and updated, and which of the version's strands for the grade and subject are no
// longer in the file: those are reported and kept, never deleted.
type Report struct {
	File              string
	StrandsAdded      int
	StrandsUpdated    int
	SubStrandsAdded   int
	SubStrandsUpdated int
	MissingStrands    []string
}

func (r Report) String() string {
	s := fmt.Sprintf("%s: strands %d added, %d updated; sub-strands %d added, %d updated",
		r.File, r.StrandsAdded, r.StrandsUpdated, r.SubStrandsAdded, r.SubStrandsUpdated)
	if len(r.MissingStrands) > 0 {
		s += fmt.Sprintf("; kept strands no longer in the file: %v", r.MissingStrands)
	}
	return s
}

type target struct{ track, version, level, class, subject int64 }

// Import writes a checked file in the transaction. The level, class and subject are resolved before anything is
// written, so a file naming a subject the grade doesn't offer changes nothing.
func Import(ctx context.Context, tx pgx.Tx, name string, f File) (Report, error) {
	q := dbgen.New(tx)
	report := Report{File: name}
	tg, err := resolve(ctx, q, f)
	if err != nil {
		return report, fmt.Errorf("%s: %w", name, err)
	}
	source, err := q.UpsertKICDDesign(ctx, dbgen.UpsertKICDDesignParams{TrackID: tg.track, Code: f.Design.Code,
		Title: f.Design.Title, LevelID: pgtype.Int8{Int64: tg.level, Valid: true},
		SubjectID: pgtype.Int8{Int64: tg.subject, Valid: true}, Note: f.Design.Note()})
	if err != nil {
		return report, fmt.Errorf("%s: record the design: %w", name, err)
	}
	version := pgtype.Int8{Int64: tg.version, Valid: true}
	before, err := q.SyllabusTopics(ctx, dbgen.SyllabusTopicsParams{VersionID: version, ClassLevelID: tg.class, SubjectID: tg.subject})
	if err != nil {
		return report, fmt.Errorf("%s: read strands: %w", name, err)
	}
	inFile := map[string]bool{}
	for _, s := range f.Strands {
		inFile[f.TopicCode(s)] = true
		if err := importStrand(ctx, q, tg, f, s, source, &report); err != nil {
			return report, fmt.Errorf("%s: strand %d: %w", name, s.Number, err)
		}
	}
	for _, t := range before {
		if !inFile[t.Code] {
			report.MissingStrands = append(report.MissingStrands, t.Code)
		}
	}
	return report, nil
}

func importStrand(ctx context.Context, q *dbgen.Queries, tg target, f File, s Strand, source int64, report *Report) error {
	periods := pgtype.Int2{Int16: int16(s.Periods()), Valid: s.Periods() > 0}
	topic, err := q.UpsertSyllabusTopic(ctx, dbgen.UpsertSyllabusTopicParams{Name: s.Name, Position: int32(s.Number),
		ClassLevelID: tg.class, SubjectID: tg.subject, VersionID: pgtype.Int8{Int64: tg.version, Valid: true},
		Code: pgtype.Text{String: f.TopicCode(s), Valid: true}, Periods: periods, Strand: s.Name,
		Activities: []string{}, Assessment: []string{}, SourceDocumentID: pgtype.Int8{Int64: source, Valid: true}})
	if err != nil {
		return fmt.Errorf("write: %w", err)
	}
	if topic.Inserted {
		report.StrandsAdded++
	} else {
		report.StrandsUpdated++
	}
	for _, x := range s.SubStrands {
		inserted, err := q.UpsertKICDSubStrand(ctx, dbgen.UpsertKICDSubStrandParams{TopicID: topic.ID,
			Code: pgtype.Text{String: f.SubStrandCode(s, x), Valid: true}, Name: x.Name, Position: int32(x.Number),
			Lessons: pgtype.Int2{Int16: int16(x.Lessons), Valid: x.Lessons > 0}})
		if err != nil {
			return fmt.Errorf("sub-strand %d: %w", x.Number, err)
		}
		if inserted {
			report.SubStrandsAdded++
		} else {
			report.SubStrandsUpdated++
		}
	}
	return nil
}

func resolve(ctx context.Context, q *dbgen.Queries, f File) (target, error) {
	versions, err := q.KICDVersions(ctx, f.Level)
	if err != nil {
		return target{}, fmt.Errorf("read version: %w", err)
	}
	if len(versions) != 1 {
		return target{}, fmt.Errorf("%d Kenya CBE versions on %q, want one", len(versions), f.Level)
	}
	v := versions[0]
	classes, err := q.SyllabusClass(ctx, dbgen.SyllabusClassParams{LevelID: v.LevelID, ClassName: f.Class})
	if err != nil || len(classes) != 1 {
		return target{}, fmt.Errorf("no single class %q on %s (%v)", f.Class, f.Level, err)
	}
	subjects, err := q.KICDSubject(ctx, dbgen.KICDSubjectParams{ClassLevelID: classes[0], SubjectCode: pgtype.Text{String: f.Subject, Valid: true}})
	if err != nil || len(subjects) != 1 {
		return target{}, fmt.Errorf("%s does not offer %s (%v)", f.Class, f.Subject, err)
	}
	return target{track: v.TrackID, version: v.ID, level: v.LevelID, class: classes[0], subject: subjects[0]}, nil
}
