package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// The class's study squads in the database (teachersquads.go has what is read and sent). The teacher sets each squad
// up, gives it what it studies from and its group work, and marks its learners' own checks; the learners write in its
// room and do their parts, each signed in as themselves, through Maple's API. Then the times are set to the sample's.
// Two things have nothing behind them yet and are stored as they are drawn: the case about a shared file (a squad
// takes no files) and the activity log, which goes back over days before the records and has a Teams session in it.

// squadTopics is the topic of the class's syllabus each squad of the sample studies, with the outcomes it works on.
// The sample calls a topic by what a learner would say; the squads carry the syllabus's own name for it.
var squadTopics = map[string]struct {
	topic    string
	outcomes []string
}{
	"business-arithmetic": {topic: "Business Arithmetic"},
	"algebra-lab":         {"Algebra 1", []string{"Write statements in algebraic form", "Manipulate simple algebraic equations"}},
	"geometry-circle":     {"General and Angle Properties of Geometric Figures", []string{"Identify different angles", "Solve problems involving angles at a point"}},
	"number-sense":        {"Fractions, Percentages and Decimals", []string{"Describe different types of fractions", "Work out problems from real-life situations"}},
	"data-explorers":      {"Data Collection and Presentation", nil},
}

// squadItemTopic is the squad whose topic each thing in the sample's library is on.
var squadItemTopic = map[string]string{
	"book-business": "business-arithmetic", "video-percentages": "business-arithmetic", "lesson-costs": "business-arithmetic", "paper-business": "business-arithmetic",
	"book-fractions": "number-sense", "paper-fractions": "number-sense", "video-charts": "data-explorers", "lesson-equations": "algebra-lab",
}

const (
	squadsPath = "/api/v1/class-squads/"
	// A squad begins its day, and a check is handed in, at this hour.
	squadHour = 8
	// The first check was done this many days before the squad began, and the second this many days after.
	checkBeforeDays = 3
	checkAfterDays  = 5
	// A recorded lesson lasts long enough to count as one.
	squadLessonSeconds = 38 * 60
	squadBlobDir       = "library/design-squads/"
)

// squadLearners makes the learners of the squads. Those who stand at a stage of the learner's page sign in.
func (a *activityPageSeed) squadLearners() error {
	marked := a.sample.markedLearner()
	found := false
	for _, m := range a.squads.Members {
		who := a.marked
		if first, _, _ := strings.Cut(m.Full, " "); first == marked {
			found = true
		} else {
			stage := ""
			for _, s := range activityStages {
				if s.learner == m.Key {
					stage = s.account
				}
			}
			var err error
			if who, err = a.newMember(m, stage); err != nil {
				return err
			}
		}
		a.people[m.Key] = who
		// The face the squad shows is the learner's own photo, so the page's top bar shows it too.
		if m.Face != nil && m.Face.Path != "" {
			if err := a.s.exec(`UPDATE accounts_user SET photo_key = $2 WHERE id = $1`, who.id, activityPictureKey(*m.Face)); err != nil {
				return fmt.Errorf("the photo of %s: %w", m.Full, err)
			}
		}
	}
	if !found {
		return fmt.Errorf("the squads have no %s, the learner the feedback is written to", marked)
	}
	for _, s := range activityStages {
		l, ok := a.people[s.learner]
		if !ok {
			return fmt.Errorf("the stage %s needs %s, who is in no squad", s.account, s.learner)
		}
		a.others = append(a.others, l)
	}
	return nil
}

// squadPlace is where a squad's work sits in the syllabus.
func (a *activityPageSeed) squadPlace(squad string) (activityPlace, error) {
	on, ok := squadTopics[squad]
	if !ok {
		return activityPlace{}, fmt.Errorf("the squad %s has no topic of the syllabus", squad)
	}
	rows, err := a.s.pool.Query(a.s.ctx, `SELECT t.id, o.id, o.description FROM curriculum_topic t JOIN curriculum_topiccompetency o ON o.topic_id = t.id
		WHERE t.name = $1 AND t.class_level_id = $2 AND t.subject_id = $3 ORDER BY o.id`, on.topic, a.place.level, a.place.subject)
	if err != nil {
		return activityPlace{}, fmt.Errorf("the topic %s: %w", on.topic, err)
	}
	at := activityPlace{level: a.place.level, subject: a.place.subject, elements: a.place.elements}
	var topic, outcome int64
	var words string
	if _, err := pgx.ForEachRow(rows, []any{&topic, &outcome, &words}, func() error {
		at.topics = []int64{topic}
		if len(on.outcomes) == 0 || slices.ContainsFunc(on.outcomes, func(o string) bool { return strings.HasPrefix(words, o) }) {
			at.outcomes = append(at.outcomes, outcome)
		}
		return nil
	}); err != nil {
		return activityPlace{}, fmt.Errorf("the topic %s: %w", on.topic, err)
	}
	if len(at.outcomes) == 0 || (len(on.outcomes) > 0 && len(at.outcomes) != len(on.outcomes)) {
		return activityPlace{}, fmt.Errorf("the syllabus has no topic %s with the outcomes %v", on.topic, on.outcomes)
	}
	return at, nil
}

// asks sends a request to a squad as the class's teacher.
func (a *activityPageSeed) asks(squad, path string, body map[string]any, want int) (map[string]any, error) {
	return a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("%s%d/%s", squadsPath, a.squadIDs[squad], path), body, 0, want)
}

// makeSquads has the teacher make each squad, in the sample's order, and open the chats that were ever open.
func (a *activityPageSeed) makeSquads() error {
	days, err := a.squads.days(time.Now())
	if err != nil {
		return err
	}
	helpers := map[string]int64{}
	for _, name := range a.squads.Roster.CoModerators {
		if helpers[name], err = a.s.staff(name, "subject_teacher", a.school); err != nil {
			return fmt.Errorf("the co-moderator %s: %w", name, err)
		}
	}
	for _, q := range a.squads.Squads {
		if err := a.makeSquad(q, days, helpers); err != nil {
			return fmt.Errorf("the squad %s: %w", q.Name, err)
		}
	}
	return nil
}

func (a *activityPageSeed) makeSquad(q squadDrawn, days sampleDays, helpers map[string]int64) error {
	room := a.squads.Rooms[q.ID]
	at, err := a.squadPlace(q.ID)
	if err != nil {
		return err
	}
	keys, err := a.squads.keysOf(q)
	if err != nil {
		return err
	}
	ids := make([]int64, len(keys))
	for i, key := range keys {
		ids[i] = a.people[key].id
	}
	body := map[string]any{
		"class_id": a.class, "name": q.Name, "topic_id": at.topics[0], "outcome_ids": at.outcomes, "learner_ids": ids,
		"description": room.Description, "objective": room.Objective, "max_members": max(len(ids), squadUsualSize),
		"starts_on": days.date(room.Start), "ends_on": days.date(room.End), "rules": a.squads.Roster.Rules, "allow_video": true, "allow_group_work": true,
	}
	if room.CoModerator != "" {
		body["co_moderator_id"] = helpers[room.CoModerator]
	}
	made, err := a.p.call(a.teacher, http.MethodPost, squadsPath, body, 0, http.StatusCreated)
	if err != nil {
		return err
	}
	id, _ := made["id"].(float64)
	a.squadIDs[q.ID] = int64(id)
	if q.Setup.Moderator != "" {
		if _, err := a.asks(q.ID, "moderate/", nil, http.StatusOK); err != nil {
			return err
		}
	}
	if q.Chat != squadchat.Closed {
		if _, err := a.asks(q.ID, "chat/", map[string]any{"chat": squadchat.Open}, http.StatusOK); err != nil {
			return err
		}
	}
	// The squad began on its first day, or was made before a day that is still to come.
	began, err := time.ParseInLocation(time.DateOnly, min(days.date(room.Start), days.date(a.squads.Today)), days.zone)
	if err != nil {
		return err
	}
	began = began.Add(squadHour * time.Hour)
	if err := a.s.exec(`UPDATE study_squads SET created_at = $2 WHERE id = $1`, a.squadIDs[q.ID], began); err != nil {
		return err
	}
	return a.s.exec(`UPDATE study_squad_members SET joined_at = $2 WHERE squad_id = $1`, a.squadIDs[q.ID], began)
}

// discussedIn is the squad a learner discusses the sample's work in: the one on its topic, else their first.
func (a *activityPageSeed) discussedIn(l pilotLearner) squadDrawn {
	var first squadDrawn
	for _, q := range a.squads.Squads {
		keys, err := a.squads.keysOf(q)
		if err != nil || !slices.ContainsFunc(keys, func(key string) bool { return a.people[key].id == l.id }) {
			continue
		}
		if a.squadIDs[q.ID] == a.squadID {
			return q
		}
		if first.ID == "" {
			first = q
		}
	}
	return first
}

// teacherSquads fills the squads the teacher made: roles, messages, cases, resources, group work, checks and the log.
func (a *activityPageSeed) teacherSquads() error {
	days, err := a.squads.days(time.Now())
	if err != nil {
		return err
	}
	cases := map[string]int64{}
	return steps(
		a.squadRoles,
		func() error { return a.squadMessages(days, cases) },
		func() error { return a.squadRequests(days) },
		func() error { return a.squadLibrary(days) },
		func() error { return a.classOffers(days) },
		func() error { return a.squadProjects(days) },
		func() error { return a.squadChecks(days) },
		a.pauseSquads,
		func() error { return a.squadLog(days, cases) },
		a.checkTeacherSquads,
	)
}

func (a *activityPageSeed) squadRoles() error {
	for _, q := range a.squads.Squads {
		for key, role := range a.squads.Rooms[q.ID].Roles {
			if _, err := a.asks(q.ID, fmt.Sprintf("members/%d/role/", a.people[key].id), map[string]any{"role": role}, http.StatusOK); err != nil {
				return fmt.Errorf("%s's %s: %w", q.Name, role, err)
			}
		}
	}
	return nil
}

// squadMessages has each message of each room written by its author, marked by the teacher and reported as drawn.
func (a *activityPageSeed) squadMessages(days sampleDays, cases map[string]int64) error {
	for _, q := range a.squads.Squads {
		var slug string
		if err := a.s.pool.QueryRow(a.s.ctx, `SELECT slug FROM study_squads WHERE id = $1`, a.squadIDs[q.ID]).Scan(&slug); err != nil {
			return fmt.Errorf("the address of %s: %w", q.Name, err)
		}
		said := a.squads.Rooms[q.ID].Said
		for i, m := range said {
			id, err := a.squadSays(q.ID, slug, m)
			if err != nil {
				return fmt.Errorf("%s's message %q: %w", q.Name, m.Text, err)
			}
			at, err := days.clock(a.squads.dayOf(m), m.Time)
			if err != nil {
				return err
			}
			if err := a.s.exec(`UPDATE study_squad_messages SET created_at = $2, time_label = $3, held_at = CASE WHEN held_at IS NOT NULL THEN $2::timestamptz END,
				pinned_at = CASE WHEN pinned_at IS NOT NULL THEN $2::timestamptz END WHERE id = $1`, id, at, m.Time); err != nil {
				return fmt.Errorf("the time of %q: %w", m.Text, err)
			}
			for _, c := range a.squads.Cases {
				if c.Squad != q.ID || c.message() != m.ID || i == 0 {
					continue
				}
				// Whoever wrote the message before it is who reports it.
				if cases[c.ID], err = a.squadCase(c, slug, a.people[said[i-1].By].id, id, at.Add(time.Minute)); err != nil {
					return fmt.Errorf("the case %s: %w", c.ID, err)
				}
			}
		}
	}
	return nil
}

// squadRequests has each learner who asks to join a squad do so, at the time drawn.
func (a *activityPageSeed) squadRequests(days sampleDays) error {
	for _, q := range a.squads.Squads {
		for _, one := range a.squads.Rooms[q.ID].Asking {
			var slug string
			if err := a.s.pool.QueryRow(a.s.ctx, `SELECT slug FROM study_squads WHERE id = $1`, a.squadIDs[q.ID]).Scan(&slug); err != nil {
				return fmt.Errorf("the address of %s: %w", q.Name, err)
			}
			at, err := days.clock(a.squads.Today, one.Time)
			if err != nil {
				return err
			}
			learner := a.people[one.By].id
			if _, err := a.p.call(learner, http.MethodPut, "/api/v1/learner/squads/"+slug+"/ask/", map[string]any{"asking": true}, 0, http.StatusOK); err != nil {
				return fmt.Errorf("%s asks to join %s: %w", one.By, q.Name, err)
			}
			if err := a.s.exec(`UPDATE study_squad_join_requests SET asked_at = $3 WHERE squad_id = $1 AND learner_id = $2`, a.squadIDs[q.ID], learner, at); err != nil {
				return err
			}
		}
	}
	return nil
}

func (a *activityPageSeed) squadSays(squad, slug string, m squadSaid) (int64, error) {
	if m.By != squadTeacherKey {
		stored, err := a.p.call(a.people[m.By].id, http.MethodPost, "/api/v1/learner/squads/"+slug+"/messages/", map[string]any{"body": m.Text}, 0, http.StatusCreated)
		if err != nil {
			return 0, err
		}
		id, err := strconv.ParseInt(fmt.Sprint(stored["id"]), 10, 64)
		if err != nil {
			return 0, fmt.Errorf("the message was stored without an id: %w", err)
		}
		return id, a.marks(squad, m, id)
	}
	stored, err := a.asks(squad, "messages/", map[string]any{"text": m.Text}, http.StatusCreated)
	if err != nil {
		return 0, err
	}
	id, _ := stored["id"].(float64)
	return int64(id), a.marks(squad, m, int64(id))
}

// marks are what the teacher did to a message: pinned it, checked it or corrected it.
func (a *activityPageSeed) marks(squad string, m squadSaid, id int64) error {
	for _, mark := range []struct {
		done bool
		path string
		body map[string]any
	}{{m.Pinned, "pin", map[string]any{"pinned": true}}, {m.Verified, "verify", map[string]any{"verified": true}}, {m.Correction != "", "correct", map[string]any{"text": m.Correction}}} {
		if !mark.done {
			continue
		}
		if _, err := a.asks(squad, fmt.Sprintf("messages/%d/%s/", id, mark.path), mark.body, http.StatusOK); err != nil {
			return err
		}
	}
	return nil
}

// squadCase opens a case about a message, or finds the one Maple opened when it held a link, and sets when it opened.
func (a *activityPageSeed) squadCase(c squadCase, slug string, reporter, message int64, at time.Time) (int64, error) {
	switch c.Kind {
	case "report":
		if _, err := a.p.call(reporter, http.MethodPost, "/api/v1/learner/squads/"+slug+"/reports/",
			map[string]any{"message_id": strconv.FormatInt(message, 10), "reason": c.About}, 0, http.StatusCreated); err != nil {
			return 0, err
		}
	case "file":
		if err := a.s.exec(`INSERT INTO study_squad_cases (squad_id, message_id, kind) VALUES ($1, $2, 'file')`, a.squadIDs[c.Squad], message); err != nil {
			return 0, err
		}
		if err := a.s.exec(`UPDATE study_squad_messages SET held_at = created_at WHERE id = $1`, message); err != nil {
			return 0, err
		}
	}
	id, err := a.s.scalar(`UPDATE study_squad_cases SET opened_at = $2 WHERE message_id = $1 AND kind = $3 RETURNING id`, message, at, c.Kind)
	if err != nil {
		return 0, fmt.Errorf("the case was not opened: %w", err)
	}
	return id, nil
}

// squadLibrary stores what the sample's library holds and gives each squad its share.
func (a *activityPageSeed) squadLibrary(days sampleDays) error {
	refs := map[string]string{}
	for _, x := range a.squads.Library {
		at, err := a.squadPlace(squadItemTopic[x.ID])
		if err != nil {
			return fmt.Errorf("%s: %w", x.Title, err)
		}
		if err := pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
			refs[x.ID], err = a.storeSquadItem(tx, x, at, days)
			return err
		}); err != nil {
			return fmt.Errorf("%s: %w", x.Title, err)
		}
	}
	for _, q := range a.squads.Squads {
		for _, id := range a.squads.Rooms[q.ID].Resources {
			if _, err := a.asks(q.ID, "resources/", map[string]any{"ref": refs[id]}, http.StatusOK); err != nil {
				return fmt.Errorf("give %s %s: %w", q.Name, id, err)
			}
		}
	}
	return nil
}

func (a *activityPageSeed) storeSquadItem(tx pgx.Tx, x squadItem, at activityPlace, days sampleDays) (string, error) {
	switch x.Kind {
	case "lesson":
		held, err := time.ParseInLocation(time.DateOnly, days.date(squadLessonDay[x.ID]), days.zone)
		if err != nil {
			return "", err
		}
		id, err := storeCourseLesson(a.s.ctx, tx, courseClass{class: a.class}, at.topics[0], courseLessonSeed{title: x.Title, kind: "video", seconds: squadLessonSeconds}, held.Add(squadHour*time.Hour))
		return fmt.Sprintf("lesson:%d", id), err
	case "video":
		id, err := a.storeItem(tx, planResource{Title: x.Title, Why: "A short lesson your teacher chose for the squad."}, "video", squadVideoMinutes[x.ID]*60, at.topics[0])
		return "item:" + id, err
	case "paper":
		return a.storeSquadPages(tx, x, "mock_exam", at)
	}
	return a.storeSquadPages(tx, x, "textbook", at)
}

// squadLessonDay is the sample's day each recorded lesson was held, and squadVideoMinutes how long each video lasts,
// as the sample's library says of them.
var (
	squadLessonDay    = map[string]string{"lesson-costs": "2026-12-16", "lesson-equations": "2026-12-18"}
	squadVideoMinutes = map[string]int{"video-percentages": 6, "video-charts": 5}
)

func (a *activityPageSeed) storeSquadPages(tx pgx.Tx, x squadItem, contentType string, at activityPlace) (string, error) {
	id, err := a.storeItem(tx, planResource{Title: x.Title, Why: "Read this before the squad's next meeting."}, contentType, 0, at.topics[0])
	if err != nil {
		return "", err
	}
	data := samplePagePDF(x.Title, "Mathematics, Senior 1", "Try each question on your own before you compare answers.")
	sum := sha256.Sum256(data)
	key := squadBlobDir + hex.EncodeToString(sum[:16])
	if err := a.blobs.Put(a.s.ctx, key, data); err != nil {
		return "", err
	}
	_, err = tx.Exec(a.s.ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
		VALUES ($1::uuid, 'application/pdf', $2, $3, $4, $5, $6)`, id, len(data), hex.EncodeToString(sum[:]), key, a.teacher, slugOf(x.Title)+".pdf")
	return "item:" + id, err
}

// squadProjects has the teacher set each squad its group work, and each learner whose part is in write it.
func (a *activityPageSeed) squadProjects(days sampleDays) error {
	for _, t := range a.squads.Tasks {
		if err := a.squadProject(t, days.date(t.Due)); err != nil {
			return fmt.Errorf("the group work %s: %w", t.Title, err)
		}
	}
	return nil
}

func (a *activityPageSeed) squadProject(t squadTask, due string) error {
	at, err := a.squadPlace(t.Squad)
	if err != nil {
		return err
	}
	made, err := a.p.call(a.teacher, http.MethodPost, "/api/v1/activities/", t.project(at, due), 0, http.StatusCreated)
	if err != nil {
		return err
	}
	number, _ := made["id"].(float64)
	id := int64(number)
	if _, err := a.asks(t.Squad, "tasks/", map[string]any{"activity_id": id}, http.StatusOK); err != nil {
		return err
	}
	does := func(who int64, method, path string, body map[string]any) (map[string]any, error) {
		return a.p.call(who, method, fmt.Sprintf("/api/v1/learner/subjects/%s/projects/%d/%s", a.marked.key, id, path), body, 0, http.StatusOK)
	}
	var first int64
	for _, part := range t.Parts {
		if part.Evidence == "" {
			continue
		}
		key, err := a.squads.keyOf(part.By.Name)
		if err != nil {
			return err
		}
		more, ok := squadParts[part.Evidence]
		if !ok {
			return fmt.Errorf("nothing is written for the part %q", part.Evidence)
		}
		who := a.people[key].id
		if first == 0 {
			first = who
		}
		if _, err := does(who, http.MethodPut, "contribution/", map[string]any{"contribution": part.Evidence + "\n" + more, "self_assessment": map[string]string{}}); err != nil {
			return err
		}
	}
	if t.Status != "submitted" {
		return nil
	}
	var milestone int64
	if err := a.s.pool.QueryRow(a.s.ctx, `SELECT id FROM project_milestones WHERE activity_id = $1 ORDER BY id LIMIT 1`, id).Scan(&milestone); err != nil {
		return fmt.Errorf("its milestone: %w", err)
	}
	if _, err := does(first, http.MethodPost, fmt.Sprintf("milestones/%d/submit/", milestone), map[string]any{"text": "Each of us has a part, and we meet on Friday to put them together."}); err != nil {
		return err
	}
	if _, err = does(first, http.MethodPost, "final/submit/", map[string]any{"text": squadReport}); err != nil {
		return err
	}
	return a.defend(t, does)
}

// squadReport is the report the Business Arithmetic squad handed in; its figures are the activity page's own.
const squadReport = "We recommend maize.\nWith UGX 400,000 the club can buy 4 bags of maize for UGX 340,000 and earn UGX 60,000. " +
	"Beans also earned UGX 60,000 until transport rose to UGX 15,000 a bag. Now 3 bags of beans cost UGX 345,000 and earn UGX 45,000, so maize earns more."

// squadChecks has the learners do the squad's two checks and the teacher mark them, so the squad's progress is read
// from assessed work: one check from before it began, and one since.
func (a *activityPageSeed) squadChecks(days sampleDays) error {
	today, err := time.Parse(time.DateOnly, days.date(a.squads.Today))
	if err != nil {
		return err
	}
	for _, q := range a.squads.Squads {
		room := a.squads.Rooms[q.ID]
		began, err := time.Parse(time.DateOnly, min(days.date(room.Start), days.date(a.squads.Today)))
		if err != nil {
			return err
		}
		ago := int(today.Sub(began).Hours() / 24)
		if err := a.squadCheck(q, room.Checks.Before, room.Checks.Max, ago+checkBeforeDays, func(m squadMarks) (*int16, bool) { return m.Before, false }); err != nil {
			return fmt.Errorf("%s's first check: %w", q.Name, err)
		}
		if err := a.squadCheck(q, room.Checks.After, room.Checks.Max, ago-checkAfterDays, func(m squadMarks) (*int16, bool) { return m.After, m.Helped }); err != nil {
			return fmt.Errorf("%s's second check: %w", q.Name, err)
		}
	}
	return nil
}

// squadCheck is one check, handed in this many days ago by each learner with a mark in it. Whoever had help did it
// while it was guided; the teacher then set it to be done alone.
func (a *activityPageSeed) squadCheck(q squadDrawn, title string, most int16, ago int, markOf func(squadMarks) (*int16, bool)) error {
	marks := a.squads.Rooms[q.ID].Marks
	done := map[bool][]string{}
	for _, m := range a.squads.Members {
		if mark, helped := markOf(marks[m.Key]); mark != nil {
			done[helped] = append(done[helped], m.Key)
		}
	}
	if len(done) == 0 {
		return nil
	}
	at, err := a.squadPlace(q.ID)
	if err != nil {
		return err
	}
	check, err := a.set(squadCheck(title, most, at))
	if err != nil {
		return err
	}
	for _, help := range []struct {
		given bool
		body  map[string]any
	}{{true, map[string]any{"mode": "guided", "prompts": map[string]string{"plan": "Which question will you begin with, and why?"}}}, {false, map[string]any{"mode": "independent"}}} {
		if len(done[help.given]) == 0 {
			continue
		}
		if _, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/%d/guidance/", check.id), help.body, 0, http.StatusCreated); err != nil {
			return fmt.Errorf("the guidance of %s: %w", title, err)
		}
		for _, key := range done[help.given] {
			mark, _ := markOf(marks[key])
			if err := a.doesCheck(a.people[key], check, *mark, ago); err != nil {
				return fmt.Errorf("%s: %w", a.people[key].name, err)
			}
		}
	}
	return nil
}

func (a *activityPageSeed) doesCheck(l pilotLearner, check pilotActivity, mark int16, ago int) error {
	if _, err := a.p.call(l.id, http.MethodPut, a.p.learnerPath(l, check, "attempt/"), map[string]any{"work": squadCheckWork}, 0, http.StatusOK); err != nil {
		return err
	}
	view, err := a.p.call(l.id, http.MethodPost, a.p.learnerPath(l, check, "attempt/submit/"), nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	work, _ := attemptOf(view)
	body, err := squadCheckAssessment(check.criteria, mark)
	if err != nil {
		return err
	}
	if _, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/", work), body, 0, http.StatusCreated); err != nil {
		return err
	}
	return steps(func() error { return a.age(work, ago) }, func() error { return a.rewriteEvent(work) })
}

// pauseSquads pauses each chat the sample draws paused, for the reason its log gives.
func (a *activityPageSeed) pauseSquads() error {
	for _, q := range a.squads.Squads {
		if q.Chat != squadchat.Paused {
			continue
		}
		reason := "Paused by the teacher."
		for _, e := range a.squads.Log {
			if e.Squad == q.ID && e.Kind == "chat_paused" {
				reason = e.Reason
			}
		}
		if _, err := a.asks(q.ID, "chat/", map[string]any{"chat": squadchat.Paused, "reason": reason}, http.StatusOK); err != nil {
			return fmt.Errorf("pause %s: %w", q.Name, err)
		}
	}
	return nil
}

// squadLog keeps the sample's log as the squads' own: the lines this run left are of the moment it ran, not of the
// days the sample shows.
func (a *activityPageSeed) squadLog(days sampleDays, cases map[string]int64) error {
	ids := make([]int64, 0, len(a.squadIDs))
	for _, id := range a.squadIDs {
		ids = append(ids, id)
	}
	return pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(a.s.ctx, `DELETE FROM study_squad_events WHERE squad_id = ANY($1)`, ids); err != nil {
			return fmt.Errorf("the log of this run: %w", err)
		}
		for i := len(a.squads.Log) - 1; i >= 0; i-- {
			e := a.squads.Log[i]
			who := a.teacher
			if e.By.Learner {
				key, err := a.squads.keyOf(e.By.Name)
				if err != nil {
					return err
				}
				who = a.people[key].id
			}
			var about any
			if e.Case != "" {
				about = cases[e.Case]
			}
			if _, err := tx.Exec(a.s.ctx, `INSERT INTO study_squad_events (squad_id, at, actor_id, kind, from_chat, to_chat, reason, case_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				a.squadIDs[e.Squad], days.at(e.At), who, e.Kind, e.From, e.To, e.Reason, about); err != nil {
				return fmt.Errorf("the log's %s: %w", e.Kind, err)
			}
		}
		return nil
	})
}

// checkTeacherSquads reads the page as the teacher does and confirms it is the sample's.
func (a *activityPageSeed) checkTeacherSquads() error {
	var wrong []string
	reads := func(path string) (map[string]any, error) {
		return a.p.call(a.teacher, http.MethodGet, squadsPath+path, nil, 0, http.StatusOK)
	}
	expect := func(what string, got, want any) {
		if fmt.Sprint(got) != fmt.Sprint(want) {
			wrong = append(wrong, fmt.Sprintf("%s: %v, want %v", what, got, want))
		}
	}
	listed, err := reads("")
	if err != nil {
		return err
	}
	bySquad := map[int64]map[string]any{}
	for _, one := range anyList(listed["squads"]) {
		q, _ := one.(map[string]any)
		id, _ := q["id"].(float64)
		bySquad[int64(id)] = q
	}
	for _, q := range a.squads.Squads {
		got := bySquad[a.squadIDs[q.ID]]
		setup, _ := got["setup"].(map[string]any)
		expect(q.Name+"'s chat", got["chat"], q.Chat)
		expect(q.Name+"'s learners", len(anyList(got["people"])), len(q.Members))
		expect(q.Name+"'s moderator", setup["moderator"], q.Setup.Moderator)
		if err := a.checkSquadRoom(q, reads, expect); err != nil {
			return err
		}
	}
	offered, err := reads("from-class/")
	if err != nil {
		return err
	}
	ready := map[string]map[string]any{}
	for _, one := range anyList(offered["classes"]) {
		o, _ := one.(map[string]any)
		ready[fmt.Sprint(o["title"])] = o
	}
	for _, o := range a.squads.Offers {
		expect("who came to "+o.Title, ready[o.Title]["came"], len(o.came("", "")))
		expect("the squads of "+o.Title, len(anyList(ready[o.Title]["groups"])), len(o.Groups))
	}
	waiting, err := reads("cases/")
	if err != nil {
		return err
	}
	expect("the cases", len(anyList(waiting["cases"])), len(a.squads.Cases))
	work, err := reads("tasks/")
	if err != nil {
		return err
	}
	given := map[string]map[string]any{}
	for _, one := range anyList(work["tasks"]) {
		t, _ := one.(map[string]any)
		given[fmt.Sprint(t["title"])] = t
	}
	expect("the group work", len(given), len(a.squads.Tasks))
	for _, t := range a.squads.Tasks {
		expect(t.Title, given[t.Title]["status"], t.Status)
		expect(t.Title+"'s parts", len(anyList(given[t.Title]["parts"])), len(t.Parts))
	}
	log, err := reads("log/")
	if err != nil {
		return err
	}
	expect("the log", len(anyList(log["events"])), len(a.squads.Log))
	if len(wrong) > 0 {
		return errors.New("the teacher's squads are not as planned: " + strings.Join(wrong, "; "))
	}
	return nil
}

func (a *activityPageSeed) checkSquadRoom(q squadDrawn, reads func(string) (map[string]any, error), expect func(what string, got, want any)) error {
	room, at := a.squads.Rooms[q.ID], fmt.Sprintf("%d/", a.squadIDs[q.ID])
	study, err := reads(at + "resources/")
	if err != nil {
		return err
	}
	expect(q.Name+"'s resources", len(anyList(study["resources"])), len(room.Resources))
	progress, err := reads(at + "progress/")
	if err != nil {
		return err
	}
	byID := map[int64]map[string]any{}
	for _, one := range anyList(progress["learners"]) {
		l, _ := one.(map[string]any)
		id, _ := l["learner_id"].(float64)
		byID[int64(id)] = l
	}
	keys, err := a.squads.keysOf(q)
	if err != nil {
		return err
	}
	for _, key := range keys {
		m, got := room.Marks[key], byID[a.people[key].id]
		for _, side := range []struct {
			name, task string
			want       *int16
			helped     bool
		}{{"before", room.Checks.Before, m.Before, false}, {"after", room.Checks.After, m.After, m.Helped}} {
			work, _ := got[side.name].(map[string]any)
			if side.want == nil {
				continue
			}
			support := "alone"
			if side.helped {
				support = "helped"
			}
			expect(fmt.Sprintf("%s's %s in %s", key, side.name, q.Name), fmt.Sprint(work["task"], work["marks"], work["support"]), fmt.Sprint(side.task, *side.want, support))
		}
	}
	return nil
}
