package syllabus

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const p7Maths = "data/ug-primary/p7/mathematics.yaml"

// Importing a syllabus places its topics, outcomes and elements on the Maple Primary adaptation and publishes its
// Activities of Integration and Project Work as Maple's; importing again changes nothing twice, and a topic taken
// out of the file is reported, never deleted. Everything runs in a transaction that is rolled back.
func TestImportPlacesAndKeepsTheP7MathsSyllabus(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	f, err := Load(p7Maths)
	if err != nil {
		t.Fatal(err)
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })

	first, err := Import(ctx, tx, p7Maths, f)
	if err != nil {
		t.Fatalf("first import: %v", err)
	}
	topics, outcomes := len(f.Topics), outcomeCount(f)
	if first.TopicsAdded+first.TopicsUpdated != topics || first.OutcomesAdded+first.OutcomesUpdated != outcomes {
		t.Fatalf("first import placed %+v, want %d topics and %d outcomes", first, topics, outcomes)
	}
	assertStored(t, ctx, tx, topics, outcomes, len(f.Projects))
	var aoi int64
	if err := tx.QueryRow(ctx, `SELECT id FROM learning_activities WHERE syllabus_code = $1`, activityCode(f.Topics[0])).Scan(&aoi); err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(tx)
	if a, err := q.ActivityByID(ctx, aoi); err != nil || !a.OutcomesVerified {
		t.Fatalf("an imported activity assesses outcomes from a held syllabus: verified %v, %v", a.OutcomesVerified, err)
	}
	var class, subject int64
	if err := tx.QueryRow(ctx, `SELECT class_level_id, subject_id FROM learning_activities WHERE id = $1`, aoi).Scan(&class, &subject); err != nil {
		t.Fatal(err)
	}
	listed, err := q.LearnerActivities(ctx, dbgen.LearnerActivitiesParams{Kind: "integration", ClassLevelID: class, SubjectID: subject, Schools: []int64{}})
	if err != nil {
		t.Fatal(err)
	}
	for _, a := range listed {
		if !a.OutcomesVerified {
			t.Errorf("the learner's list shows %q as verified too, never illustrative", a.Title)
		}
	}
	projects, err := q.LearnerProjects(ctx, dbgen.LearnerProjectsParams{ClassLevelID: class, SubjectID: subject, Schools: []int64{}})
	if err != nil || len(projects) == 0 || !projects[0].OutcomesVerified {
		t.Errorf("Project Work on the syllabus is verified: %+v %v", projects, err)
	}

	// An admin retired one of the activities: importing again leaves it archived.
	if _, err := tx.Exec(ctx, `UPDATE learning_activities SET status = 'archived' WHERE id = $1`, aoi); err != nil {
		t.Fatal(err)
	}
	again, err := Import(ctx, tx, p7Maths, f)
	if err != nil {
		t.Fatalf("second import: %v", err)
	}
	var status string
	if err := tx.QueryRow(ctx, `SELECT status FROM learning_activities WHERE id = $1`, aoi).Scan(&status); err != nil || status != "archived" {
		t.Fatalf("an archived activity stays archived: %q %v", status, err)
	}
	if again.Activities[activities.ImportKept] != 1 {
		t.Errorf("the archived activity is reported as kept: %s", again)
	}
	if _, err := tx.Exec(ctx, `UPDATE learning_activities SET status = 'published' WHERE id = $1`, aoi); err != nil {
		t.Fatal(err)
	}
	if again.TopicsAdded != 0 || again.OutcomesAdded != 0 || again.Activities[activities.ImportAdded] != 0 {
		t.Fatalf("importing again added something: %s", again)
	}
	assertStored(t, ctx, tx, topics, outcomes, len(f.Projects))

	dropped := f.Topics[len(f.Topics)-1].Code
	shorter := f
	shorter.Topics = f.Topics[:len(f.Topics)-1]
	shorter.Projects = projectsWithout(f.Projects, dropped)
	kept, err := Import(ctx, tx, p7Maths, shorter)
	if err != nil {
		t.Fatalf("import without %s: %v", dropped, err)
	}
	if !slices.Contains(kept.MissingTopics, dropped) {
		t.Fatalf("a topic taken out of the file should be reported, got %v", kept.MissingTopics)
	}
	assertStored(t, ctx, tx, topics, outcomes, len(f.Projects))
}

// Each Lower Secondary syllabus is imported onto the official Framework 2019 version, not Maple's adaptation: every
// topic is traced to its NCDC syllabus and pages, every outcome keeps its kinds, and each topic's Activity of
// Integration and the Project Work are Maple's own activities on outcomes from a held syllabus.
func TestImportPlacesLowerSecondarySyllabusesOnTheOfficialFramework(t *testing.T) {
	for _, c := range []struct {
		subject, file, code, source string
		topics                      int
	}{
		{"Biology", "biology", "bio", "ncdc-lsc-biology-2019", 32},
		{"Chemistry", "chemistry", "che", "ncdc-lsc-chemistry-2019", 26},
		{"Physics", "physics", "phy", "ncdc-lsc-physics-2019", 31},
		{"General Science", "general-science", "gsc", "ncdc-lsc-general-science-2019", 41},
		{"History and Political Education", "history-and-political-education", "hpe", "ncdc-lsc-hpe-2019", 33},
		{"Information and Communication Technology", "information-and-communication-technology", "ict", "ncdc-lsc-ict-2019", 16},
		{"Nutrition and Food Technology", "nutrition-and-food-technology", "nft", "ncdc-lsc-nft-2019", 26},
		{"Technology and Design", "technology-and-design", "td", "ncdc-lsc-td-2019", 32},
		{"Art and Design", "art-and-design", "art", "ncdc-lsc-art-design-2019", 44},
		{"Arabic", "arabic", "ara", "ncdc-lsc-arabic-2019", 16},
		{"Physical Education", "physical-education", "pe", "ncdc-lsc-pe-2019", 48},
		{"Agriculture", "agriculture", "agr", "ncdc-lsc-agriculture-2019", 23},
	} {
		t.Run(c.subject, func(t *testing.T) {
			assertOfficialImport(t, c.file, c.code, c.source, c.topics)
		})
	}
}

// The Advanced Secondary syllabuses go onto Curriculum 2025, the level's active curriculum (docs/curriculum-ncdc.md
// section 11, N5a): every topic official and traced to its 2025 syllabus, every outcome tagged, under the planner's
// subtopics. The files carry no Activity of Integration until N5e writes Maple's own.
func TestImportPlacesAdvancedSecondarySyllabusesOnCurriculum2025(t *testing.T) {
	for _, c := range []struct {
		subject, file, code, source string
		topics, outcomes, placed    int // placed: outcomes under a subtopic; Economics and Entrepreneurship print none
		items                       int // Maple's Activities of Integration (N5e), written one subject at a time
	}{
		{"Biology", "biology", "bio", "ncdc-asc-biology-2025", 9, 30, 30, 9},
		{"Chemistry", "chemistry", "che", "ncdc-asc-chemistry-2025", 13, 71, 71, 13},
		{"Agriculture", "agriculture", "agr", "ncdc-asc-agriculture-2025", 11, 28, 28, 11},
		{"Food and Nutrition", "food-and-nutrition", "fdn", "ncdc-asc-food-nutrition-2025", 16, 59, 59, 16},
		{"Clothing and Textile", "clothing-and-textiles", "cat", "ncdc-asc-clothing-textile-2025", 9, 30, 30, 9},
		{"Economics", "economics", "eco", "ncdc-asc-economics-2025", 11, 52, 0, 11},
		{"Christian Religious Education", "christian-religious-education", "cre", "ncdc-asc-cre-2025", 17, 68, 68, 17},
		{"Entrepreneurship Education", "entrepreneurship-education", "ent", "ncdc-asc-entrepreneurship-2025", 14, 40, 0, 14},
		{"Geography", "geography", "geo", "ncdc-asc-geography-2025", 14, 75, 75, 14},
		{"General Paper", "general-paper", "gp", "ncdc-asc-general-paper-2025", 5, 18, 18, 0},
	} {
		t.Run(c.subject, func(t *testing.T) {
			w := testkit.New(t)
			ctx := context.Background()
			tx, err := w.Pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = tx.Rollback(ctx) })
			for _, class := range []string{"s5", "s6"} {
				name := "data/ug-advanced-secondary/" + class + "/" + c.file + ".yaml"
				f, err := Load(name)
				if err != nil {
					t.Fatal(err)
				}
				if _, err := Import(ctx, tx, name, f); err != nil {
					t.Fatalf("import %s: %v", name, err)
				}
			}
			codes := "^s[56]-" + c.code + "-"
			var official, traced, outcomes, untagged, placed, aoi, onBases int
			err = tx.QueryRow(ctx, `
				SELECT
				  (SELECT count(*) FROM curriculum_topic t
				    JOIN curriculum_curriculumversion v ON v.id = t.version_id
				    JOIN curriculum_educationlevel l ON l.id = v.education_level_id
				    WHERE t.code ~ $1 AND v.basis = 'official' AND v.status = 'active' AND v.version_label = 'Curriculum 2025'
				      AND l.name = 'Advanced Secondary'),
				  (SELECT count(*) FROM curriculum_topic t JOIN curriculum_source_documents d ON d.id = t.source_document_id
				    WHERE t.code ~ $1 AND d.code = $2 AND d.status = 'verified' AND t.source_pages <> ''),
				  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id WHERE t.code ~ $1),
				  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
				    WHERE t.code ~ $1 AND cardinality(c.kinds) = 0),
				  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
				    WHERE t.code ~ $1 AND c.subtopic_id IS NOT NULL),
				  (SELECT count(*) FROM learning_activities WHERE syllabus_code ~ $1),
				  (SELECT count(*) FROM learning_activities a JOIN assessment_rubrics r ON r.id = a.rubric_id
				    WHERE a.syllabus_code ~ $1 AND a.kind = 'integration' AND a.origin = 'maple' AND a.status = 'published'
				      AND r.score_grid IS NULL AND jsonb_array_length(r.bases) BETWEEN 4 AND 6
				      AND (EXISTS (SELECT 1 FROM learning_activity_topics lt
				        JOIN curriculum_topic_constructs tc ON tc.topic_id = lt.topic_id AND tc.construct_id = a.construct_id
				        WHERE lt.activity_id = a.id)
				      OR (a.construct_id IS NULL AND EXISTS (SELECT 1 FROM learning_activity_topics lt WHERE lt.activity_id = a.id)
				        AND NOT EXISTS (SELECT 1 FROM learning_activity_topics lt
				          JOIN curriculum_topic_constructs tc ON tc.topic_id = lt.topic_id WHERE lt.activity_id = a.id))))`, codes, c.source).
				Scan(&official, &traced, &outcomes, &untagged, &placed, &aoi, &onBases)
			if err != nil {
				t.Fatal(err)
			}
			if official != c.topics || traced != c.topics || outcomes != c.outcomes || untagged != 0 || placed != c.placed {
				t.Fatalf("%d official, %d traced topics; %d outcomes (%d untagged, %d under a subtopic); want %d, %d, %d, 0, %d",
					official, traced, outcomes, untagged, placed, c.topics, c.topics, c.outcomes, c.placed)
			}
			// Each of Maple's items is published on bases of assessment for a construct of its topic, or for none
			// while its subject's guideline is awaited and its topic has no constructs.
			if aoi != c.items || onBases != c.items {
				t.Fatalf("%d activities, %d of them published on bases for their topic's construct or none; want %d", aoi, onBases, c.items)
			}
		})
	}
}

func assertOfficialImport(t *testing.T, file, code, source string, wantTopics int) {
	t.Helper()
	w := testkit.New(t)
	ctx := context.Background()
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })

	topics, outcomes, projects := 0, 0, 0
	for _, class := range []string{"s1", "s2", "s3", "s4"} {
		name := "data/ug-lower-secondary/" + class + "/" + file + ".yaml"
		f, err := Load(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := Import(ctx, tx, name, f); err != nil {
			t.Fatalf("import %s: %v", name, err)
		}
		topics += len(f.Topics)
		outcomes += outcomeCount(f)
		projects += len(f.Projects)
	}

	topicCodes := "^s[1-4]-" + code + "-"
	var official, traced, gotOutcomes, untagged, aoi, proj int
	err = tx.QueryRow(ctx, `
		SELECT
		  (SELECT count(*) FROM curriculum_topic t
		    JOIN curriculum_curriculumversion v ON v.id = t.version_id
		    JOIN curriculum_educationlevel l ON l.id = v.education_level_id
		    WHERE t.code ~ $1 AND v.basis = 'official' AND l.name = 'Lower Secondary'),
		  (SELECT count(*) FROM curriculum_topic t JOIN curriculum_source_documents d ON d.id = t.source_document_id
		    WHERE t.code ~ $1 AND d.code = $2 AND d.status = 'verified' AND t.source_pages <> ''),
		  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
		    WHERE t.code ~ $1),
		  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
		    WHERE t.code ~ $1 AND cardinality(c.kinds) = 0),
		  (SELECT count(*) FROM learning_activities WHERE syllabus_code ~ ($1 || '.*-aoi$')
		    AND kind = 'integration' AND origin = 'maple' AND status = 'published'),
		  (SELECT count(*) FROM learning_activities WHERE syllabus_code ~ ($1 || 'project-')
		    AND kind = 'project' AND origin = 'maple' AND status = 'published')`, topicCodes, source).
		Scan(&official, &traced, &gotOutcomes, &untagged, &aoi, &proj)
	if err != nil {
		t.Fatal(err)
	}
	if topics != wantTopics || official != topics || traced != topics {
		t.Fatalf("%d topics in the files, %d on the official framework, %d traced to %s; want %d of each",
			topics, official, traced, source, wantTopics)
	}
	if gotOutcomes != outcomes || untagged != 0 || aoi != topics || proj != projects || projects < 4 {
		t.Fatalf("stored %d outcomes (%d untagged), %d Activities of Integration, %d projects; want %d, 0, %d, %d (at least 4)",
			gotOutcomes, untagged, aoi, proj, outcomes, topics, projects)
	}
	rows, err := tx.Query(ctx, `SELECT id FROM learning_activities WHERE syllabus_code ~ $1`, topicCodes)
	if err != nil {
		t.Fatal(err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(tx)
	for _, id := range ids {
		if a, err := q.ActivityByID(ctx, id); err != nil || !a.OutcomesVerified {
			t.Errorf("activity %d assesses outcomes from the held syllabus: verified %v, %v", id, a.OutcomesVerified, err)
		}
	}
}

func outcomeCount(f File) int {
	n := 0
	for _, t := range f.Topics {
		n += len(t.Outcomes)
	}
	return n
}

func projectsWithout(projects []Project, topic string) []Project {
	var out []Project
	for _, p := range projects {
		if !slices.Contains(p.Topics, topic) {
			out = append(out, p)
		}
	}
	return out
}

func assertStored(t *testing.T, ctx context.Context, tx pgx.Tx, topics, outcomes, projects int) {
	t.Helper()
	var gotTopics, gotOutcomes, untagged, elements, aoi, proj int
	err := tx.QueryRow(ctx, `
		SELECT
		  (SELECT count(*) FROM curriculum_topic t JOIN curriculum_curriculumversion v ON v.id = t.version_id
		    WHERE v.basis = 'maple_adaptation' AND t.code LIKE 'p7-mtc-%'),
		  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
		    WHERE t.code LIKE 'p7-mtc-%'),
		  (SELECT count(*) FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id
		    WHERE t.code LIKE 'p7-mtc-%' AND cardinality(c.kinds) = 0),
		  (SELECT count(*) FROM curriculum_topic_elements e JOIN curriculum_topic t ON t.id = e.topic_id
		    WHERE t.code LIKE 'p7-mtc-%'),
		  (SELECT count(*) FROM learning_activities WHERE syllabus_code LIKE 'p7-mtc-%-aoi'
		    AND kind = 'integration' AND origin = 'maple' AND status = 'published'),
		  (SELECT count(*) FROM learning_activities WHERE syllabus_code LIKE 'p7-mtc-project-%'
		    AND kind = 'project' AND origin = 'maple' AND status = 'published')`).
		Scan(&gotTopics, &gotOutcomes, &untagged, &elements, &aoi, &proj)
	if err != nil {
		t.Fatal(err)
	}
	if gotTopics != topics || gotOutcomes != outcomes || aoi != topics || proj != projects {
		t.Fatalf("stored %d topics, %d outcomes, %d activities of integration, %d projects; want %d, %d, %d, %d",
			gotTopics, gotOutcomes, aoi, proj, topics, outcomes, topics, projects)
	}
	if untagged != 0 || elements == 0 {
		t.Fatalf("%d outcomes have no kinds and topics have %d elements", untagged, elements)
	}
}

// A group of the school's choice is kept on each of its topics with its name and how many a school picks, and a
// topic's optional subtopics are marked; taking a topic out of its group on a later import clears it.
func TestImportKeepsTheSchoolsChoices(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	f, err := Load(p7Maths)
	if err != nil {
		t.Fatal(err)
	}
	f.Choices = []Choice{{Code: "p7-mtc-either", Name: "One of two topics", Pick: 1}}
	for i := range 2 {
		f.Topics[i].Choice, f.Topics[i].Term, f.Topics[i].Periods = "p7-mtc-either", 1, 12
	}
	for i := range f.Topics[0].Subtopics {
		f.Topics[0].Subtopics[i].Optional = true
	}
	if err := f.Validate(); err != nil {
		t.Fatal(err)
	}
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := Import(ctx, tx, p7Maths, f); err != nil {
		t.Fatalf("import: %v", err)
	}
	choiceOf := func(code string) (group, name string, pick int) {
		t.Helper()
		if err := tx.QueryRow(ctx, `SELECT COALESCE(choice_group, ''), COALESCE(choice_name, ''), COALESCE(choice_pick, 0)
			FROM curriculum_topic WHERE code = $1`, code).Scan(&group, &name, &pick); err != nil {
			t.Fatal(err)
		}
		return group, name, pick
	}
	for _, topic := range f.Topics[:2] {
		if g, n, p := choiceOf(topic.Code); g != "p7-mtc-either" || n != "One of two topics" || p != 1 {
			t.Errorf("%s is kept as %q %q %d", topic.Code, g, n, p)
		}
	}
	if g, _, _ := choiceOf(f.Topics[2].Code); g != "" {
		t.Errorf("%s is in no group, got %q", f.Topics[2].Code, g)
	}
	var optional, all int
	if err := tx.QueryRow(ctx, `SELECT count(*) FILTER (WHERE s.optional), count(*) FROM curriculum_subtopic s
		JOIN curriculum_topic t ON t.id = s.topic_id WHERE t.code = $1`, f.Topics[0].Code).Scan(&optional, &all); err != nil {
		t.Fatal(err)
	}
	if all == 0 || optional != all {
		t.Errorf("%d of %d subtopics are optional, want all", optional, all)
	}

	plain, err := Load(p7Maths)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Import(ctx, tx, p7Maths, plain); err != nil {
		t.Fatalf("import again: %v", err)
	}
	if g, n, p := choiceOf(f.Topics[0].Code); g != "" || n != "" || p != 0 {
		t.Errorf("a topic taken out of its group is still kept as %q %q %d", g, n, p)
	}
}

// Each subject guideline's constructs are stored with Curriculum 2025 (N5b, docs/curriculum-ncdc.md section 11), as
// many as the Assessment Framework's Table 1 counts except where the guideline prints another number (NR14), and
// every imported topic of a subject with a guideline belongs to the constructs its linkage table gives it (NR12).
// Subjects whose guideline is not held link nothing.
func TestImportLinksAdvancedSecondaryTopicsToTheirGuidelinesConstructs(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })

	rows, err := tx.Query(ctx, `
		SELECT s.code, count(c.id), a.constructs
		FROM curriculum_subject_assessments a
		JOIN curriculum_subject s ON s.id = a.subject_id
		JOIN curriculum_curriculumversion v ON v.id = a.version_id AND v.version_label = 'Curriculum 2025'
		LEFT JOIN curriculum_assessment_constructs c ON c.version_id = a.version_id AND c.subject_id = a.subject_id
		GROUP BY s.code, a.constructs`)
	if err != nil {
		t.Fatal(err)
	}
	stored := map[string][2]int{}
	for rows.Next() {
		var code string
		var n, table1 int
		if err := rows.Scan(&code, &n, &table1); err != nil {
			t.Fatal(err)
		}
		stored[code] = [2]int{n, table1}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	guidelines := map[string]int{"AGR": 4, "BIO": 4, "CHE": 4, "CRE": 5, "CT": 3, "ECO": 4, "FN": 3, "SICT": 4, "LIT": 2, "PMATH": 5}
	for code, got := range stored {
		want, held := guidelines[code]
		if !held {
			want = 0 // constructs await the subject's guideline
		}
		if got[0] != want {
			t.Errorf("%s: %d constructs stored, want %d", code, got[0], want)
		}
		if held && got[0] != got[1] && code != "AGR" && code != "FN" {
			t.Errorf("%s: %d constructs, but Table 1 counts %d and no review note explains it", code, got[0], got[1])
		}
	}

	for _, c := range []struct {
		file, code string
		links      int // topic-construct links; a topic in two constructs counts twice
	}{
		{"agriculture", "agr", 13}, {"biology", "bio", 12}, {"chemistry", "che", 13},
		{"christian-religious-education", "cre", 17}, {"clothing-and-textiles", "cat", 9}, {"economics", "eco", 11},
		{"food-and-nutrition", "fdn", 16}, {"entrepreneurship-education", "ent", 0}, {"geography", "geo", 0},
		{"general-paper", "gp", 0},
	} {
		for _, class := range []string{"s5", "s6"} {
			name := "data/ug-advanced-secondary/" + class + "/" + c.file + ".yaml"
			f, err := Load(name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := Import(ctx, tx, name, f); err != nil {
				t.Fatalf("import %s: %v", name, err)
			}
		}
		var links, unlinked int
		if err := tx.QueryRow(ctx, `
			SELECT (SELECT count(*) FROM curriculum_topic_constructs l JOIN curriculum_topic t ON t.id = l.topic_id
			         JOIN curriculum_assessment_constructs k ON k.id = l.construct_id AND k.subject_id = t.subject_id
			         WHERE t.code ~ $1),
			       (SELECT count(*) FROM curriculum_topic t WHERE t.code ~ $1
			         AND NOT EXISTS (SELECT 1 FROM curriculum_topic_constructs l WHERE l.topic_id = t.id))`,
			"^s[56]-"+c.code+"-").Scan(&links, &unlinked); err != nil {
			t.Fatal(err)
		}
		if links != c.links || (c.links > 0 && unlinked != 0) {
			t.Errorf("%s: %d links to its own subject's constructs, %d topics in none; want %d and none", c.file, links, unlinked, c.links)
		}
	}

	const bio = "data/ug-advanced-secondary/s5/biology.yaml"
	f, err := Load(bio)
	if err != nil {
		t.Fatal(err)
	}
	f.Topics[0].Constructs = []int{9}
	if _, err := Import(ctx, tx, bio, f); err == nil || !strings.Contains(err.Error(), "no assessment construct 9") {
		t.Errorf("a construct the guideline does not set is refused before anything is written: %v", err)
	}
}
