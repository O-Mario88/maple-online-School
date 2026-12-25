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
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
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
	standIns, err := s.squadStandIns()
	if err != nil {
		return err
	}
	mates = standInsLast(mates, standIns)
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

// The School Network home's right column (mock learner.learnerFeed): the school Maple is featuring, people at
// the design learner's level in another school to connect with, and the hashtags' post totals.

type samplePerson struct {
	Name   string   `json:"name"`
	Role   string   `json:"role"`
	Place  string   `json:"place"` // the school the person is at
	Avatar assetRef `json:"avatar"`
}

type sampleTag struct {
	Tag   string `json:"tag"`
	Posts int    `json:"posts"`
}

type sampleConcept struct {
	Centre string `json:"centre"`
	Nodes  []struct {
		Label string `json:"label"`
		Tone  string `json:"tone"`
	} `json:"nodes"`
}

// samplePost is one of the home feed's posts as the design shows it: found among the seeded posts by its
// resource's name, or failing that its first line.
type samplePost struct {
	resource, firstLine         string
	concept                     *sampleConcept
	reactions, comments, shares int
}

type networkHomeSample struct {
	featured string // the listed school's name
	people   []samplePerson
	tags     []sampleTag
	posts    []samplePost
}

// featuredFor is how long the seeded featuring lasts.
const featuredFor = 30 * 24 * time.Hour

func networkHomeFromExport(raw json.RawMessage) (networkHomeSample, error) {
	var x struct {
		Posts []struct {
			Body  string `json:"body"`
			Media struct {
				Kind string `json:"kind"`
				sampleConcept
				Resource struct {
					Name string `json:"name"`
				} `json:"resource"`
			} `json:"media"`
			Reactions int `json:"reactions"`
			Comments  int `json:"comments"`
			Shares    int `json:"shares"`
		} `json:"posts"`
		Right []struct {
			Kind   string `json:"kind"`
			School struct {
				Name     string `json:"name"`
				Featured bool   `json:"featured"`
			} `json:"school"`
			People []samplePerson `json:"people"`
			Tags   []sampleTag    `json:"tags"`
		} `json:"right"`
	}
	if err := json.Unmarshal(raw, &x); err != nil {
		return networkHomeSample{}, fmt.Errorf("the network home sample: %w", err)
	}
	var out networkHomeSample
	for _, p := range x.Posts {
		post := samplePost{resource: p.Media.Resource.Name, firstLine: strings.SplitN(p.Body, "\n", 2)[0], reactions: p.Reactions, comments: p.Comments, shares: p.Shares}
		if p.Media.Kind == "concept" {
			concept := p.Media.sampleConcept
			post.concept = &concept
		}
		out.posts = append(out.posts, post)
	}
	for _, c := range x.Right {
		switch c.Kind {
		case "school":
			if c.School.Featured {
				out.featured = c.School.Name
			}
		case "people":
			out.people = c.People
		case "trending":
			out.tags = c.Tags
		}
	}
	if out.featured == "" || len(out.people) == 0 || len(out.tags) == 0 {
		return out, errors.New("the network home sample has no featured school, people or tags")
	}
	return out, nil
}

func seedNetworkHome(s *seeder, pages pagesExport, appRoot string, now time.Time) error {
	var learner struct {
		LearnerFeed json.RawMessage `json:"learnerFeed"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.LearnerFeed) == 0 {
		return fmt.Errorf("the export has no network home sample: %v", err)
	}
	sample, err := networkHomeFromExport(learner.LearnerFeed)
	if err != nil {
		return err
	}
	p, err := s.feedPeople()
	if err != nil {
		return err
	}
	if err := s.exec(`UPDATE network_profiles SET featured_until = $2, featured_by = $3
		WHERE school_id = (SELECT id FROM institutions_institution WHERE name = $1)`, sample.featured, now.Add(featuredFor), p.admin); err != nil {
		return fmt.Errorf("feature %s: %w", sample.featured, err)
	}
	if err := s.peopleToConnect(p, sample.people, appRoot); err != nil {
		return err
	}
	if err := s.postsBefore(sample.posts); err != nil {
		return err
	}
	return s.tagsBefore(sample.tags)
}

// postsBefore gives the design's home feed posts their concept map and the reactions, comments and shares the
// design shows them with, less those the network has recorded.
func (s *seeder) postsBefore(posts []samplePost) error {
	for _, p := range posts {
		find, key := `SELECT id FROM net_posts WHERE resource_name = $1 ORDER BY id LIMIT 1`, p.resource
		if key == "" {
			find, key = `SELECT id FROM net_posts WHERE starts_with(body, $1) ORDER BY id LIMIT 1`, p.firstLine
		}
		id, err := s.scalar(find, key)
		if err != nil {
			return fmt.Errorf("the home feed's post %q: %w", key, err)
		}
		var concept []byte
		if p.concept != nil {
			if concept, err = json.Marshal(p.concept); err != nil {
				return err
			}
		}
		if err := s.exec(`UPDATE net_posts SET concept = $2,
			likes_before = greatest(0, $3 - (SELECT count(*) FROM net_reactions WHERE post_id = $1 AND kind = 'like')),
			comments_before = greatest(0, $4 - (SELECT count(*) FROM net_comments WHERE post_id = $1 AND status = 'published')),
			shares_before = greatest(0, $5 - (SELECT count(*) FROM net_shares WHERE post_id = $1))
			WHERE id = $1`, id, concept, p.reactions, p.comments, p.shares); err != nil {
			return fmt.Errorf("the home feed's post %q: %w", key, err)
		}
	}
	return nil
}

// peopleToConnect puts the design's people at the design learner's level in another listed school, with their
// photos: the teacher teaches the class the learners are in.
func (s *seeder) peopleToConnect(p feedPeople, people []samplePerson, appRoot string) error {
	i := slices.IndexFunc(people, func(x samplePerson) bool { return x.Role == "Teacher" })
	if i < 0 {
		return errors.New("the people to connect with have no teacher")
	}
	// The teacher first, so the class at their own school is the first they teach at the level (the one named).
	t := people[i]
	school, err := s.namedSchool(t.Place)
	if err != nil {
		return err
	}
	teacher, err := s.person(t.Name, "teacher", "")
	if err == nil {
		err = s.member(teacher, school, "class_teacher")
	}
	if err == nil {
		_, err = s.levelClass(p.level, school, teacher)
	}
	if err == nil {
		err = s.sharedProfilePhoto(mediaBlobs(), teacher, filepath.Join(appRoot, filepath.Clean(t.Avatar.Path)))
	}
	if err != nil {
		return fmt.Errorf("%s: %w", t.Name, err)
	}
	// Newest first is how the API lists them, so the last of the design's learners is made first; each is in a
	// class at their own school, which the teacher also takes.
	for j := range people {
		x := people[len(people)-1-j]
		if x.Role == "Teacher" {
			continue
		}
		if err := s.learnerToConnect(x, p.level, teacher, appRoot); err != nil {
			return fmt.Errorf("%s: %w", x.Name, err)
		}
	}
	return nil
}

func (s *seeder) learnerToConnect(x samplePerson, level, teacher int64, appRoot string) error {
	school, err := s.namedSchool(x.Place)
	if err != nil {
		return err
	}
	id, err := s.practiceLearner(x.Name, "", school)
	if err != nil {
		return err
	}
	class, err := s.levelClass(level, school, teacher)
	if err != nil {
		return err
	}
	if err := s.exec(`INSERT INTO classes_classenrollment (status, enrolled_at, enrolled_class_id, student_id) VALUES ('active', now(), $1, $2)`, class, id); err != nil {
		return fmt.Errorf("enrol: %w", err)
	}
	return s.sharedProfilePhoto(mediaBlobs(), id, filepath.Join(appRoot, filepath.Clean(x.Avatar.Path)))
}

// levelClass is a class at the learner's level at another school.
func (s *seeder) levelClass(level, school, teacher int64) (int64, error) {
	class, err := s.scalar(`INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id)
		VALUES ('Senior 3', 'private', true, now(), $1, $2, $3) RETURNING id`, level, school, teacher)
	if err != nil {
		return 0, fmt.Errorf("their class: %w", err)
	}
	return class, nil
}

// namedSchool is the school the sample names, made when Maple doesn't have it.
func (s *seeder) namedSchool(name string) (int64, error) {
	id, err := s.scalar(`SELECT id FROM institutions_institution WHERE name = $1 ORDER BY id LIMIT 1`, name)
	if err == nil || !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	id, err = s.scalar(`INSERT INTO institutions_institution (name, primary_color, secondary_color, country_code, curriculum_track,
		  subscription_plan, is_active, created_at, grade_offerings, school_level, in_grace_period, verified_at)
		VALUES ($1, '#2D4A6E', '#FFFFFF', 'UG', 'uganda', 'growth', true, now(), '[]', 'secondary', false, now()) RETURNING id`, name)
	if err != nil {
		return 0, fmt.Errorf("the school %s: %w", name, err)
	}
	return id, nil
}

// tagsBefore stores each tag's posts from before the records: the design's total less the network's own.
func (s *seeder) tagsBefore(tags []sampleTag) error {
	for _, t := range tags {
		own, err := s.scalar(`SELECT count(*) FROM net_posts WHERE status = 'published' AND scope IN ('maple_level', 'public') AND body ~* ('(^|[^A-Za-z0-9_])' || $1 || '([^A-Za-z0-9_]|$)')`, t.Tag)
		if err != nil {
			return fmt.Errorf("%s's own posts: %w", t.Tag, err)
		}
		if err := s.exec(`INSERT INTO net_tags_before (tag, posts) VALUES ($1, $2) ON CONFLICT (tag) DO UPDATE SET posts = EXCLUDED.posts`, t.Tag, max(0, int64(t.Posts)-own)); err != nil {
			return fmt.Errorf("%s: %w", t.Tag, err)
		}
	}
	return nil
}
