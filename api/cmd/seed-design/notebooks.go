package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The audit brief's worked journey (section 10): a Senior One Business Arithmetic class whose teacher sets the notebooks
// question, marks it, gives two learners with the same mark different study, and sets a fresh check. It stands today at
// the fresh check, not yet handed in, so the rest can be walked through in the app. Everything a teacher, a learner or a
// parent did is done through Maple's API. The questions and answers are Maple's own sample content.

const (
	notebooksClass = "Mathematics West"
	notebooksTopic = "s1-math-13"
	outcomeProfit  = notebooksTopic + "-a"
	outcomePercent = notebooksTopic + "-b"
	outcomeSimple  = notebooksTopic + "-c"
	// notebooksBook is the pilot school's page on counting every cost, which one learner is given to read.
	notebooksBook    = "Counting Every Cost"
	notebooksBlobDir = "library/design-notebooks/"
	notebooksMax     = 20
)

// Expenditure is 10 × 2,000 + 5,000 = 25,000, sales 10 × 3,000 = 30,000, profit 5,000 and the return 20%. With transport
// at 10,000 the expenditure is 30,000 and the profit is nothing.
const (
	notebooksTitle = "The school club's notebooks"
	notebooksTask  = "A school club buys 10 notebooks at UGX 2,000 each and pays UGX 5,000 in total to bring them to school. It sells all 10 at UGX 3,000 each.\n\n" +
		"1. Work out what the club spends, what it receives and its profit.\n2. Write the profit as a percentage of what the club spends.\n" +
		"3. Transport may cost twice as much next time. Say what the club should do, and show the working behind your advice."
	// The fresh check: cost 12 × 1,000 + 3,000 = 15,000, sales 18,000, profit 3,000 and the return 20%.
	freshTitle = "Twelve pens for the tuck shop"
	freshTask  = "A tuck shop buys 12 pens at UGX 1,000 each and pays UGX 3,000 for delivery. It sells all 12 at UGX 1,500 each.\n\n" +
		"Work out the profit, and the profit as a percentage of what the shop spends. Explain in a sentence why you divided by the number you chose."
)

// notebooksRubric is each criterion's marks out of 20 and the outcome a level on it speaks for.
var notebooksRubric = []struct {
	id, name, description, outcome string
	marks                          int
}{
	{"cost", "Counts every cost", "Finds what is spent, what is received and the profit.", outcomeProfit, 8},
	{"percent", "Profit as a percentage", "Divides the profit by what was spent.", outcomePercent, 8},
	{"advice", "Advice when a cost changes", "Works the change through and gives advice that follows from it.", "", 4},
}

// notebooksLearner is a learner of the class, what they handed in and how it was marked. One with no answer handed
// nothing in.
type notebooksLearner struct {
	key, name        string
	solution, answer string
	points           map[string]int
	levels           map[string]string
	feedback         string
}

var notebooksLearners = []notebooksLearner{
	{key: "notebooks_amina", name: "Amina Nabirye",
		solution: "10 × 2,000 = 20,000. 10 × 3,000 = 30,000. 30,000 − 20,000 = 10,000 profit. 10,000 ÷ 20,000 × 100 = 50%. If transport doubles the club should still sell because the profit is high.",
		answer:   "UGX 10,000 profit, which is 50%",
		points:   map[string]int{"cost": 3, "percent": 8, "advice": 1}, levels: map[string]string{"cost": levelDev, "percent": levelDemo},
		feedback: "You divided the profit by what the club spent, which is right. One cost is missing from what it spent. Read the question again and list everything the club paid for."},
	{key: "notebooks_joel", name: "Joel Mugisha",
		solution: "Spent 20,000 + 5,000 = 25,000. Received 30,000. Profit 5,000. 5,000 ÷ 30,000 × 100 = 16.67%. With transport at 10,000 they spend 30,000 and get 30,000.",
		answer:   "UGX 5,000 profit, which is 16.67%",
		points:   map[string]int{"cost": 8, "percent": 2, "advice": 2}, levels: map[string]string{"cost": levelDemo, "percent": levelFurther},
		feedback: "You counted every cost. The percentage compares the profit with what was spent, not with what was received. Say what the club should do when nothing is left over."},
	{key: "notebooks_ruth", name: "Ruth Akello",
		solution: "Spent 10 × 2,000 + 5,000 = 25,000. Received 30,000. Profit 5,000. 5,000 ÷ 25,000 × 100 = 20%. If transport is 10,000 the club spends 30,000 and makes nothing, so it should buy more notebooks on one trip or sell above 3,000.",
		answer:   "UGX 5,000 profit, which is 20%",
		points:   map[string]int{"cost": 8, "percent": 8, "advice": 4}, levels: map[string]string{"cost": levelDemo, "percent": levelDemo},
		feedback: "Every cost is counted and your advice follows from your figures."},
	{key: "notebooks_sam", name: "Sam Wekesa"},
}

// notebooksExercise is one of Maple's own exercises on the topic, practising one outcome.
type notebooksExercise struct {
	title, outcome string
	questions      []map[string]any
}

// asInt64 is an id in an answer of the API's.
func asInt64(v any) int64 { return int64(asInt(v)) }

func choice(prompt string, answer int, explanation string, options ...string) map[string]any {
	return map[string]any{"type": "multiple_choice", "style": "foundation", "prompt": prompt, "options": options, "answer": answer, "explanation": explanation, "marks": 1}
}

func amount(prompt string, number, tolerance float64, unit, explanation string) map[string]any {
	return map[string]any{"type": "calculation", "style": "foundation", "prompt": prompt, "number": number, "tolerance": tolerance, "unit": unit, "explanation": explanation, "marks": 1}
}

var notebooksExercises = []notebooksExercise{
	{"Count every cost first", outcomeProfit, []map[string]any{
		choice("Sarah buys 6 mangoes for UGX 3,000 and pays UGX 1,000 for the taxi that brings them. What has she spent?", 2,
			"Both payments are made before anything is sold: 3,000 + 1,000 = 4,000.", "UGX 2,000", "UGX 3,000", "UGX 4,000", "UGX 6,000"),
		amount("She sells all 6 mangoes at UGX 800 each. What is her profit?", 800, 0, "UGX", "She receives 6 × 800 = 4,800, and 4,800 − 4,000 = 800."),
		amount("A tailor buys cloth for UGX 45,000 and thread for UGX 5,000, and sells the dress for UGX 42,000. What is the loss?", 8000, 0, "UGX", "50,000 is spent and 42,000 received, so 8,000 is lost."),
	}},
	{"Profit out of what you spent", outcomePercent, []map[string]any{
		choice("A trader spends UGX 40,000 and makes a profit of UGX 10,000. Which working gives the percentage profit?", 1,
			"The profit is compared with what was spent.", "10,000 ÷ 50,000 × 100", "10,000 ÷ 40,000 × 100", "40,000 ÷ 10,000 × 100", "50,000 ÷ 40,000 × 100"),
		amount("Work out that percentage profit.", 25, 0, "%", "10,000 ÷ 40,000 × 100 = 25."),
		amount("Eggs cost UGX 12,000 with transport and are sold for UGX 10,500. What is the percentage loss?", 12.5, 0.05, "%", "The loss is 1,500, and 1,500 ÷ 12,000 × 100 = 12.5."),
	}},
	{"Simple interest, one step at a time", outcomeSimple, []map[string]any{
		amount("UGX 200,000 is saved for 1 year at 10% simple interest a year. What interest is earned?", 20000, 0, "UGX", "10% of 200,000 is 20,000."),
		amount("The same money is saved for 3 years at the same rate. What interest is earned?", 60000, 0, "UGX", "Simple interest is the same each year: 3 × 20,000 = 60,000."),
		amount("A loan of UGX 150,000 earns UGX 18,000 simple interest in 1 year. What is the rate?", 12, 0, "%", "18,000 ÷ 150,000 × 100 = 12."),
	}},
}

type notebooks struct {
	p                       *pilot
	teacher, school, class  int64
	level, subject, topic   int64
	outcomes                map[string]int64
	learners                map[string]int64
	exercises               map[string]int64 // by the outcome each practises
	study                   map[string]int64 // what was set, by the learner's key
	assignment, fresh, book string
}

func (s *seeder) seedNotebooks() error {
	p, err := newPilot(s)
	if err != nil {
		return err
	}
	n := &notebooks{p: p, outcomes: map[string]int64{}, learners: map[string]int64{}, exercises: map[string]int64{}, study: map[string]int64{}}
	return steps(n.place, n.people, n.writeExercises, n.storeBook, n.setWork, n.handIn, n.mark, n.setStudy, n.studyBarrier, n.check)
}

// place finds the pilot school, its Mathematics teacher and the topic's outcomes, and makes the class.
func (n *notebooks) place() error {
	s := n.p.s
	var offered int64
	if err := s.pool.QueryRow(s.ctx, `SELECT c.institution_id, c.teacher_id, c.class_level_id, c.institution_subject_id, o.subject_id
		FROM classes_class c JOIN institutions_institution i ON i.id = c.institution_id AND i.name = $1
		JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id ORDER BY c.id LIMIT 1`, pilotSchoolName).
		Scan(&n.school, &n.teacher, &n.level, &offered, &n.subject); err != nil {
		return fmt.Errorf("%s's Mathematics: %w", pilotSchoolName, err)
	}
	rows, err := s.pool.Query(s.ctx, `SELECT c.code, c.id, c.topic_id FROM curriculum_topiccompetency c JOIN curriculum_topic t ON t.id = c.topic_id WHERE t.code = $1`, notebooksTopic)
	if err != nil {
		return fmt.Errorf("the topic's outcomes: %w", err)
	}
	var code string
	var id int64
	if _, err := pgx.ForEachRow(rows, []any{&code, &id, &n.topic}, func() error { n.outcomes[code] = id; return nil }); err != nil {
		return fmt.Errorf("the topic's outcomes: %w", err)
	}
	for _, want := range []string{outcomeProfit, outcomePercent, outcomeSimple} {
		if n.outcomes[want] == 0 {
			return fmt.Errorf("the syllabus has no outcome %s", want)
		}
	}
	n.class, err = s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id, institution_subject_id)
		VALUES ($1, 'institution', true, now(), $2, $3, $4, $5) RETURNING id`, notebooksClass, n.level, n.school, n.teacher, offered)
	if err != nil {
		return fmt.Errorf("the class %s: %w", notebooksClass, err)
	}
	s.classSchool[n.class] = n.school
	return nil
}

// people makes the four learners, who all sign in, and the first one's guardian.
func (n *notebooks) people() error {
	for _, l := range notebooksLearners {
		id, err := n.p.signIn(l.key, l.name, "student")
		if err != nil {
			return err
		}
		if err := n.p.s.member(id, n.school, "student"); err != nil {
			return err
		}
		if err := n.p.s.enrolID(n.class, id); err != nil {
			return err
		}
		n.learners[l.key] = id
	}
	return n.p.guardian(pilotGuardian{key: "notebooks_parent", name: "Sylvia Nabirye", relationship: "mother", consent: "approved", children: []string{notebooksLearners[0].key}})
}

// writeExercises has Maple's administrator publish the topic's exercises, one for each of its outcomes.
func (n *notebooks) writeExercises() error {
	admin, err := n.p.s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, n.p.s.accountEmails["admin"])
	if err != nil {
		return fmt.Errorf("Maple's administrator: %w", err)
	}
	for _, e := range notebooksExercises {
		out, err := n.p.call(admin, http.MethodPost, "/api/v1/activities/exercises/", map[string]any{
			"title": e.title, "instructions": "Write your working on paper, then answer.", "class_level_id": n.level, "subject_id": n.subject,
			"topic_id": n.topic, "outcome_id": n.outcomes[e.outcome], "difficulty": "standard", "questions": e.questions, "publish": true,
		}, 0, http.StatusCreated)
		if err != nil {
			return fmt.Errorf("the exercise %s: %w", e.title, err)
		}
		n.exercises[e.outcome] = asInt64(out["id"])
	}
	return nil
}

// storeBook puts a page of the school's own on counting every cost in its library, with a file that opens.
func (n *notebooks) storeBook() error {
	s := n.p.s
	data := samplePagePDF(notebooksBook, "Before you work out a profit, list everything that was paid for.", "Make two columns: what was bought, and what it cost to get it there.", "Add both columns. That total is what was spent.")
	sum := sha256.Sum256(data)
	key := notebooksBlobDir + hex.EncodeToString(sum[:16])
	if err := mediaBlobs().Put(s.ctx, key, data); err != nil {
		return fmt.Errorf("store %s: %w", notebooksBook, err)
	}
	return pgx.BeginFunc(s.ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(s.ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
			  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
			  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, uploaded_by_id,
			  owner_institution_id, class_level_id, subject_id, topic_id)
			VALUES (gen_random_uuid(), $1, 'How to find everything a trade costs before working out its profit.', 'textbook', 'institution', '',
			  'institution', 'published', 'approved', '', '', '', '', 'none', 'en', 1, false, now(), now(), now(), $2, $3, $4, $5, $6)
			RETURNING id::text`, notebooksBook, n.teacher, n.school, n.level, n.subject, n.topic).Scan(&n.book); err != nil {
			return fmt.Errorf("%s: %w", notebooksBook, err)
		}
		if _, err := tx.Exec(s.ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
			VALUES ($1::uuid, 'application/pdf', $2, $3, $4, $5, $6)`, n.book, len(data), hex.EncodeToString(sum[:]), key, n.teacher, slugOf(notebooksBook)+".pdf"); err != nil {
			return fmt.Errorf("the file of %s: %w", notebooksBook, err)
		}
		return nil
	})
}

// setWork has the teacher set the notebooks question, due in two days, and the fresh check, due in a week.
func (n *notebooks) setWork() error {
	var err error
	if n.assignment, err = n.assign(notebooksTitle, notebooksTask, 2); err != nil {
		return err
	}
	n.fresh, err = n.assign(freshTitle, freshTask, 7)
	return err
}

func (n *notebooks) assign(title, task string, days int) (string, error) {
	rubric := make([]map[string]any, 0, len(notebooksRubric))
	for _, r := range notebooksRubric {
		line := map[string]any{"id": r.id, "criteria": r.name, "description": r.description, "weight": 100 * r.marks / notebooksMax, "levels": 4}
		if r.outcome != "" {
			line["outcome_id"] = n.outcomes[r.outcome]
		}
		rubric = append(rubric, line)
	}
	out, err := n.p.call(n.teacher, http.MethodPost, "/api/v1/assessments/assessment/", map[string]any{
		"title": title, "instructions": task, "max_score": fmt.Sprint(notebooksMax), "is_published": true, "due_at": time.Now().AddDate(0, 0, days).Format(time.RFC3339),
		"builder_config": map[string]any{"format": "homework", "class_ids": []int64{}, "school_class_ids": []int64{n.class}, "rubric": rubric,
			"curriculum": map[string]any{"topic_id": n.topic, "outcome_ids": []int64{n.outcomes[outcomeProfit], n.outcomes[outcomePercent]}}},
	}, 0, http.StatusCreated)
	if err != nil {
		return "", fmt.Errorf("set %s: %w", title, err)
	}
	return fmt.Sprint(asInt64(out["id"])), nil
}

func (n *notebooks) handIn() error {
	for _, l := range notebooksLearners {
		if l.solution == "" {
			continue
		}
		if _, err := n.p.call(n.learners[l.key], http.MethodPost, "/api/v1/learner/assignments/"+n.assignment+"/submit/",
			map[string]any{"solution": l.solution, "final_answer": l.answer}, 0, http.StatusCreated); err != nil {
			return fmt.Errorf("%s hands in: %w", l.name, err)
		}
	}
	return nil
}

func (l notebooksLearner) score() int {
	total := 0
	for _, points := range l.points {
		total += points
	}
	return total
}

// byLine is what was given on each criterion by its place in the rubric, as the marking page sends it: c1 for the first.
func byLine[T any](given map[string]T) map[string]T {
	out := make(map[string]T, len(given))
	for i, r := range notebooksRubric {
		if v, ok := given[r.id]; ok {
			out[fmt.Sprintf("c%d", i+1)] = v
		}
	}
	return out
}

func (n *notebooks) mark() error {
	for _, l := range notebooksLearners {
		if l.solution == "" {
			continue
		}
		submission, err := n.p.s.scalar(`SELECT id FROM assessments_submission WHERE assessment_id = $1::bigint AND student_id = $2`, n.assignment, n.learners[l.key])
		if err != nil {
			return fmt.Errorf("%s's hand-in: %w", l.name, err)
		}
		if _, err := n.p.call(n.teacher, http.MethodPut, fmt.Sprintf("/api/v1/teacher/grading/submissions/%d/", submission),
			map[string]any{"score": l.score(), "feedback": l.feedback, "rubric_scores": byLine(l.points), "levels": byLine(l.levels)}, 0, http.StatusOK); err != nil {
			return fmt.Errorf("mark %s: %w", l.name, err)
		}
	}
	return nil
}

// notebooksStudy is what the teacher sets a learner after marking. The mark was the same for both, so each is given
// study for the criterion that was missed.
type notebooksStudy struct {
	learner, outcome, skill, misconception, goal, note, fallback, parent string
	steps                                                                []string
	minutes                                                              int
}

var (
	costStudy = notebooksStudy{learner: "notebooks_amina", outcome: outcomeProfit, skill: "Counting every cost",
		misconception: "Transport was left out of what was spent.", goal: "List everything paid for before working out a profit.",
		steps:    []string{"Read page 1.", "Make the two columns for the notebooks question.", "Work the profit out again on paper."},
		minutes:  20,
		note:     "Your percentage method is right. This is about the costs.",
		fallback: "Draw two columns in your exercise book, what was bought and what it cost to bring, and fill them in for the notebooks question.",
		parent:   "Amina can compare prices. This week she is practising how delivery changes the total cost. Ask her to compare two imaginary shopping options and explain which is cheaper after delivery. Let her show her method. No purchase is needed."}
	percentStudy = notebooksStudy{learner: "notebooks_joel", outcome: outcomePercent, skill: "Profit as a percentage of what was spent",
		misconception: "The profit was divided by what was received.", goal: "Say which amount a percentage profit compares with, and why.",
		steps:    []string{"Do the exercise on your own.", "Write one sentence saying why the profit is divided by what was spent."},
		minutes:  20,
		note:     "You counted every cost. This is about the number you divide by.",
		fallback: "Work out the percentage profit when 40,000 is spent and 50,000 received, and write down which number you divided by and why.",
		parent:   "Ask Joel to explain in his own words what a profit is compared with. A sentence is enough."}
)

// paperAnswer is what the teacher does for the learner who has no data: the same study on paper, with nothing lost.
const paperAnswer = "I have left the page printed for you with the class prefect. Do it on paper and bring it to our next lesson. It counts the same."

func (n *notebooks) setStudy() error {
	zone, err := time.LoadLocation(sampleZone)
	if err != nil {
		return err
	}
	due := time.Now().In(zone).AddDate(0, 0, 5).Format(time.DateOnly)
	for _, set := range []struct {
		notebooksStudy
		resource map[string]any
	}{
		{costStudy, map[string]any{"kind": "library_item", "content_item": n.book, "title": notebooksBook, "pages": "1"}},
		{percentStudy, map[string]any{"kind": "exercise", "ref": fmt.Sprintf("exercise:%d", n.exercises[outcomePercent]), "title": notebooksExercises[1].title}},
	} {
		out, err := n.p.send(n.teacher, http.MethodPost, "/api/v1/teacher/study-recommendations/", map[string]any{
			"learners": []int64{n.learners[set.learner]}, "subject": "Mathematics", "skill": set.skill, "misconception": set.misconception, "goal": set.goal,
			"criterion": "Shown in the work on " + freshTitle + ".", "purpose": "support", "required": true, "competency_id": n.outcomes[set.outcome],
			"check": "assignment:" + n.fresh, "resource": set.resource, "steps": set.steps, "effort_minutes": set.minutes,
			"due_on": due, "fallback": set.fallback, "parent_prompt": set.parent, "teacher_note": set.note,
		}, map[string]string{"Idempotency-Key": "notebooks-" + set.learner}, http.StatusCreated)
		if err != nil {
			return fmt.Errorf("study for %s: %w", set.learner, err)
		}
		if asInt(out["recipients"]) != 1 {
			return fmt.Errorf("study for %s reached %v learners", set.learner, out["recipients"])
		}
		n.study[set.learner] = asInt64(out["id"])
	}
	return nil
}

// studyBarrier: Amina has no data, her teacher gives her the page on paper, and her guardian says they tried it at home.
func (n *notebooks) studyBarrier() error {
	amina, study := n.learners[costStudy.learner], n.study[costStudy.learner]
	if _, err := n.p.call(amina, http.MethodPost, fmt.Sprintf("/api/v1/learner/study-recommendations/%d/events/", study),
		map[string]any{"event_id": "notebooks-no-data", "kind": "no_data_or_device", "note": "We have no data this week."}, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("the barrier: %w", err)
	}
	if _, err := n.p.call(n.teacher, http.MethodPatch, fmt.Sprintf("/api/v1/teacher/study-recommendations/%d/", study),
		map[string]any{"version": 1, "fallback": paperAnswer}, 0, http.StatusOK); err != nil {
		return fmt.Errorf("the teacher's answer: %w", err)
	}
	guardian, err := n.p.s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, n.p.s.accountEmails["notebooks_parent"])
	if err != nil {
		return fmt.Errorf("the guardian: %w", err)
	}
	if _, err := n.p.call(guardian, http.MethodPost, fmt.Sprintf("/api/v1/parent/children/%d/study-support/%d/tried/", amina, study),
		map[string]any{"note": "We compared two shops. She added the delivery herself."}, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("the guardian's reply: %w", err)
	}
	return nil
}

// check confirms the class stands as the brief has it: two learners with one mark and different levels, one who has not
// handed in, nobody blocked, and nothing about the answer in what a learner who has not handed in reads.
func (n *notebooks) check() error {
	var wrong []string
	for _, l := range notebooksLearners {
		rows, err := n.p.s.pool.Query(n.p.s.ctx, `SELECT c.code, e.level FROM competency_evidence e JOIN curriculum_topiccompetency c ON c.id = e.competency_id
			WHERE e.learner_id = $1 AND e.superseded_at IS NULL`, n.learners[l.key])
		if err != nil {
			return fmt.Errorf("%s's levels: %w", l.name, err)
		}
		got := map[string]string{}
		var code, level string
		if _, err := pgx.ForEachRow(rows, []any{&code, &level}, func() error { got[code] = level; return nil }); err != nil {
			return fmt.Errorf("%s's levels: %w", l.name, err)
		}
		if got[outcomeProfit] != l.levels["cost"] || got[outcomePercent] != l.levels["percent"] {
			wrong = append(wrong, fmt.Sprintf("%s's levels are %v", l.name, got))
		}
	}
	blocked, err := n.p.s.scalar(`SELECT count(*) FROM study_recommendation_recipients rr WHERE rr.state = 'blocked' AND rr.learner_id = $1`, n.learners[costStudy.learner])
	if err != nil {
		return err
	}
	if blocked != 0 {
		wrong = append(wrong, "the study answered on paper is still blocked")
	}
	sam := n.learners[notebooksLearners[3].key]
	work, err := n.p.call(sam, http.MethodGet, "/api/v1/learner/assignments/"+n.assignment+"/work/", nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	for _, key := range []string{"25,000", "30,000", "20%"} {
		if strings.Contains(fmt.Sprint(work), key) {
			wrong = append(wrong, "a learner who has not handed in reads "+key)
		}
	}
	if len(wrong) > 0 {
		return fmt.Errorf("%s", strings.Join(wrong, "; "))
	}
	return nil
}
