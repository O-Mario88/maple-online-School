package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
)

// The syllabuses the sample's Senior Three work follows, as cmd/curriculum-import writes them: his four subjects NCDC's
// books are held for, and the earlier classes his revision lessons go back to. They are imported before any sample is
// stored, so a lesson, an exercise or a mark lands on the syllabus's own topic. English and Geography have no held
// syllabus (docs/curriculum-ncdc.md, NR1), so their sample topics stay the sample's own. Senior One Mathematics comes
// with the learning pilot (learningpilot.go).
const sampleSyllabusSet = "ug-lower-secondary"

var sampleSyllabusFiles = []string{
	"s1/biology.yaml",
	"s2/chemistry.yaml", "s2/mathematics.yaml", "s2/physics.yaml",
	"s3/biology.yaml", "s3/chemistry.yaml", "s3/mathematics.yaml", "s3/physics.yaml",
}

// syllabusPublishedDaysAgo is how long before today Maple's activities on these topics were published: before the
// term's work began, so the learner's marked work comes after them.
const syllabusPublishedDaysAgo = 120

// sampleSyllabusNames are the set's files the sample follows, by the names syllabus.Load reads.
func sampleSyllabusNames() ([]string, error) {
	all, err := syllabus.Files(sampleSyllabusSet)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(sampleSyllabusFiles))
	for _, want := range sampleSyllabusFiles {
		found := ""
		for _, name := range all {
			if strings.HasSuffix(name, "/"+want) {
				found = name
			}
		}
		if found == "" {
			return nil, fmt.Errorf("the syllabus set %s has no %s", sampleSyllabusSet, want)
		}
		out = append(out, found)
	}
	return out, nil
}

// seedSyllabuses imports them and returns how many topics they hold.
func seedSyllabuses(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int, error) {
	names, err := sampleSyllabusNames()
	if err != nil {
		return 0, err
	}
	topics := 0
	for _, name := range names {
		report, err := importSyllabus(ctx, pool, name)
		if err != nil {
			return 0, err
		}
		topics += report.TopicsAdded + report.TopicsUpdated
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_activities SET published_at = $1 WHERE syllabus_code IS NOT NULL AND status = 'published'`,
		now.AddDate(0, 0, -syllabusPublishedDaysAgo)); err != nil {
		return 0, fmt.Errorf("date the syllabuses' activities: %w", err)
	}
	return topics, nil
}

// importSyllabus writes one syllabus file as the curriculum import does.
func importSyllabus(ctx context.Context, pool *pgxpool.Pool, name string) (syllabus.Report, error) {
	var report syllabus.Report
	f, err := syllabus.Load(name)
	if err != nil {
		return report, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		report, err = syllabus.Import(ctx, tx, name, f)
		return err
	})
	if err != nil {
		return report, fmt.Errorf("import %s: %w", name, err)
	}
	return report, nil
}

// sampleTopic is the topic of that name a sample's work belongs to: the class's own, else one of an earlier class of
// the same track that a revision lesson goes back to. Where the class's subject has no syllabus the sample's topic is
// added; where it has one, a name the syllabus does not hold is refused, for it would sit beside the syllabus's topics
// as if it were one. The fix is to align the sample (mobile/src/mock), never the syllabus.
func sampleTopic(ctx context.Context, tx pgx.Tx, level, subject int64, name string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `
		SELECT t.id FROM curriculum_topic t
		JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		JOIN curriculum_classlevel own ON own.id = $2
		JOIN curriculum_educationlevel oel ON oel.id = own.level_id AND oel.track_id = el.track_id
		WHERE t.subject_id = $1 AND lower(t.name) = lower($3) AND cl.internal_canonical_grade <= own.internal_canonical_grade
		ORDER BY cl.internal_canonical_grade DESC, t.id LIMIT 1`, subject, level, name).Scan(&id)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the topic %q: %w", name, err)
	}
	var held bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM curriculum_topic WHERE subject_id = $1 AND class_level_id = $2 AND coalesce(code, '') <> '')`,
		subject, level).Scan(&held); err != nil {
		return 0, fmt.Errorf("the class's syllabus: %w", err)
	}
	if held {
		return 0, fmt.Errorf("the sample's topic %q is not in the syllabus its class follows: align the sample", name)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT $1::text, COALESCE(max("order"), 0) + 1, $3::bigint, $2::bigint FROM curriculum_topic WHERE subject_id = $2 AND class_level_id = $3
		RETURNING id`, name, subject, level).Scan(&id); err != nil {
		return 0, fmt.Errorf("add the topic %q: %w", name, err)
	}
	return id, nil
}
