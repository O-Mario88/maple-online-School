package main

import (
	"fmt"
	"net/http"
)

// The learning steps in every kind of work, in the database: an assignment with its steps, a project's final defence,
// and questions in a lesson's video, a live class and a library book. The class's teacher asks and its learners answer
// through Maple's API. A second try at an exercise and a timed mock begin with the learner, so neither is seeded.

// videoQuestion is a question at a moment of a lesson's recording.
type videoQuestion struct {
	At     int    `json:"at"`
	Kind   string `json:"kind"`
	Prompt string `json:"prompt"`
	Note   string `json:"note"`
}

const (
	// stepsLesson and stepsBook are the class's recorded lesson and its squad's book, each with questions in it.
	stepsLesson = "Counting every cost"
	stepsBook   = "Business Arithmetic"
	// defenceProject is the squads' group work each learner defends once the squad's report is in.
	defenceProject  = "Starting a School Business"
	defenceQuestion = "Your squad recommends maize. What would have to change for beans to be the better choice, and how do you know?"
)

var (
	costQuestions = []videoQuestion{
		{At: 240, Kind: "predict", Prompt: "Before the lesson lists them: which costs will the club pay besides the bags themselves?", Note: "Transport is a cost too. It is paid for every bag."},
		{At: 960, Kind: "compare", Prompt: "Work out the cost of 4 bags of maize, then compare it with the worked answer.", Note: "4 bags at UGX 80,000 and UGX 5,000 transport each cost UGX 340,000."},
		{At: 2100, Kind: "takeaway", Prompt: "What will you check first the next time you work out a profit?", Note: ""},
	}
	costReplies = []string{"They must also pay to bring the bags to school.", "I forgot the transport and got 320,000. With transport it is 340,000."}

	registerQuestions = []videoQuestion{
		{At: 420, Kind: "predict", Prompt: "Which two numbers multiply to 6 and add to 5? Try before the board shows them.", Note: "2 and 3: 2 × 3 = 6 and 2 + 3 = 5."},
		{At: 1500, Kind: "pause", Prompt: "Solve x² + 7x + 12 = 0 on paper before you go on.", Note: "(x + 3)(x + 4) = 0, so x = −3 or x = −4."},
	}
	registerReplies = [][]string{{"2 and 3", "x = -3 or x = -4"}, {"1 and 6? No, that adds to 7. 2 and 3."}, {"3 and 2", "I got x = 3 and x = 4 and then saw the signs were wrong."}}

	liveQuestions = []map[string]any{
		{"kind": "vote", "question": "A trader buys a bag for UGX 80,000 and pays UGX 5,000 to transport it. What does the bag cost?", "options": []string{"UGX 75,000", "UGX 80,000", "UGX 85,000"}, "correct": 2},
		{"kind": "compare", "question": "Show how you would find the percentage profit when a bag that cost UGX 85,000 is sold for UGX 100,000."},
		{"kind": "exit", "question": "In one sentence, why is profit compared as a percentage of the cost?"},
	}
	defences = map[string]string{
		"amina": "If transport fell below UGX 10,000 a bag. Each bag of beans would then earn more than UGX 20,000, so three bags would earn more than the UGX 60,000 we get from maize.",
		"grace": "If maize sold for less than UGX 95,000 a bag we would earn under UGX 40,000, so beans would earn more.",
	}
)

// thinkingSteps has the class's teacher set the work and the questions, and learners do some of it.
func (a *activityPageSeed) thinkingSteps() error {
	return steps(a.stepsAssignment, a.lessonQuestions, a.classQuestions, a.bookQuestions)
}

func (a *activityPageSeed) stepsAssignment() error {
	_, err := a.p.call(a.teacher, http.MethodPost, "/api/v1/assessments/assessment/", map[string]any{
		"title": "Fencing a school garden", "max_score": "20", "is_published": true,
		"instructions": "The school has 40 m of fencing for a rectangular garden. Find the length and width that give the largest area, and show how you know it is the largest.",
		"builder_config": map[string]any{
			"format": "homework", "class_ids": []int64{}, "school_class_ids": []int64{a.class},
			"guidance": map[string]any{"mode": "guided", "prompts": map[string]string{
				"understand": "What is fixed in this garden, and what can change?", "plan": "Which lengths will you try, and how will you compare them?",
				"reflect": "How did you check that no other garden is larger?",
			}},
		},
	}, 0, http.StatusCreated)
	if err != nil {
		return fmt.Errorf("the assignment with learning steps: %w", err)
	}
	return nil
}

// lessonQuestions puts the questions in the class's recorded lesson; the marked learner has answered the first two.
func (a *activityPageSeed) lessonQuestions() error {
	var lesson int64
	if err := a.s.pool.QueryRow(a.s.ctx, `SELECT id FROM lessons_lesson WHERE parent_class_id = $1 AND title = $2`, a.class, stepsLesson).Scan(&lesson); err != nil {
		return fmt.Errorf("the lesson %s: %w", stepsLesson, err)
	}
	return a.p.askInVideo(a.teacher, lesson, costQuestions, map[int64][]string{a.marked.id: costReplies})
}

// askInVideo has the teacher put questions in the lesson's recording and each learner answer from the first.
func (p *pilot) askInVideo(teacher, lesson int64, questions []videoQuestion, replies map[int64][]string) error {
	var recording int64
	if err := p.s.pool.QueryRow(p.s.ctx, `SELECT id FROM lessons_lessonrecording WHERE lesson_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, lesson).Scan(&recording); err != nil {
		return fmt.Errorf("the recording of lesson %d: %w", lesson, err)
	}
	set, err := p.call(teacher, http.MethodPut, fmt.Sprintf("/api/v1/lessons/lesson/%d/video-prompts/", lesson), map[string]any{"recording": recording, "prompts": questions}, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("the video's questions: %w", err)
	}
	ids, err := idsIn(set, "prompts", len(questions))
	if err != nil {
		return err
	}
	for learner, said := range replies {
		for i, text := range said {
			if _, err := p.call(learner, http.MethodPut, fmt.Sprintf("/api/v1/learner/lesson/%d/prompts/%d/", lesson, ids[i]), map[string]any{"text": text, "skipped": false}, 0, http.StatusOK); err != nil {
				return fmt.Errorf("an answer in the video: %w", err)
			}
		}
	}
	return nil
}

// idsIn reads the ids of the list under key, which must hold want of them.
func idsIn(body map[string]any, key string, want int) ([]int64, error) {
	list, _ := body[key].([]any)
	ids := make([]int64, 0, len(list))
	for _, x := range list {
		row, _ := x.(map[string]any)
		if id, ok := row["id"].(float64); ok {
			ids = append(ids, int64(id))
		}
	}
	if len(ids) != want {
		return nil, fmt.Errorf("%d of %d %s were kept", len(ids), want, key)
	}
	return ids, nil
}

// classQuestions prepares the questions of the class's next live class; the teacher opens each during it.
func (a *activityPageSeed) classQuestions() error {
	var session int64
	if err := a.s.pool.QueryRow(a.s.ctx, `SELECT s.id FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id
		WHERE l.parent_class_id = $1 AND s.scheduled_start > now() AND s.status = 'scheduled' ORDER BY s.scheduled_start LIMIT 1`, a.class).Scan(&session); err != nil {
		return fmt.Errorf("the class's next live class: %w", err)
	}
	for _, q := range liveQuestions {
		if _, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/live-sessions/live-session/%d/questions/", session), q, 0, http.StatusCreated); err != nil {
			return fmt.Errorf("a live class question: %w", err)
		}
	}
	return nil
}

// bookQuestions asks the class about the page of its squad's book, and has a learner answer.
func (a *activityPageSeed) bookQuestions() error {
	var item string
	if err := a.s.pool.QueryRow(a.s.ctx, `SELECT i.id::text FROM resources_contentitem i JOIN library_files f ON f.item_id = i.id WHERE i.title = $1`, stepsBook).Scan(&item); err != nil {
		return fmt.Errorf("the book %s: %w", stepsBook, err)
	}
	path := fmt.Sprintf("/api/v1/library/items/%s/questions/%d/", item, a.class)
	book, err := a.p.call(a.teacher, http.MethodGet, path, nil, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("the book's questions: %w", err)
	}
	asked, err := a.p.call(a.teacher, http.MethodPut, path, map[string]any{"edition": book["edition"], "questions": []map[string]any{{
		"from_page": 1, "to_page": 1, "quote": "Try each question on your own before you compare answers.",
		"question": "Why does it help to try a profit question on your own before you compare answers?",
		"note":     "Your own try shows you which step you are unsure of, so you know what to ask about.",
	}}}, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("ask about the book: %w", err)
	}
	ids, err := idsIn(asked, "questions", 1)
	if err != nil {
		return err
	}
	_, err = a.p.call(a.people["amina"].id, http.MethodPut, fmt.Sprintf("/api/v1/library/questions/%d/answer/", ids[0]),
		map[string]any{"answer": "I find my own mistake first, so I listen for that step.", "skip": false}, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("answer about the book: %w", err)
	}
	return nil
}

// registerVideo puts questions in the recording of the design teacher's register, answered by its first learners.
func (s *seeder) registerVideo(teacherEmail string, learners []int64) error {
	if len(learners) < len(registerReplies) {
		return fmt.Errorf("the register has %d learners, fewer than answered", len(learners))
	}
	var teacher, lesson int64
	if err := s.pool.QueryRow(s.ctx, `SELECT c.teacher_id, l.id FROM lessons_lesson l
		JOIN classes_class c ON c.id = l.parent_class_id JOIN accounts_user u ON u.id = c.teacher_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $2
		JOIN live_sessions_livesession v ON v.lesson_id = l.id
		WHERE u.email = $1 AND EXISTS (SELECT 1 FROM lessons_lessonrecording r WHERE r.lesson_id = l.id)
		ORDER BY v.scheduled_start DESC LIMIT 1`, teacherEmail, learners[0]).Scan(&teacher, &lesson); err != nil {
		return fmt.Errorf("the register's lesson: %w", err)
	}
	p, err := newPilot(s)
	if err != nil {
		return err
	}
	replies := make(map[int64][]string, len(registerReplies))
	for i, said := range registerReplies {
		replies[learners[i]] = said
	}
	return p.askInVideo(teacher, lesson, registerQuestions, replies)
}

// defend has the members who have done so defend their squad's report.
func (a *activityPageSeed) defend(t squadTask, does func(who int64, method, path string, body map[string]any) (map[string]any, error)) error {
	if t.Title != defenceProject {
		return nil
	}
	for key, said := range defences {
		if _, err := does(a.people[key].id, http.MethodPost, "defence/", map[string]any{"text": said}); err != nil {
			return fmt.Errorf("the defence of %s: %w", key, err)
		}
	}
	return nil
}
