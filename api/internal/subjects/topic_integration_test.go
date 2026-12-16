package subjects

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// topicWorld adds to the library world what a topic workspace draws on: an outcome of Fractions, reviews and
// mappings of catalogue items, and past paper questions mapped to Fractions.
type topicWorld struct {
	libraryWorld
	book, notes, misplaced, hidden string
	outcome                        int64
	papers                         []int64
}

func newTopicWorld(t *testing.T) topicWorld {
	t.Helper()
	tw := topicWorld{libraryWorld: newLibraryWorld(t)}
	l := tw.libraryWorld
	tw.book, tw.notes, _ = l.catalogue()
	version := l.scalar(`SELECT id FROM curriculum_curriculumversion WHERE is_active ORDER BY id LIMIT 1`)
	tw.outcome = l.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Adds fractions with the same denominator', 'F1', $1, $2) RETURNING id`, version, l.topics[0])
	l.scalar(`INSERT INTO curriculum_topiccompetency (description, code, curriculum_version_id, topic_id)
		VALUES ('Orders decimals', '', $1, $2) RETURNING id`, version, l.topics[1])
	tw.misplaced = l.item("Filed under Fractions by mistake", "notes", "global", "published", l.maths, l.level, l.topics[0], nil)
	other := l.w.School("A school the learner isn't in")
	tw.hidden = l.item("Another school's Fractions notes", "notes", "institution", "published", l.maths, l.level, nil, other)

	review := func(item, status string) {
		l.exec(`INSERT INTO resource_alignments (content_item_id, curriculum_version_id, status) VALUES ($1::uuid, $2, $3)`, item, version, status)
	}
	mapItem := func(item, kind, label, pages string, outcomes ...int64) {
		id := l.scalar(`INSERT INTO resource_curriculum_mappings (content_item_id, curriculum_version_id, class_level_id, subject_id, topic_id,
			part_kind, part_label, pages) VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
			item, version, l.level, l.maths, l.topics[0], kind, label, pages)
		for _, o := range outcomes {
			l.exec(`INSERT INTO resource_mapping_competencies (mapping_id, competency_id) VALUES ($1, $2)`, id, o)
		}
	}
	// The notes are on Decimals in the catalogue, but a reviewer mapped their second chapter to Fractions.
	review(tw.notes, "partially_aligned")
	mapItem(tw.notes, "chapter", "Chapter 2: Fractions as decimals", "10-14", tw.outcome)
	review(tw.misplaced, "misclassified")
	mapItem(tw.hidden, "whole", "", "")

	paper := func(year int, published bool, label, status string) {
		id := l.scalar(`INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, flag, total_marks,
			duration, questions, files, formulae, free_question, published, updated_at, paper_label)
			VALUES ('uneb-uce', $1, $2, 'Mathematics Paper 1', 'UNEB', 'UCE (S4)', 'Mathematics', 'UCE (S4)', '', 100,
			'2 hours', 10, '', '{}', '{}', $3, now(), $4) RETURNING id`, fmt.Sprintf("topic-test-%d", l.learner), year, published, label)
		tw.papers = append(tw.papers, id)
		if status != "" {
			l.exec(`INSERT INTO resource_alignments (past_paper_id, curriculum_version_id, status) VALUES ($1, $2, $3)`, id, version, status)
		}
		m := l.scalar(`INSERT INTO resource_curriculum_mappings (past_paper_id, curriculum_version_id, class_level_id, subject_id, topic_id,
			part_kind, part_label, pages, marks) VALUES ($1, $2, $3, $4, $5, 'question', 'Question 3', '4', 6) RETURNING id`,
			id, version, l.level, l.maths, l.topics[0])
		l.exec(`INSERT INTO resource_mapping_competencies (mapping_id, competency_id) VALUES ($1, $2)`, m, tw.outcome)
	}
	paper(2019, true, "legacy", "aligned")
	paper(2018, false, "legacy", "")
	paper(2017, true, "unclassified", "archived")

	// Registered after the library world's, so it runs first: the mappings go before their items and topics.
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM past_papers WHERE id = ANY($1)`, tw.papers)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM resource_alignments WHERE content_item_id IN (SELECT id FROM resources_contentitem WHERE subject_id = $1)`, l.maths)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM resource_curriculum_mappings WHERE subject_id = $1`, l.maths)
		_, _ = l.w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE topic_id = ANY($1)`, l.topics[:])
	})
	return tw
}

func (tw topicWorld) topicPath(topic int64) string {
	return fmt.Sprintf("class-%d/topics/%d/", tw.class, topic)
}

func TestATopicWorkspaceGathersItsOutcomesLessonsResourcesAndPastPaperQuestions(t *testing.T) {
	tw := newTopicWorld(t)

	code, body := tw.get(tw.learner, tw.topicPath(tw.topics[0]))
	if code != http.StatusOK {
		t.Fatalf("GET topic = %d %v", code, body)
	}
	if topic, _ := body["topic"].(map[string]any); topic["name"] != "Fractions" {
		t.Errorf("the topic: %v", body["topic"])
	}
	if subject, _ := body["subject"].(map[string]any); subject["key"] != fmt.Sprintf("class-%d", tw.class) {
		t.Errorf("the subject it belongs to: %v", body["subject"])
	}
	outcomes := list(body["outcomes"])
	if len(outcomes) != 1 || outcomes[0]["description"] != "Adds fractions with the same denominator" || outcomes[0]["code"] != "F1" {
		t.Errorf("the topic's own outcomes, not Decimals': %v", outcomes)
	}
	if body["verified"] != false {
		t.Errorf("no syllabus is held, so the outcomes await verification: %v", body["verified"])
	}
	lessons := list(body["lessons"])
	if len(lessons) != 1 || lessons[0]["title"] != "Halves and Quarters" {
		t.Errorf("only the topic's lessons: %v", lessons)
	}

	resources := list(body["resources"])
	if len(resources) != 2 {
		t.Fatalf("the notes mapped here and the book filed here; not the misclassified notes nor another school's: %v", resources)
	}
	notes, book := resources[0], resources[1]
	if notes["id"] != tw.notes || notes["alignment"] != "partially_aligned" {
		t.Errorf("a reviewed resource comes before an unreviewed one, with its status: %v", notes)
	}
	parts := list(notes["parts"])
	if len(parts) != 1 || parts[0]["kind"] != "chapter" || parts[0]["label"] != "Chapter 2: Fractions as decimals" || parts[0]["pages"] != "10-14" {
		t.Errorf("the part mapped to the topic: %v", parts)
	}
	if covers, _ := notes["outcomes"].([]any); len(covers) != 1 || covers[0] != float64(tw.outcome) {
		t.Errorf("the outcomes it covers: %v", notes["outcomes"])
	}
	if book["id"] != tw.book || book["alignment"] != "unverified" || len(list(book["parts"])) != 0 {
		t.Errorf("a resource filed under the topic but never reviewed is unverified: %v", book)
	}

	questions := list(body["questions"])
	if len(questions) != 1 {
		t.Fatalf("one question: not an unpublished paper's nor an archived paper's: %v", questions)
	}
	q := questions[0]
	paper, _ := q["paper"].(map[string]any)
	if paper["year"] != float64(2019) || paper["board"] != "uneb-uce" || paper["label"] != "legacy" || paper["title"] != "Mathematics Paper 1" {
		t.Errorf("the paper it comes from, with its label: %v", paper)
	}
	if q["label"] != "Question 3" || q["pages"] != "4" || q["marks"] != float64(6) {
		t.Errorf("the question, its page and marks: %v", q)
	}
	if covers, _ := q["outcomes"].([]any); len(covers) != 1 {
		t.Errorf("the outcomes the question tests: %v", q["outcomes"])
	}
}

func TestATopicWorkspaceIsOnlyForTheLearnersOwnSubjectsTopics(t *testing.T) {
	tw := newTopicWorld(t)
	stranger := tw.scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Plants', 1, $1, $2) RETURNING id`, tw.level, tw.science)
	t.Cleanup(func() {
		_, _ = tw.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topic WHERE id = $1`, stranger)
	})

	if code, body := tw.get(tw.learner, tw.topicPath(stranger)); code != http.StatusNotFound {
		t.Errorf("another subject's topic is not this subject's: %d %v", code, body)
	}
	if code, body := tw.get(tw.learner, fmt.Sprintf("class-%d/topics/x/", tw.class)); code != http.StatusNotFound {
		t.Errorf("a topic id is a number: %d %v", code, body)
	}
	if code, body := tw.get(tw.teacher, tw.topicPath(tw.topics[0])); code != http.StatusForbidden {
		t.Errorf("the workspace is for learners: %d %v", code, body)
	}
	code, body := tw.get(tw.learner, tw.topicPath(tw.topics[1]))
	if code != http.StatusOK {
		t.Fatalf("GET Decimals = %d %v", code, body)
	}
	if r := list(body["resources"]); len(r) != 0 {
		t.Errorf("the notes are filed under Decimals but a reviewer mapped them only to Fractions: %v", r)
	}
	if q := list(body["questions"]); len(q) != 0 {
		t.Errorf("no question is mapped to Decimals: %v", q)
	}
}

// A topic imported from a syllabus Maple holds (docs/curriculum-primary.md) is verified and says where it sits: the
// competency, the term and periods, and the pages of the source it was adapted from, labelled as Maple's adaptation.
func TestATopicFromAHeldSyllabusSaysWhereItSits(t *testing.T) {
	tw := newTopicWorld(t)
	l := tw.libraryWorld
	topic := l.topics[1]
	l.exec(`UPDATE curriculum_topic SET version_id = (SELECT id FROM curriculum_curriculumversion WHERE basis = 'maple_adaptation'),
		code = 'test-topic-' || id, term = 2, periods = 16, strand = 'Number', competency = 'Uses decimals to solve problems at home and in trade.',
		source_document_id = (SELECT id FROM curriculum_source_documents WHERE code = 'ncdc-p7-set-one-2012'), source_pages = '149–151'
		WHERE id = $1`, topic)

	code, body := tw.get(tw.learner, tw.topicPath(topic))
	if code != http.StatusOK {
		t.Fatalf("GET topic = %d %v", code, body)
	}
	if body["verified"] != true {
		t.Errorf("a topic from a held syllabus is verified: %v", body["verified"])
	}
	syllabus, _ := body["syllabus"].(map[string]any)
	for field, want := range map[string]any{
		"basis": "maple_adaptation", "curriculum": "Maple Primary CBC adaptation", "competency": "Uses decimals to solve problems at home and in trade.",
		"term": float64(2), "periods": float64(16), "strand": "Number", "source": "Primary Seven Curriculum, Set One",
		"pages": "149–151",
	} {
		if syllabus[field] != want {
			t.Errorf("syllabus %s = %v, want %v", field, syllabus[field], want)
		}
	}

	_, subject := tw.get(tw.learner, fmt.Sprintf("class-%d/", tw.class))
	topics := list(subject["topics"])
	if len(topics) != 2 || topics[0]["id"] != float64(topic) {
		t.Fatalf("the held syllabus's topics come first, then any others: %v", topics)
	}
	if topics[0]["strand"] != "Number" || topics[1]["strand"] != "" {
		t.Errorf("a topic names its strand, or none: %v", topics)
	}

	if syllabus["choice"] != nil || topics[0]["school_choice"] != "" {
		t.Errorf("a topic every school teaches leaves nothing to choose: %v %v", syllabus["choice"], topics[0]["school_choice"])
	}

	// Made one of a group of the school's choice (migration 00076), it names the group and its topics, here and in
	// the subject's list.
	l.exec(`UPDATE curriculum_topic SET choice_group = 'test-games', choice_name = 'Two games of the school''s choice', choice_pick = 2
		WHERE id = $1`, topic)
	_, chosen := tw.get(tw.learner, tw.topicPath(topic))
	choice, _ := chosen["syllabus"].(map[string]any)["choice"].(map[string]any)
	if choice["kind"] != "topic" || choice["name"] != "Two games of the school's choice" || choice["pick"] != float64(2) ||
		len(choice["options"].([]any)) != 1 {
		t.Errorf("the topic names its group of the school's choice: %v", choice)
	}
	_, subject = tw.get(tw.learner, fmt.Sprintf("class-%d/", tw.class))
	if list(subject["topics"])[0]["school_choice"] != "Two games of the school's choice" {
		t.Errorf("the subject's list names the group: %v", subject["topics"])
	}

	// A topic names the end-of-cycle assessment constructs it counts towards (phase N5b), none on a curriculum that
	// sets none. The test borrows a Biology construct only to see a link carried.
	if syllabus["constructs"] != nil {
		t.Errorf("a topic of a curriculum without constructs names none: %v", syllabus["constructs"])
	}
	l.exec(`INSERT INTO curriculum_topic_constructs (topic_id, construct_id) SELECT $1, k.id FROM curriculum_assessment_constructs k
		JOIN curriculum_subject s ON s.id = k.subject_id WHERE s.code = 'BIO' AND k.number = 2`, topic)
	_, linked := tw.get(tw.learner, tw.topicPath(topic))
	constructs, _ := linked["syllabus"].(map[string]any)["constructs"].(map[string]any)
	items, _ := constructs["items"].([]any)
	if len(items) != 1 || constructs["awaiting"] != float64(0) {
		t.Fatalf("the topic names the construct it counts towards: %v", constructs)
	}
	if c := items[0].(map[string]any); c["number"] != float64(2) || c["name"] != "Plant physiology and adaptation" {
		t.Errorf("a construct is named with its number: %v", c)
	}

	_, other := tw.get(tw.learner, tw.topicPath(tw.topics[0]))
	if other["verified"] != false || other["syllabus"] != nil {
		t.Errorf("a topic no held syllabus gives has no syllabus: %v %v", other["verified"], other["syllabus"])
	}
}

// TestATopicWorkspaceListsTheTopicsOwnActivitiesProjectsAndPracticals: the learning journey's later steps open the
// Activities of Integration, projects and practicals written on the topic, never another topic's.
func TestATopicWorkspaceListsTheTopicsOwnActivitiesProjectsAndPracticals(t *testing.T) {
	aw := newActivityWorld(t)
	post := func(body map[string]any) int64 {
		code, created := aw.staff(aw.teacher2, http.MethodPost, "", body)
		if code != http.StatusCreated {
			t.Fatalf("POST activity = %d %v", code, created)
		}
		return num(created["id"])
	}
	water := post(aw.water(true))
	garden := post(aw.garden("individual", true))
	boiling := post(aw.boiling(true))
	elsewhere := aw.water(true)
	elsewhere["title"], elsewhere["topic_ids"], elsewhere["competency_ids"] = "Rounding a shop's prices", []int64{aw.topics[1]}, []int64{aw.outcomes[1]}
	rubric, _ := elsewhere["rubric"].(map[string]any)
	criteria, _ := rubric["criteria"].([]any)
	first, _ := criteria[0].(map[string]any)
	first["competency_id"] = aw.outcomes[1]
	post(elsewhere)
	post(aw.water(false)) // a draft is never shown to a learner

	code, body := aw.get(aw.learner, fmt.Sprintf("class-%d/topics/%d/", aw.class, aw.topics[0]))
	if code != http.StatusOK {
		t.Fatalf("GET topic = %d %v", code, body)
	}
	ids := func(key string) []int64 {
		var out []int64
		for _, a := range list(body[key]) {
			out = append(out, num(a["id"]))
		}
		return out
	}
	if got := ids("activities"); len(got) != 1 || got[0] != water {
		t.Errorf("the topic's published Activity of Integration only: %v", body["activities"])
	}
	if got := ids("projects"); len(got) != 1 || got[0] != garden {
		t.Errorf("the topic's project: %v", body["projects"])
	}
	if got := ids("practicals"); len(got) != 1 || got[0] != boiling {
		t.Errorf("the topic's practical: %v", body["practicals"])
	}
	if a := list(body["activities"]); len(a) == 1 && a[0]["attempt_status"] != "" {
		t.Errorf("not started yet: %v", a[0])
	}
}
