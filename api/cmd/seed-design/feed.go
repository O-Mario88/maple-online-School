package main

import (
	"fmt"
	"path/filepath"
	"time"
)

// kampala is the schools' clock (East Africa Time has no daylight saving).
var kampala = time.FixedZone("EAT", 3*60*60)

// nextKampala is the next time it is this hour in Kampala: later today, or tomorrow once it has passed.
func nextKampala(now time.Time, hour int) time.Time {
	local := now.In(kampala)
	at := time.Date(local.Year(), local.Month(), local.Day(), hour, 0, 0, 0, kampala)
	if !at.After(now) {
		at = at.AddDate(0, 0, 1)
	}
	return at.UTC()
}

const (
	imageDir    = "../mobile/assets/images/mock"
	assetDir    = "../mobile/assets/images"
	learnerRows = 30
	// sampleAnswers is how many of the learner's level have answered the plants question (the
	// sample's "32 learners have answered" counts these, not invented numbers).
	sampleAnswers = 6
	// firstAnswerMinutes is how long ago the first sample answer came in; the next come a minute apart.
	firstAnswerMinutes = 70
)

type netPost struct {
	author, asSchool          int64
	kind, scope               string
	school, level             int64
	subject, title, body      string
	due                       *time.Time
	images                    []string
	resName, resSize, resKind string
	ago                       time.Duration
}

type feedPeople struct {
	learner, teacher, head, parent, achieng, admin int64
	// school and level are the demo learner's own class's; headSchool is the school the demo
	// school admin runs first, which posts as itself.
	school, level, headSchool int64
	classmates                []int64
	listed                    map[string]int64 // network slug -> school id
}

// seedNetworkFeed writes the School Network sample's posts (references 1–6) for the demo people: the
// demo teacher's question and project for the demo learner's level, a classmate's notes, teachers'
// ideas, and posts by the demo school and listed schools, with answers, likes and a follow.
func (s *seeder) seedNetworkFeed() error {
	p, err := s.feedPeople()
	if err != nil {
		return err
	}
	now := time.Now()
	due := nextKampala(now, 18)
	openDay, fair := now.AddDate(0, 0, 4), now.AddDate(0, 0, 7)
	webinar := nextKampala(now.AddDate(0, 0, 10), 16)
	posts := []netPost{
		{author: p.teacher, kind: "question", scope: "maple_level", level: p.level, subject: "Science", title: "Why do plants need sunlight to grow?",
			body: "Write a short explanation in 3–5 sentences.", due: &due, images: []string{imageDir + "/net-plant.jpg"}, ago: time.Hour},
		{author: p.teacher, kind: "project", scope: "maple_level", level: p.level, title: "Our School Environment Project",
			body: "Let’s work in groups to identify ways to keep our school clean and green.", images: []string{imageDir + "/net-recycle.jpg"}, ago: 3 * time.Hour},
		{author: p.classmates[0], kind: "resource", scope: "school_level", school: p.school, level: p.level,
			body: "Here is my helpful note on the water cycle. I hope it helps our revision!", images: []string{imageDir + "/lib-c-water-cycle.png"},
			resName: "The Water Cycle – Simple Notes (PDF)", resSize: "850 KB", resKind: "Notes", ago: 3*time.Hour + 20*time.Minute},
		{author: p.classmates[1], kind: "question", scope: "school_level", school: p.school, level: p.level, subject: "Science",
			body: "Why does the rate of photosynthesis increase with light intensity, and does it keep increasing indefinitely?", ago: 5 * time.Hour},
		{author: p.teacher, kind: "idea", scope: "teachers", title: "Active Learning in Large Classes",
			body:   "Here’s a strategy I’ve been using to boost engagement in larger classes — the Think-Pair-Share model with subject-specific prompts. It’s simple, inclusive, and has improved participation and understanding. What strategies work for you? #LearnerEngagement",
			images: []string{imageDir + "/net-teacher-class.jpg"}, resName: "Think-Pair-Share: Classroom Guide (PDF)", resSize: "1.4 MB", resKind: "Teaching Strategy", ago: 3 * time.Hour},
		{author: p.achieng, kind: "idea", scope: "teachers", title: "Teaching Idea: Making Fractions Fun 🍊",
			body:    "I used everyday objects (orange, paper strips and a pitcher) to help learners understand fractions. Here’s the activity guide. #ClassroomManagement",
			resName: "Fractions Activity Guide (PDF)", resSize: "1.2 MB", resKind: "Classroom Activity", ago: 5 * time.Hour},
		{author: p.head, asSchool: p.headSchool, kind: "post", scope: "public",
			body:   "Our Robotics Team has qualified for the National STEM Challenge! 🏆\nProud of our learners for their creativity, teamwork and innovation. #STEMEducation",
			images: []string{imageDir + "/net-robotics.jpg", imageDir + "/net-trophy.jpg"}, ago: 6 * time.Hour},
		{author: p.head, asSchool: p.headSchool, kind: "event", scope: "public", title: "Open Day", body: "Tour our campus, meet our teachers and see our science labs.", due: &openDay, ago: 20 * time.Hour},
		{author: p.head, asSchool: p.headSchool, kind: "vacancy", scope: "public", title: "Mathematics Teacher (Secondary)", body: "Full-time · Kampala. Apply by the end of the month.", ago: 26 * time.Hour},
		{author: p.head, asSchool: p.listed["riverside"], kind: "post", scope: "public",
			body:   "Our learners represented us at the National STEM Challenge and emerged among the top 5!\nA great example of curiosity, teamwork and innovation in action. 🚀🏆 #STEMEducation #SchoolInnovation",
			images: []string{imageDir + "/net-science-fair.jpg", imageDir + "/net-robotics.jpg"}, ago: 7 * time.Hour},
		{author: p.head, asSchool: p.listed["greenhill"], kind: "event", scope: "public", title: "Inter-School Science Fair", body: "Schools across the region bring their best projects. #STEMEducation", due: &fair, ago: 30 * time.Hour},
		{author: p.head, asSchool: p.listed["lakeview"], kind: "post", scope: "public",
			body:   "Applications for our 2027 intake are now open! 🎓\nJoin a globally connected school shaping future-ready leaders. #LearnerLeadership #UniversityPathways",
			images: []string{assetDir + "/network-campus.jpg"}, ago: 28 * time.Hour},
		{author: p.achieng, kind: "resource", scope: "maple_level", level: p.level, subject: "Biology",
			body:    "Quick revision tip for IGCSE Biology: Use concept maps to link ideas across topics. Here’s a simple example to help you get started. 🌱🧪",
			resName: "Ecosystems: Revision Notes (PDF)", resSize: "1.2 MB", resKind: "Study Resource", ago: 4 * time.Hour},
		{author: p.admin, kind: "event", scope: "teachers", title: "Using Projects to Build Problem-Solving Skills", body: "Online Webinar · 4:00 PM EAT",
			due: &webinar, ago: 2 * 24 * time.Hour},
	}
	ids := make([]int64, len(posts))
	stored := map[string]string{} // image file -> media id, so a photo used twice is stored once
	for i, post := range posts {
		if ids[i], err = s.netPost(post, now, stored); err != nil {
			return fmt.Errorf("post %q: %w", post.title+post.body[:min(len(post.body), 30)], err)
		}
	}
	return s.feedReactions(p, ids)
}

// feedPeople finds the demo accounts, the demo learner's own class's school and level, their
// classmates, a second sample teacher and the listed schools.
func (s *seeder) feedPeople() (feedPeople, error) {
	p := feedPeople{listed: map[string]int64{}}
	for _, x := range []struct {
		dst   *int64
		email string
	}{{&p.learner, s.accountEmails["student"]}, {&p.teacher, s.accountEmails["teacher"]}, {&p.head, s.accountEmails["institution"]}, {&p.parent, s.accountEmails["parent"]}, {&p.admin, s.accountEmails["admin"]}} {
		id, err := s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, x.email)
		if err != nil {
			return p, fmt.Errorf("demo account %s: %w", x.email, err)
		}
		*x.dst = id
	}
	// The learner's own class is the one at their highest level, as the app shows it (lib/network/live-learning.ts).
	err := s.pool.QueryRow(s.ctx, `SELECT c.institution_id, c.class_level_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' ORDER BY c.class_level_id DESC, c.id LIMIT 1`, p.learner).Scan(&p.school, &p.level)
	if err != nil {
		return p, fmt.Errorf("the demo learner's class: %w", err)
	}
	p.headSchool, err = s.scalar(`SELECT institution_id FROM institutions_institutionmembership WHERE user_id = $1 AND status = 'active' ORDER BY id LIMIT 1`, p.head)
	if err != nil {
		return p, fmt.Errorf("the demo school admin's school: %w", err)
	}
	rows, err := s.pool.Query(s.ctx, `SELECT DISTINCT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE c.institution_id = $1 AND c.class_level_id = $2 AND e.student_id <> $3 AND e.status = 'active' ORDER BY e.student_id`, p.school, p.level, p.learner)
	if err != nil {
		return p, err
	}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return p, err
		}
		p.classmates = append(p.classmates, id)
	}
	rows.Close()
	standIns, err := s.squadStandIns()
	if err != nil {
		return p, err
	}
	p.classmates = standInsLast(p.classmates, standIns)
	p.classmates = p.classmates[:min(len(p.classmates), learnerRows)]
	if len(p.classmates) < 2 {
		return p, fmt.Errorf("the demo learner needs two classmates, found %d", len(p.classmates))
	}
	if p.achieng, err = s.scalar(`SELECT id FROM accounts_user WHERE email LIKE 'ms.achieng@%' UNION ALL SELECT $1 LIMIT 1`, p.teacher); err != nil {
		return p, err
	}
	for _, slug := range []string{"riverside", "greenhill", "lakeview"} {
		id, err := s.scalar(`SELECT school_id FROM network_profiles WHERE slug = $1`, slug)
		if err != nil {
			return p, fmt.Errorf("listed school %s: %w", slug, err)
		}
		p.listed[slug] = id
	}
	return p, nil
}

func nullable(id int64) *int64 {
	if id == 0 {
		return nil
	}
	return &id
}

func (s *seeder) netPost(p netPost, now time.Time, stored map[string]string) (int64, error) {
	images := make([]string, 0, len(p.images))
	for _, file := range p.images {
		id, ok := stored[file]
		if !ok {
			var err error
			if id, err = s.storeImage(mediaBlobs(), p.author, filepath.Clean(file)); err != nil {
				return 0, err
			}
			stored[file] = id
		}
		images = append(images, id)
	}
	return s.scalar(`INSERT INTO net_posts (author_id, author_school_id, kind, scope, school_id, level_id, subject, title, body, due_at,
		images, resource_name, resource_size, resource_kind, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::uuid[], $12, $13, $14, $15) RETURNING id`,
		p.author, nullable(p.asSchool), p.kind, p.scope, nullable(p.school), nullable(p.level), p.subject, p.title, p.body, p.due,
		images, p.resName, p.resSize, p.resKind, now.Add(-p.ago))
}

// feedReactions: classmates answer the teacher's question (one with the teacher's feedback), people
// like and mark posts helpful, and the parent follows the listed Riverside.
func (s *seeder) feedReactions(p feedPeople, ids []int64) error {
	question, notes, idea, robotics, riverside := ids[0], ids[2], ids[4], ids[6], ids[9]
	answers := []string{
		"Plants use sunlight to make their own food in photosynthesis. The leaves trap light with chlorophyll.",
		"Sunlight gives plants energy to turn water and carbon dioxide into sugar and oxygen.",
		"Without sunlight a plant cannot make food, so it grows weak and its leaves turn yellow.",
	}
	for i, learner := range p.classmates[:min(len(p.classmates), sampleAnswers)] {
		// About an hour ago, oldest first, as the teacher's review of the answers lists them.
		at := time.Now().Add(-time.Duration(firstAnswerMinutes-i) * time.Minute)
		if err := s.exec(`INSERT INTO net_answers (post_id, learner_id, body, created_at) VALUES ($1, $2, $3, $4)`, question, learner, answers[i%len(answers)], at); err != nil {
			return fmt.Errorf("answer: %w", err)
		}
	}
	if err := s.exec(`UPDATE net_answers SET helpful = true, feedback = 'Well explained — you named chlorophyll and photosynthesis.', feedback_at = now()
		WHERE post_id = $1 AND learner_id = $2`, question, p.classmates[0]); err != nil {
		return err
	}
	likers := append([]int64{p.parent, p.teacher}, p.classmates...)
	for _, r := range []struct {
		post   int64
		kind   string
		people []int64
	}{{notes, "helpful", p.classmates[1:]}, {idea, "like", []int64{p.head, p.achieng}}, {robotics, "like", likers}, {riverside, "like", likers[:2]}} {
		for _, who := range r.people {
			if err := s.exec(`INSERT INTO net_reactions (post_id, user_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, r.post, who, r.kind); err != nil {
				return fmt.Errorf("reaction: %w", err)
			}
		}
	}
	return s.exec(`INSERT INTO net_follows (user_id, school_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, p.parent, p.listed["riverside"])
}
