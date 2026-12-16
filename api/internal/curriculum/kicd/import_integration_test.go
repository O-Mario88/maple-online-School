package kicd

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const g4Maths = "data/ke-cbe/g4/mathematics.yaml"

// Importing a subject places each strand as a topic of the grade's Kenya CBE version and each sub-strand as its
// subtopic with its suggested lessons, citing KICD's design; importing again adds nothing twice.
func TestImportPlacesGrade4MathematicsStrands(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	f, err := Load(g4Maths)
	if err != nil {
		t.Fatal(err)
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })

	first, err := Import(ctx, tx, g4Maths, f)
	if err != nil {
		t.Fatalf("first import: %v", err)
	}
	if first.StrandsAdded != 4 || first.SubStrandsAdded != 19 {
		t.Fatalf("first import %+v, want 4 strands and 19 sub-strands added", first)
	}
	var topics, subtopics, lessons, periods int
	var track, level, source, status string
	err = tx.QueryRow(ctx, `
		SELECT count(DISTINCT t.id), count(st.id), coalesce(sum(st.lessons), 0), max(tr.code), max(el.name),
		       max(sd.code), max(sd.status)
		FROM curriculum_topic t
		JOIN curriculum_curriculumversion v ON v.id = t.version_id
		JOIN curriculum_curriculumtrack tr ON tr.id = v.track_id
		JOIN curriculum_educationlevel el ON el.id = v.education_level_id
		JOIN curriculum_classlevel cl ON cl.id = t.class_level_id AND cl.name = 'Grade 4' AND cl.level_id = el.id
		JOIN curriculum_subject s ON s.id = t.subject_id AND s.code = 'KE_MATH'
		JOIN curriculum_source_documents sd ON sd.id = t.source_document_id
		LEFT JOIN curriculum_subtopic st ON st.topic_id = t.id
		WHERE t.code LIKE 'ke-math-g4-%'`).Scan(&topics, &subtopics, &lessons, &track, &level, &source, &status)
	if err != nil {
		t.Fatal(err)
	}
	if topics != 4 || subtopics != 19 || lessons != 150 || track != "KE_KICD_CBE" || level != "Upper Primary" ||
		source != "kicd-g4-mathematics" || status != "verified" {
		t.Fatalf("stored %d strands, %d sub-strands, %d lessons on %s %s from %s (%s)", topics, subtopics, lessons,
			track, level, source, status)
	}
	if err := tx.QueryRow(ctx, `SELECT sum(periods) FROM curriculum_topic WHERE code LIKE 'ke-math-g4-%'`).Scan(&periods); err != nil || periods != 150 {
		t.Fatalf("each strand's periods are its sub-strands' lessons: %d %v", periods, err)
	}
	var terms int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM curriculum_topic WHERE code LIKE 'ke-math-g4-%' AND term IS NOT NULL`).Scan(&terms); err != nil || terms != 0 {
		t.Fatalf("KICD gives no terms, so no strand has one: %d %v", terms, err)
	}

	again, err := Import(ctx, tx, g4Maths, f)
	if err != nil {
		t.Fatalf("second import: %v", err)
	}
	if again.StrandsAdded != 0 || again.SubStrandsAdded != 0 || again.StrandsUpdated != 4 {
		t.Fatalf("importing again adds nothing: %+v", again)
	}
}

// A design for a subject Maple doesn't offer at the grade changes nothing.
func TestImportRefusesASubjectTheGradeDoesNotOffer(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	f, err := Load(g4Maths)
	if err != nil {
		t.Fatal(err)
	}
	f.Subject = "KE_INT_SCI" // Integrated Science starts at Grade 7
	err = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		_, err := Import(ctx, tx, "g4/integrated-science", f)
		if err == nil {
			t.Error("Grade 4 doesn't offer Integrated Science, so the import is refused")
		}
		return pgx.ErrTxClosed // roll back either way
	})
	if err == nil {
		t.Fatal("the transaction should roll back")
	}
}
