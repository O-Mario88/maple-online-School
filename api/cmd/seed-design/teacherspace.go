package main

// The teacher's School Network space (mock learner.teacherSpace, /network/teaching) shows the design teacher's
// figures, worked out by the app from her records: her classes' sizes, her learners counted once, her open
// questions and projects, how many of the learners each question was asked of answered, and the likes, comments
// and shares on the plants question and the fractions idea. This step adds what her records lack: learners in
// the classes the page lists, more questions and projects for those classes, and the answers, likes, comments
// and shares from before Maple's records (net_posts.*_before). Run it after the network posts and the teaching
// impact, which picks her register's cohort as her biggest class.

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

type teacherSpacePost struct {
	title                   string
	likes, comments, shares int
}

type teacherSpaceSample struct {
	classSizes                                   []int
	learners, questions, projects, participation int
	posts                                        []teacherSpacePost
}

// spaceQuestions and spaceProjects are the design teacher's further questions and projects for the classes her
// space lists (Maple's own wording), asked days before the design's posts so the feed shows those first.
var (
	spaceQuestions = []netPost{
		{kind: "question", subject: "English", title: "What makes a paragraph persuasive?", body: "Pick one advert you know and name two ways it persuades."},
		{kind: "question", subject: "Mathematics", title: "How do you find the gradient of a line through two points?", body: "Show it with the points (1, 2) and (4, 8)."},
		{kind: "question", subject: "Mathematics", title: "How would you estimate the height of a tree without climbing it?", body: "Describe your method in steps."},
		{kind: "question", subject: "English", title: "When do we use the past perfect tense?", body: "Write two sentences that use it correctly."},
		{kind: "question", subject: "Mathematics", title: "Why can't we divide by zero?", body: "Explain it with an example of sharing."},
		{kind: "question", subject: "Mathematics", title: "Where do you see ratios at home?", body: "Give two examples from cooking or shopping."},
		{kind: "question", subject: "English", title: "What is the difference between a fact and an opinion?", body: "Give one of each about our school."},
		{kind: "question", subject: "Mathematics", title: "How many ways can you write 1 as a fraction?", body: "List five and explain the pattern."},
	}
	spaceProjects = []netPost{
		{kind: "project", subject: "English", title: "Class Newspaper: Stories from Our Community", body: "In groups, interview someone in your community and write their story for our class paper."},
		{kind: "project", subject: "Mathematics", title: "Measure Our School: Area and Perimeter Survey", body: "Measure three spaces in the school and work out their area and perimeter."},
		{kind: "project", subject: "Mathematics", title: "Market Prices Survey", body: "Record the prices of five foods at a market for two weeks and graph how they change."},
	}
)

const (
	// spacePostsAgo is how long before the seed the first further post went up; the next are spacePostsApart
	// apart, so all of them are within the week the feed shows.
	spacePostsAgo   = 2 * 24 * time.Hour
	spacePostsApart = 8 * time.Hour
	plantsPostTitle = "Why do plants need sunlight to grow?"
)

func teacherSpaceFromExport(raw json.RawMessage) (teacherSpaceSample, error) {
	var x struct {
		TeacherSpace struct {
			Strip struct {
				Items []struct {
					Sub string `json:"sub"`
				} `json:"items"`
			} `json:"strip"`
			Posts []struct {
				Title     string `json:"title"`
				Reactions int    `json:"reactions"`
				Comments  int    `json:"comments"`
				Shares    int    `json:"shares"`
			} `json:"posts"`
			Right []struct {
				Kind  string `json:"kind"`
				Stats []struct {
					Value string `json:"value"`
					Label string `json:"label"`
				} `json:"stats"`
			} `json:"right"`
		} `json:"teacherSpace"`
	}
	if err := json.Unmarshal(raw, &x); err != nil {
		return teacherSpaceSample{}, fmt.Errorf("the teacher space sample: %w", err)
	}
	var out teacherSpaceSample
	for _, item := range x.TeacherSpace.Strip.Items {
		n, err := strconv.Atoi(strings.TrimSuffix(strings.TrimSuffix(item.Sub, " learners"), " learner"))
		if err != nil {
			return out, fmt.Errorf("class size %q: %w", item.Sub, err)
		}
		out.classSizes = append(out.classSizes, n)
	}
	for _, p := range x.TeacherSpace.Posts {
		out.posts = append(out.posts, teacherSpacePost{title: p.Title, likes: p.Reactions, comments: p.Comments, shares: p.Shares})
	}
	tiles := map[string]*int{"My Learners": &out.learners, "Active Questions": &out.questions, "Projects": &out.projects, "Participation": &out.participation}
	for _, card := range x.TeacherSpace.Right {
		if card.Kind != "insights" {
			continue
		}
		for _, s := range card.Stats {
			if dst, ok := tiles[s.Label]; ok {
				n, err := strconv.Atoi(strings.TrimSuffix(s.Value, "%"))
				if err != nil {
					return out, fmt.Errorf("%s %q: %w", s.Label, s.Value, err)
				}
				*dst = n
			}
		}
	}
	if len(out.classSizes) == 0 || out.learners == 0 || out.questions == 0 {
		return out, errors.New("the teacher space sample has no classes or tiles")
	}
	return out, nil
}

// planEnrolments says who joins each class so it has its size: first the fewest learners new to the teacher that
// bring her the new learners wanted, each into one class, then her own learners.
func planEnrolments(sizes []int, members [][]int64, own, newcomers []int64, wanted int) [][]int64 {
	adds := make([][]int64, len(sizes))
	newcomers = newcomers[:max(0, min(wanted, len(newcomers)))]
	placed := map[int64]bool{}
	for i, size := range sizes {
		room := size - len(members[i])
		for _, id := range newcomers {
			if room <= 0 {
				break
			}
			if !placed[id] && !slices.Contains(members[i], id) {
				adds[i] = append(adds[i], id)
				placed[id] = true
				room--
			}
		}
		for _, id := range own {
			if room <= 0 {
				break
			}
			if !slices.Contains(members[i], id) && !slices.Contains(adds[i], id) {
				adds[i] = append(adds[i], id)
				room--
			}
		}
	}
	return adds
}

// spreadAnswers shares the answers out in proportion to what each question can still take, at most that.
func spreadAnswers(total int, room []int) []int {
	out := make([]int, len(room))
	all := 0
	for _, r := range room {
		all += r
	}
	if all == 0 || total <= 0 {
		return out
	}
	if total >= all {
		copy(out, room)
		return out
	}
	placed := 0
	for i, r := range room {
		out[i] = total * r / all
		placed += out[i]
	}
	for i := 0; placed < total; i = (i + 1) % len(room) {
		if out[i] < room[i] {
			out[i]++
			placed++
		}
	}
	return out
}

// roundPercent rounds as the app does (Math.round): halves up.
func roundPercent(part, whole int) int {
	return (200*part + whole) / (2 * whole)
}

// answersForParticipation is the fewest answers out of expected that the app shows as pct per cent.
func answersForParticipation(pct, expected int) int {
	for n := 0; n <= expected; n++ {
		if roundPercent(n, expected) >= pct {
			return n
		}
	}
	return expected
}

func (s *seeder) seedTeacherSpace(now time.Time) error {
	sample, err := teacherSpaceFromExport(s.pages.Pages["learner"])
	if err != nil {
		return err
	}
	teacher, err := s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, s.accountEmails["teacher"])
	if err != nil {
		return fmt.Errorf("the design teacher: %w", err)
	}
	classes, err := s.ids(`SELECT id FROM classes_class WHERE teacher_id = $1 AND is_published ORDER BY title, id LIMIT $2`, teacher, len(sample.classSizes))
	if err != nil {
		return fmt.Errorf("the teacher's classes: %w", err)
	}
	if len(classes) < len(sample.classSizes) {
		return fmt.Errorf("the design teacher has %d classes; her space lists %d", len(classes), len(sample.classSizes))
	}
	if err := s.fillSpaceClasses(teacher, classes, sample); err != nil {
		return err
	}
	if err := s.spacePosts(teacher, classes, sample, now); err != nil {
		return err
	}
	if err := s.spaceAnswers(teacher, sample.participation); err != nil {
		return err
	}
	return s.spaceCounts(sample.posts)
}

func (s *seeder) ids(query string, args ...any) ([]int64, error) {
	rows, err := s.pool.Query(s.ctx, query, args...)
	if err != nil {
		return nil, err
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

// teacherLearnersSQL is the teacher's learners ($1), each once.
const teacherLearnersSQL = `SELECT DISTINCT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
	WHERE c.teacher_id = $1 AND e.status = 'active'`

// fillSpaceClasses enrols learners of the classes' school so each class has its sample size and the teacher has
// the sample's learners. The design learner ($2) and the parents' children keep the classes they have.
func (s *seeder) fillSpaceClasses(teacher int64, classes []int64, sample teacherSpaceSample) error {
	const movable = `u.id <> (SELECT id FROM accounts_user WHERE email = $2)
		AND u.id NOT IN (SELECT sp.user_id FROM parent_portal_parentstudentlink l JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id)`
	own, err := s.ids(`SELECT u.id FROM accounts_user u WHERE u.id IN (`+teacherLearnersSQL+`) AND `+movable+` ORDER BY u.id`, teacher, s.accountEmails["student"])
	if err != nil {
		return fmt.Errorf("the teacher's learners: %w", err)
	}
	newcomers, err := s.ids(`SELECT DISTINCT u.id FROM accounts_user u JOIN classes_classenrollment e ON e.student_id = u.id AND e.status = 'active'
		JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE c.institution_id = (SELECT institution_id FROM classes_class WHERE id = $3)
		AND u.id NOT IN (`+teacherLearnersSQL+`) AND `+movable+` ORDER BY u.id`, teacher, s.accountEmails["student"], classes[0])
	if err != nil {
		return fmt.Errorf("learners new to the teacher: %w", err)
	}
	have, err := s.scalar(`SELECT count(*) FROM (`+teacherLearnersSQL+`) m`, teacher)
	if err != nil {
		return err
	}
	wanted := sample.learners - int(have)
	if wanted > len(newcomers) {
		return fmt.Errorf("the design teacher needs %d more learners; her school has %d", wanted, len(newcomers))
	}
	members := make([][]int64, len(classes))
	for i, class := range classes {
		if members[i], err = s.ids(`SELECT student_id FROM classes_classenrollment WHERE enrolled_class_id = $1 AND status = 'active' ORDER BY student_id`, class); err != nil {
			return err
		}
	}
	for i, add := range planEnrolments(sample.classSizes, members, own, newcomers, wanted) {
		for _, learner := range add {
			if err := s.exec(`INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)
				ON CONFLICT (enrolled_class_id, student_id) DO UPDATE SET status = 'active'`, classes[i], learner); err != nil {
				return fmt.Errorf("enrol %d: %w", learner, err)
			}
		}
	}
	got, err := s.scalar(`SELECT count(*) FROM (`+teacherLearnersSQL+`) m`, teacher)
	if err != nil {
		return err
	}
	if int(got) != sample.learners {
		return fmt.Errorf("the design teacher has %d learners; her space shows %d", got, sample.learners)
	}
	return nil
}

// spacePosts adds the open questions and projects the space counts, each for one of the classes it lists.
func (s *seeder) spacePosts(teacher int64, classes []int64, sample teacherSpaceSample, now time.Time) error {
	for _, set := range []struct {
		kind  string
		want  int
		posts []netPost
	}{{"question", sample.questions, spaceQuestions}, {"project", sample.projects, spaceProjects}} {
		have, err := s.scalar(`SELECT count(*) FROM net_posts WHERE author_id = $1 AND kind = $2 AND author_school_id IS NULL
			AND (due_at IS NULL OR due_at > $3)`, teacher, set.kind, now)
		if err != nil {
			return err
		}
		for i, p := range set.posts {
			if int(have) >= set.want {
				break
			}
			exists, err := s.scalar(`SELECT count(*) FROM net_posts WHERE author_id = $1 AND title = $2`, teacher, p.title)
			if err != nil {
				return err
			}
			if exists > 0 {
				continue
			}
			if err := s.exec(`INSERT INTO net_posts (author_id, kind, scope, class_id, subject, title, body, created_at)
				VALUES ($1, $2, 'class', $3, $4, $5, $6, $7)`, teacher, p.kind, classes[i%len(classes)], p.subject, p.title, p.body,
				now.Add(-spacePostsAgo-time.Duration(i)*spacePostsApart)); err != nil {
				return fmt.Errorf("post %q: %w", p.title, err)
			}
			have++
		}
		if int(have) != set.want {
			return fmt.Errorf("the design teacher has %d open %ss; her space shows %d", have, set.kind, set.want)
		}
	}
	return nil
}

type spaceQuestion struct {
	id              int64
	plants          bool
	asked, answered int
}

// spaceAnswers brings forward the answers that make the teacher's participation the sample's: out of one answer
// from each learner a question was asked of (a class question's class, else all her learners), as the app counts.
func (s *seeder) spaceAnswers(teacher int64, pct int) error {
	rows, err := s.pool.Query(s.ctx, `SELECT p.id, p.title = $2,
			CASE WHEN p.scope = 'class' AND p.class_id IS NOT NULL
				THEN (SELECT count(*) FROM classes_classenrollment e WHERE e.enrolled_class_id = p.class_id AND e.status = 'active')
				ELSE (SELECT count(*) FROM (`+teacherLearnersSQL+`) m) END::int,
			(SELECT count(*) FROM net_answers a WHERE a.post_id = p.id)::int
		FROM net_posts p WHERE p.author_id = $1 AND p.kind = 'question' AND p.author_school_id IS NULL ORDER BY p.id`, teacher, plantsPostTitle)
	if err != nil {
		return fmt.Errorf("the teacher's questions: %w", err)
	}
	var qs []spaceQuestion
	for rows.Next() {
		var q spaceQuestion
		if err := rows.Scan(&q.id, &q.plants, &q.asked, &q.answered); err != nil {
			rows.Close()
			return err
		}
		qs = append(qs, q)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	expected, answered := 0, 0
	var others []spaceQuestion
	var room []int
	for _, q := range qs {
		expected += q.asked
		answered += q.answered
		// The plants question keeps the answers its review shows.
		if !q.plants {
			others = append(others, q)
			room = append(room, max(0, q.asked-q.answered))
		}
	}
	if expected == 0 {
		return errors.New("the design teacher's questions were asked of no one")
	}
	spread := spreadAnswers(answersForParticipation(pct, expected)-answered, room)
	for i, q := range others {
		if err := s.exec(`UPDATE net_posts SET answers_before = $2 WHERE id = $1`, q.id, spread[i]); err != nil {
			return err
		}
	}
	return nil
}

// spaceCounts brings forward the likes, comments and shares on the sample's posts, beside those since.
func (s *seeder) spaceCounts(posts []teacherSpacePost) error {
	for _, p := range posts {
		err := s.exec(`UPDATE net_posts p SET
				likes_before = greatest(0, $2 - (SELECT count(*) FROM net_reactions r WHERE r.post_id = p.id AND r.kind = 'like')),
				comments_before = greatest(0, $3 - (SELECT count(*) FROM net_comments c WHERE c.post_id = p.id)),
				shares_before = greatest(0, $4 - (SELECT count(*) FROM net_shares h WHERE h.post_id = p.id))
			WHERE p.title = $1 AND p.author_school_id IS NULL`, p.title, p.likes, p.comments, p.shares)
		if err != nil {
			return fmt.Errorf("counts on %q: %w", p.title, err)
		}
	}
	return nil
}
