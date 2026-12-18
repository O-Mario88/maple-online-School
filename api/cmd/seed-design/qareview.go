package main

// The design teacher's review of her plants question (mock learner.questionReview, the Dec 2026 Q&A with
// Learners mockups): the banner picture, her three key concepts, 40 of her S3 learners of whom 32 have
// answered, feedback on 20 of the answers, and the answers the page shows word for word. The answers the
// page doesn't show are written so the API's own count of each key concept comes out at the design's.

import (
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/netfeed"
)

type qaConcept struct {
	name  string
	count int
}

type qaAnswer struct {
	name, body, feedback, draft string
	helpful                     bool
	ago                         time.Duration
}

type questionReviewSample struct {
	prompt, picture              string
	audience, answered, reviewed int
	concepts                     []qaConcept
	shown                        []qaAnswer
}

const (
	// The answers the page doesn't show came in before the ones it shows, this far apart.
	qaOtherFirstAgo = 125 * time.Minute
	qaOtherApart    = 4 * time.Minute
	// Feedback went to an answer this long after it came in.
	qaFeedbackAfter = 10 * time.Minute
)

// qaPhrases are answers that mention exactly the key concepts they're filed under (lower case, joined by |).
var qaPhrases = map[string][]string{
	"chlorophyll|light energy|photosynthesis": {
		"Chlorophyll in the leaves traps light energy, and photosynthesis turns it into the sugar the plant uses to grow.",
		"Plants need sunlight because photosynthesis runs on light energy. The green chlorophyll absorbs it to make food.",
		"In photosynthesis, chlorophyll absorbs light energy and the plant uses it to make glucose from water and carbon dioxide.",
	},
	"light energy|photosynthesis": {
		"Photosynthesis changes light energy into chemical energy stored in sugar, which the plant needs to grow.",
		"Plants make their food by photosynthesis, and the light energy from the sun powers it.",
		"Sunlight provides the light energy for photosynthesis, so without it the plant cannot make the food it grows with.",
	},
	"photosynthesis": {
		"Plants need sunlight for photosynthesis, which makes the sugar they grow with.",
		"Photosynthesis happens in the leaves when the sun shines, and it makes the plant's food.",
	},
	"": {
		"Without sunlight a plant cannot make food, so it grows weak and its leaves turn yellow.",
		"Plants use sunlight to make food in their leaves, which helps them grow tall and strong.",
		"Sunlight helps the plant make sugar and oxygen from water and carbon dioxide.",
	},
}

var qaFeedback = []string{
	"Well explained, %s. You named the key ideas.",
	"Good work, %s. Your explanation is clear and correct.",
	"Nice answer, %s. Next time add an example from a garden or farm.",
	"Thank you, %s. You explained the process in the right order.",
}

// qaNewLearners are the design teacher's S3 learners at her other school, made when her class needs them.
var qaNewLearners = []string{"Brian K.", "Ruth A.", "Peter M.", "Joy T.", "Isaac W."}

func questionReviewFromExport(raw json.RawMessage, exportedAt time.Time) (questionReviewSample, error) {
	var x struct {
		Prompt   string   `json:"prompt"`
		Picture  assetRef `json:"picture"`
		Progress struct {
			Audience *int `json:"audience"`
			Answered int  `json:"answered"`
			Reviewed int  `json:"reviewed"`
		} `json:"progress"`
		Insights []struct {
			Concept string `json:"concept"`
			Count   int    `json:"count"`
		} `json:"insights"`
		Answers []struct {
			Name     string    `json:"name"`
			At       time.Time `json:"at"`
			Body     string    `json:"body"`
			Helpful  bool      `json:"helpful"`
			Feedback string    `json:"feedback"`
			Draft    string    `json:"draft"`
		} `json:"answers"`
	}
	if err := json.Unmarshal(raw, &x); err != nil {
		return questionReviewSample{}, fmt.Errorf("the question review sample: %w", err)
	}
	if x.Progress.Audience == nil || x.Picture.Path == "" || len(x.Answers) == 0 {
		return questionReviewSample{}, errors.New("the question review sample has no class, picture or answers")
	}
	out := questionReviewSample{prompt: x.Prompt, picture: x.Picture.Path, audience: *x.Progress.Audience, answered: x.Progress.Answered, reviewed: x.Progress.Reviewed}
	for _, i := range x.Insights {
		out.concepts = append(out.concepts, qaConcept{name: i.Concept, count: i.Count})
	}
	for _, a := range x.Answers {
		ago := exportedAt.Sub(a.At).Round(time.Minute)
		out.shown = append(out.shown, qaAnswer{name: a.Name, body: a.Body, feedback: a.Feedback, draft: a.Draft, helpful: a.Helpful, ago: ago})
	}
	return out, nil
}

func (q questionReviewSample) conceptNames() []string {
	names := make([]string, len(q.concepts))
	for i, c := range q.concepts {
		names[i] = c.name
	}
	return names
}

// otherAnswers writes one answer for each of the named learners the page doesn't show, so that with the
// shown answers each key concept is mentioned as often as the design says and the design's number of
// answers have feedback.
func (q questionReviewSample) otherAnswers(names []string) ([]qaAnswer, error) {
	if len(names) != q.answered-len(q.shown) {
		return nil, fmt.Errorf("the design has %d answers besides the %d it shows, there are %d learners to give them", q.answered-len(q.shown), len(q.shown), len(names))
	}
	// left[c] is how many more answers must mention concept c; answer i mentions c while i < left[c].
	left := make([]int, len(q.concepts))
	feedbackLeft := q.reviewed
	for i, c := range q.concepts {
		left[i] = c.count
		for _, a := range q.shown {
			if netfeed.Mentions(a.body, c.name) {
				left[i]--
			}
		}
	}
	for _, a := range q.shown {
		if a.feedback != "" {
			feedbackLeft--
		}
	}
	if feedbackLeft < 0 || feedbackLeft > len(names) {
		return nil, fmt.Errorf("feedback on %d more answers can't be given to %d", feedbackLeft, len(names))
	}
	out := make([]qaAnswer, len(names))
	used := map[string]int{}
	for i, name := range names {
		var keys []string
		for c, n := range left {
			if n < 0 || n > len(names) {
				return nil, fmt.Errorf("%s can't be mentioned in %d of %d answers", q.concepts[c].name, n, len(names))
			}
			if i < n {
				keys = append(keys, strings.ToLower(q.concepts[c].name))
			}
		}
		slices.Sort(keys)
		key := strings.Join(keys, "|")
		phrases, ok := qaPhrases[key]
		if !ok {
			return nil, fmt.Errorf("no sample answer mentions just %q", key)
		}
		out[i] = qaAnswer{name: name, body: phrases[used[key]%len(phrases)], ago: qaOtherFirstAgo + time.Duration(i)*qaOtherApart}
		used[key]++
	}
	// Feedback goes to answers spread through the list, not just the first ones.
	for k := 0; k < feedbackLeft; k++ {
		i := (k * 7) % len(out)
		first := strings.Fields(out[i].name)[0]
		out[i].feedback = fmt.Sprintf(qaFeedback[k%len(qaFeedback)], strings.TrimSuffix(first, "."))
	}
	return out, nil
}

func seedQuestionReview(s *seeder, pages pagesExport, appRoot string) error {
	var learner struct {
		QuestionReview json.RawMessage `json:"questionReview"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.QuestionReview) == 0 {
		return fmt.Errorf("the export has no question review sample: %v", err)
	}
	sample, err := questionReviewFromExport(learner.QuestionReview, pages.ExportedAt)
	if err != nil {
		return err
	}
	p, err := s.feedPeople()
	if err != nil {
		return err
	}
	question, err := s.scalar(`SELECT id FROM net_posts WHERE author_id = $1 AND level_id = $2 AND title = $3 ORDER BY id DESC LIMIT 1`, p.teacher, p.level, plantsTitle)
	if err != nil {
		return fmt.Errorf("the plants question: %w", err)
	}
	banner, err := s.storeImage(mediaBlobs(), p.teacher, filepath.Join(appRoot, filepath.Clean(sample.picture)))
	if err != nil {
		return fmt.Errorf("the question's banner: %w", err)
	}
	if err := s.exec(`UPDATE net_posts SET body = $2, key_concepts = $3, banner_media = $4::uuid, answers_visible = 'teacher_only',
		closed_at = NULL, reminded_at = NULL WHERE id = $1`, question, sample.prompt, sample.conceptNames(), banner); err != nil {
		return fmt.Errorf("the plants question: %w", err)
	}
	answerers, err := s.writeQuestionAnswers(question, sample)
	if err != nil {
		return err
	}
	return s.questionAudience(p, sample.audience, answerers)
}

type qaRow struct {
	id, learner int64
	name        string
}

// writeQuestionAnswers gives the shown answers to the learners the page names and writes the rest.
func (s *seeder) writeQuestionAnswers(question int64, sample questionReviewSample) ([]int64, error) {
	rows, err := s.pool.Query(s.ctx, `SELECT a.id, a.learner_id, u.full_name FROM net_answers a JOIN accounts_user u ON u.id = a.learner_id
		WHERE a.post_id = $1 ORDER BY a.id`, question)
	if err != nil {
		return nil, fmt.Errorf("the plants answers: %w", err)
	}
	var all []qaRow
	for rows.Next() {
		var r qaRow
		if err := rows.Scan(&r.id, &r.learner, &r.name); err != nil {
			rows.Close()
			return nil, err
		}
		all = append(all, r)
	}
	rows.Close()
	if len(all) != sample.answered {
		return nil, fmt.Errorf("the plants question has %d answers, the design %d", len(all), sample.answered)
	}
	shownRows := make([]qaRow, 0, len(sample.shown))
	for _, a := range sample.shown {
		i := slices.IndexFunc(all, func(r qaRow) bool { return r.name == a.name })
		if i < 0 {
			return nil, fmt.Errorf("%s hasn't answered the plants question", a.name)
		}
		shownRows = append(shownRows, all[i])
		all = slices.Delete(all, i, i+1)
	}
	names := make([]string, len(all))
	for i, r := range all {
		names[i] = r.name
	}
	others, err := sample.otherAnswers(names)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	learners := make([]int64, 0, sample.answered)
	for i, r := range append(shownRows, all...) {
		a := append(slices.Clone(sample.shown), others...)[i]
		at := now.Add(-a.ago)
		var feedbackAt any
		if a.feedback != "" {
			feedbackAt = at.Add(qaFeedbackAfter)
		}
		if err := s.exec(`UPDATE net_answers SET body = $2, helpful = $3, feedback = $4, feedback_at = $5, feedback_draft = $6, created_at = $7 WHERE id = $1`,
			r.id, a.body, a.helpful, a.feedback, feedbackAt, a.draft, at); err != nil {
			return nil, fmt.Errorf("an answer: %w", err)
		}
		// The sample's feedback is words only; a voice note or file sent while trying the page goes.
		if err := s.exec(`DELETE FROM net_feedback_files WHERE answer_id = $1`, r.id); err != nil {
			return nil, fmt.Errorf("an answer's feedback files: %w", err)
		}
		learners = append(learners, r.learner)
	}
	return learners, nil
}

// questionAudience makes the design teacher's S3 learners the design's number: everyone who answered is
// in her class, and learners at her other school make up the rest, so her first school's level (the
// design learner's classmates) keeps its size. An answerer joins a class with no work already past due, so
// joining late leaves nothing missed that would put them on her home's list of learners needing support: none
// set for it, and none a classmate handed in, which setUnsetWork later sets for the class.
func (s *seeder) questionAudience(p feedPeople, want int, answerers []int64) error {
	home, err := s.scalar(`SELECT c.id FROM classes_class c WHERE c.teacher_id = $1 AND c.institution_id = $2 AND c.class_level_id = $3
		ORDER BY EXISTS (SELECT 1 FROM assessment_classes t JOIN assessments_assessment a ON a.id = t.assessment_id
		                 WHERE t.class_id = c.id AND a.is_published AND a.due_at < now())
		      OR EXISTS (SELECT 1 FROM classes_classenrollment e JOIN assessments_submission s ON s.student_id = e.student_id
		                 JOIN assessments_assessment a ON a.id = s.assessment_id
		                 WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND a.created_by_id = c.teacher_id
		                   AND a.is_published AND a.due_at < now()),
		         (c.title ILIKE '%science%') DESC, c.id LIMIT 1`, p.teacher, p.school, p.level)
	if err != nil {
		return fmt.Errorf("the design teacher's science class: %w", err)
	}
	mine := `SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.teacher_id = $2 AND c.class_level_id = $3`
	for _, learner := range answerers {
		if err := s.exec(`INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id)
			SELECT 'active', now(), $4, $1 WHERE NOT EXISTS (`+mine+`)`, learner, p.teacher, p.level, home); err != nil {
			return fmt.Errorf("enrol an answerer: %w", err)
		}
	}
	countMine := func() (int, error) {
		n, err := s.scalar(`SELECT count(DISTINCT e.student_id) FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
			WHERE e.status = 'active' AND c.teacher_id = $1 AND c.class_level_id = $2`, p.teacher, p.level)
		return int(n), err
	}
	have, err := countMine()
	if err != nil {
		return err
	}
	if have > want {
		return fmt.Errorf("the design teacher has %d S3 learners, the design %d", have, want)
	}
	if have == want {
		return nil
	}
	var away, school int64
	if err := s.pool.QueryRow(s.ctx, `SELECT id, institution_id FROM classes_class WHERE teacher_id = $1 AND class_level_id = $2 AND institution_id <> $3
		ORDER BY id LIMIT 1`, p.teacher, p.level, p.school).Scan(&away, &school); err != nil {
		return fmt.Errorf("the design teacher's class at her other school: %w", err)
	}
	if want-have > len(qaNewLearners) {
		return fmt.Errorf("the design needs %d more S3 learners, there are names for %d", want-have, len(qaNewLearners))
	}
	for _, name := range qaNewLearners[:want-have] {
		id, err := s.practiceLearner(name, "", school)
		if err != nil {
			return err
		}
		if err := s.exec(`INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)`, away, id); err != nil {
			return fmt.Errorf("enrol %s: %w", name, err)
		}
	}
	return nil
}
