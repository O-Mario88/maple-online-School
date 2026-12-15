package main

// The design learner's School Network learning space (mock learner.networkHome): five classmates' faces on
// his class card, the plants question's answer total, the open questions his level has (some from teachers),
// and what he did today: he answered an earlier teacher question (which the teacher found helpful) and
// joined an earlier project, but joined no study group today. The extra posts sit below the design's three.

import (
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"time"
)

type learningSpaceSample struct {
	faces       []string
	answered    int
	open, forMe int
}

const (
	plantsTitle = "Why do plants need sunlight to grow?"
	// The extra posts are this much older than the design's, so they come after them in the feed.
	extraPostsAgo = 26 * time.Hour
	// The design learner joined his study squads this long ago, not today.
	squadJoinedAgo = 14 * 24 * time.Hour
)

var (
	teacherQuestions = []netPost{
		{kind: "question", subject: "Physics", title: "What is the difference between speed and velocity?", body: "Give an example of each from a journey to school."},
		{kind: "question", subject: "Mathematics", title: "Where do quadratic equations show up in daily life?", body: "Name two uses and explain one of them."},
		{kind: "question", subject: "Chemistry", title: "Why is rusting a chemical change?", body: "Explain in 2–3 sentences."},
	}
	learnerQuestions = []netPost{
		{kind: "question", subject: "Chemistry", body: "How do I balance an equation when oxygen appears on both sides?"},
		{kind: "question", subject: "Geography", body: "Which map projection keeps the areas of countries correct?"},
		{kind: "question", subject: "Biology", body: "Do plants respire at night as well as in the day?"},
	}
	answeredQuestion = netPost{kind: "question", subject: "Biology", title: "Why do we sweat when it is hot?", body: "Explain what sweating does for the body."}
	joinedProject    = netPost{kind: "project", title: "S3 Science Fair: Clean Water Filters", body: "In groups, design a simple filter from local materials and test it."}
)

func learningSpaceFromExport(raw json.RawMessage) (learningSpaceSample, error) {
	var x struct {
		OpenQuestions  int `json:"openQuestions"`
		QuestionsForMe int `json:"questionsForMe"`
		Classmates     struct {
			Faces []assetRef `json:"faces"`
		} `json:"classmates"`
		Feed []struct {
			Kind     string `json:"kind"`
			Answered int    `json:"answered"`
		} `json:"feed"`
	}
	if err := json.Unmarshal(raw, &x); err != nil {
		return learningSpaceSample{}, fmt.Errorf("the learning space sample: %w", err)
	}
	out := learningSpaceSample{open: x.OpenQuestions, forMe: x.QuestionsForMe}
	for _, f := range x.Classmates.Faces {
		out.faces = append(out.faces, f.Path)
	}
	for _, f := range x.Feed {
		if f.Kind == "question" {
			out.answered = f.Answered
			break
		}
	}
	if len(out.faces) == 0 || out.answered == 0 {
		return out, errors.New("the learning space sample has no faces or answered question")
	}
	return out, nil
}

// extraQuestions is how many more open questions from teachers and from learners the level needs.
func (x learningSpaceSample) extraQuestions(teacherOpen, learnerOpen int) (teacher, learner int) {
	return max(0, x.forMe-teacherOpen), max(0, x.open-x.forMe-learnerOpen)
}

func seedLearningSpace(s *seeder, pages pagesExport, appRoot string, now time.Time) error {
	var learner struct {
		NetworkHome json.RawMessage `json:"networkHome"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.NetworkHome) == 0 {
		return fmt.Errorf("the export has no learning space sample: %v", err)
	}
	sample, err := learningSpaceFromExport(learner.NetworkHome)
	if err != nil {
		return err
	}
	p, err := s.feedPeople()
	if err != nil {
		return err
	}
	mates, err := s.levelMates(p, "")
	if err != nil {
		return err
	}
	if len(mates) < sample.answered+1 {
		return fmt.Errorf("the design learner has %d level-mates, the learning space needs %d", len(mates), sample.answered+1)
	}
	if err := s.classFaces(p, sample.faces, appRoot); err != nil {
		return err
	}
	if err := s.answerPlants(p, mates, sample.answered); err != nil {
		return err
	}
	if err := s.addOpenQuestions(p, mates, sample, now); err != nil {
		return err
	}
	if err := s.learnerDidToday(p, now); err != nil {
		return err
	}
	return s.exec(`UPDATE study_squad_members SET joined_at = $2 WHERE user_id = $1 AND joined_at > $2`, p.learner, now.Add(-squadJoinedAgo))
}

// levelMates are the other learners at the design learner's level in his school, as the API counts them,
// lowest id first; extra narrows them further.
func (s *seeder) levelMates(p feedPeople, extra string) ([]int64, error) {
	rows, err := s.pool.Query(s.ctx, `SELECT DISTINCT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE c.institution_id = $1 AND c.class_level_id = $2 AND e.status = 'active' AND e.student_id <> $3`+extra+` ORDER BY e.student_id`, p.school, p.level, p.learner)
	if err != nil {
		return nil, fmt.Errorf("the design learner's level-mates: %w", err)
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// classFaces gives the design's faces to the first level-mates with no photo and no posts of their own,
// so other pages' pictured learners keep theirs, and checks they're the faces the API shows first.
func (s *seeder) classFaces(p feedPeople, faces []string, appRoot string) error {
	bare, err := s.levelMates(p, ` AND NOT EXISTS (SELECT 1 FROM profile_photos f WHERE f.user_id = e.student_id)
		AND NOT EXISTS (SELECT 1 FROM net_posts n WHERE n.author_id = e.student_id)`)
	if err != nil {
		return err
	}
	pictured, err := s.levelMates(p, ` AND EXISTS (SELECT 1 FROM profile_photos f WHERE f.user_id = e.student_id)`)
	if err != nil {
		return err
	}
	if len(bare) < len(faces) || (len(pictured) > 0 && bare[len(faces)-1] > pictured[0]) {
		return fmt.Errorf("no %d unpictured level-mates come before the pictured ones", len(faces))
	}
	for i, face := range faces {
		if err := s.sharedProfilePhoto(mediaBlobs(), bare[i], filepath.Join(appRoot, filepath.Clean(face))); err != nil {
			return fmt.Errorf("a classmate's face: %w", err)
		}
	}
	return nil
}

// answerPlants has the design's number of learners answer the teacher's plants question.
func (s *seeder) answerPlants(p feedPeople, mates []int64, want int) error {
	plants, err := s.scalar(`SELECT id FROM net_posts WHERE author_id = $1 AND level_id = $2 AND title = $3 ORDER BY id DESC LIMIT 1`, p.teacher, p.level, plantsTitle)
	if err != nil {
		return fmt.Errorf("the plants question: %w", err)
	}
	for _, mate := range mates {
		have, err := s.scalar(`SELECT count(*) FROM net_answers WHERE post_id = $1`, plants)
		if err != nil {
			return err
		}
		if have >= int64(want) {
			return nil
		}
		if err := s.exec(`INSERT INTO net_answers (post_id, learner_id, body) VALUES ($1, $2, 'Plants use sunlight to make food by photosynthesis.')
			ON CONFLICT (post_id, learner_id) DO NOTHING`, plants, mate); err != nil {
			return fmt.Errorf("an answer: %w", err)
		}
	}
	return nil
}

// openFor counts the questions at the learner's level still open for him, from teachers or from learners.
func (s *seeder) openFor(p feedPeople, teachers bool) (int, error) {
	n, err := s.scalar(`SELECT count(*) FROM net_posts q JOIN accounts_user u ON u.id = q.author_id
		WHERE q.kind = 'question' AND q.status = 'published' AND q.level_id = $1
		  AND (q.scope = 'maple_level' OR (q.scope = 'school_level' AND q.school_id = $2))
		  AND (q.due_at IS NULL OR q.due_at > now()) AND (u.role = 'teacher') = $4
		  AND NOT EXISTS (SELECT 1 FROM net_answers a WHERE a.post_id = q.id AND a.learner_id = $3)`, p.level, p.school, p.learner, teachers)
	return int(n), err
}

func (s *seeder) addOpenQuestions(p feedPeople, mates []int64, sample learningSpaceSample, now time.Time) error {
	teacherOpen, err := s.openFor(p, true)
	if err != nil {
		return err
	}
	learnerOpen, err := s.openFor(p, false)
	if err != nil {
		return err
	}
	teacher, learner := sample.extraQuestions(teacherOpen, learnerOpen)
	if teacher > len(teacherQuestions) || learner > len(learnerQuestions) {
		return fmt.Errorf("the learning space needs %d more teacher and %d more learner questions", teacher, learner)
	}
	stored := map[string]string{}
	for i, q := range teacherQuestions[:teacher] {
		q.author, q.scope, q.level, q.ago = p.teacher, "maple_level", p.level, extraPostsAgo+time.Duration(i)*time.Hour
		if _, err := s.netPost(q, now, stored); err != nil {
			return fmt.Errorf("a teacher question: %w", err)
		}
	}
	for i, q := range learnerQuestions[:learner] {
		q.author, q.scope, q.school, q.level, q.ago = mates[len(mates)-1-i], "school_level", p.school, p.level, extraPostsAgo+time.Duration(i)*time.Hour
		if _, err := s.netPost(q, now, stored); err != nil {
			return fmt.Errorf("a learner question: %w", err)
		}
	}
	return nil
}

// learnerDidToday: the design learner answered an earlier teacher question today, which the teacher marked
// helpful, and joined an earlier project today.
func (s *seeder) learnerDidToday(p feedPeople, now time.Time) error {
	stored := map[string]string{}
	q, pr := answeredQuestion, joinedProject
	q.author, q.scope, q.level, q.ago = p.teacher, "maple_level", p.level, 2*extraPostsAgo
	pr.author, pr.scope, pr.level, pr.ago = p.teacher, "maple_level", p.level, 2*extraPostsAgo
	question, err := s.netPost(q, now, stored)
	if err != nil {
		return fmt.Errorf("the answered question: %w", err)
	}
	project, err := s.netPost(pr, now, stored)
	if err != nil {
		return fmt.Errorf("the joined project: %w", err)
	}
	if err := s.exec(`INSERT INTO net_answers (post_id, learner_id, body, helpful, feedback, feedback_at, created_at)
		VALUES ($1, $2, 'Sweat cools the body as it evaporates from the skin.', true, 'Good — you explained evaporation clearly.', $3, $3)
		ON CONFLICT (post_id, learner_id) DO NOTHING`, question, p.learner, now); err != nil {
		return fmt.Errorf("the design learner's answer: %w", err)
	}
	return s.exec(`INSERT INTO net_reactions (post_id, user_id, kind, created_at) VALUES ($1, $2, 'join', $3)
		ON CONFLICT DO NOTHING`, project, p.learner, now)
}
