package main

// The activity page's sample in the database (activitypage.go has what is sent): "Starting a School Business" set by
// the practice school's Senior One Mathematics teacher for their class, the class's study squad as the sample
// names it, and a squad member at each stage Edwin's mockups show. As in the learning pilot, nothing a learner or a
// teacher did is written to the tables: each of them does it through Maple's own API, signed in as themselves.

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// activityStages are the stages after the marked learner's, with the learner of the squads who stands at each and the
// key their sign-in has in the accounts file (DESIGN_ACTIVITY_DISCUSSION_EMAIL and so on): two of the squad have
// handed everything in and write in its discussion, one of the class is answering the second part and one has a draft
// begun. The last two are in other squads of the class: the marking workspace's mockup has the rest of this squad's work marked.
var activityStages = []struct{ learner, account string }{
	{"amina", "activity_discussion"}, {"joel", "activity_submitted"}, {"brian", "activity_part2"}, {"ruth", "activity_started"},
}

const (
	// The marked learner handed the work in this many days before it was assessed, and the follow-up the teacher
	// then set opened this many days ago (it opens two weeks after the hand-in).
	activityMarkedAfterDays  = 2
	activityFollowUpOpenDays = 1
	followUpOpensAfterDays   = 14

	// The places the form offers.
	squadUsualSize = 5
)

type activityPageSeed struct {
	s      *seeder
	p      *pilot
	sample activityPageSample
	// marking is the teacher's side of the same sample: the whole class, as the marking workspace's queue lists it.
	marking markingSample

	class, teacher, school int64
	squadID                int64
	task, followUp         pilotActivity
	place                  activityPlace
	blobs                  media.Blobs
	// squads is the teacher's page of the same class, squadIDs each of its squads by its id in the sample, and people
	// its learners by what the sample's rooms call them.
	squads   teacherSquadsSample
	squadIDs map[string]int64
	people   map[string]pilotLearner
	// marked is the learner whose work the sample's results are of; others stand at the stages after it.
	marked pilotLearner
	others []pilotLearner
}

// practiceClassOf finds the practice school's class of a subject at a level, with its teacher and the school.
func (s *seeder) practiceClassOf(level, subjectCode string) (class, teacher, school int64, err error) {
	err = s.pool.QueryRow(s.ctx, `
		SELECT c.id, c.teacher_id, c.institution_id FROM classes_class c
		JOIN institutions_institution i ON i.id = c.institution_id
		JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		JOIN curriculum_subject sub ON sub.id = o.subject_id
		WHERE i.name = $1 AND l.name = $2 AND sub.code = $3`, practiceSchoolName, level, subjectCode).Scan(&class, &teacher, &school)
	if err != nil {
		err = fmt.Errorf("%s's %s %s class: %w", practiceSchoolName, level, subjectCode, err)
	}
	return class, teacher, school, err
}

func (s *seeder) seedActivityPage(blobs media.Blobs, appRoot string) error {
	sample, err := activityPageFromExport(s.pages)
	if err != nil {
		return err
	}
	marking, err := markingSampleFromExport(s.pages)
	if err != nil {
		return err
	}
	if err := marking.checkPlan(); err != nil {
		return err
	}
	squads, err := teacherSquadsFromExport(s.pages)
	if err != nil {
		return err
	}
	a := &activityPageSeed{s: s, sample: sample, marking: marking, squads: squads, blobs: blobs, squadIDs: map[string]int64{}, people: map[string]pilotLearner{}}
	if a.class, a.teacher, a.school, err = s.practiceClassOf(pilotLevel, pilotSubjectCode); err != nil {
		return err
	}
	if a.p, err = newPilot(s); err != nil {
		return err
	}
	err = steps(
		func() error { return a.pictures(appRoot) },
		a.teacherPage,
		a.squad,
		a.leaderboard,
		a.activities,
		a.storePlanResources,
		a.formDraft,
		a.journeys,
		a.discussion,
		a.check,
		a.checkDiscussion,
		func() error { return a.markingClass(appRoot) },
		a.checkMarkingClass,
		a.teacherSquads,
		a.thinkingSteps,
	)
	if err != nil {
		return err
	}
	fmt.Printf("Stored the activity page's sample: %s set by %s for %s's %s Mathematics, its squad %s of %d, and a learner at each stage (marked: %s); the class of %d as the marking workspace lists it, and its %d study squads.\n",
		sample.Title, sample.Teacher.Name, practiceSchoolName, pilotLevel, sample.Squad.Name, len(sample.Squad.Members), a.marked.name, len(marking.Learners), len(squads.Squads))
	return nil
}

func (a *activityPageSeed) pictures(appRoot string) error {
	return pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(a.s.ctx, tx, appRoot, a.sample.pictures()); err != nil {
			return err
		}
		return storeSiteAssets(a.s.ctx, tx, appRoot, a.marking.pictures())
	})
}

// teacherPage gives the class's teacher the sample's picture and a published public page, which is where a
// learner's Ask teacher goes. The teacher already has the sample's name (practiceSubjectFor).
func (a *activityPageSeed) teacherPage() error {
	var name string
	if err := a.s.pool.QueryRow(a.s.ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, a.teacher).Scan(&name); err != nil {
		return fmt.Errorf("the class's teacher: %w", err)
	}
	if name != a.sample.Teacher.Name {
		return fmt.Errorf("the class's teacher is %q and the sample's is %q", name, a.sample.Teacher.Name)
	}
	key := a.sample.teacherPictureKey()
	if err := a.s.exec(`UPDATE accounts_user SET photo_key = $2 WHERE id = $1`, a.teacher, key); err != nil {
		return fmt.Errorf("the teacher's picture: %w", err)
	}
	if err := a.s.exec(`INSERT INTO teacher_storefronts (user_id, handle, title, avatar_asset, about, published) VALUES ($1, $2, 'Mathematics teacher', $3, $4, true)`,
		a.teacher, handleFor(name), key, []string{"I teach Senior One Mathematics at " + practiceSchoolName + ". Write to me about anything in your class work."}); err != nil {
		return fmt.Errorf("the teacher's public page: %w", err)
	}
	return nil
}

// squad makes the class's study squads as the teacher's page draws them (teachersquads_seed.go). The one the
// learner's page names is the squad the work is discussed in, and the learner who signs in for the level takes the
// place of the sample's own learner in it, under their own name.
func (a *activityPageSeed) squad() error {
	s := a.s
	signsIn := s.accountEmails["learner_"+strings.ToLower(pilotLevel)]
	if err := s.pool.QueryRow(s.ctx, `SELECT id, full_name, email FROM accounts_user WHERE email = $1`, signsIn).Scan(&a.marked.id, &a.marked.name, &a.marked.email); err != nil {
		return fmt.Errorf("the %s learner who signs in: %w", pilotLevel, err)
	}
	a.marked.key = fmt.Sprintf("class-%d", a.class)
	return steps(a.findPlace, a.squadLearners, a.makeSquads, a.checkSquadAgrees)
}

// checkSquadAgrees confirms the learner's page and the teacher's name the same learners in the squad.
func (a *activityPageSeed) checkSquadAgrees() error {
	at := slices.IndexFunc(a.squads.Squads, func(q squadDrawn) bool { return q.Name == a.sample.Squad.Name })
	if at < 0 {
		return fmt.Errorf("the teacher's page has no squad called %s", a.sample.Squad.Name)
	}
	names := func(n int, name func(i int) string) []string {
		out := make([]string, n)
		for i := range out {
			out[i] = name(i)
		}
		slices.Sort(out)
		return out
	}
	theirs, ours := a.squads.Squads[at].Members, a.sample.Squad.Members
	if t, o := names(len(theirs), func(i int) string { return theirs[i].Name }), names(len(ours), func(i int) string { return ours[i].Name }); !slices.Equal(t, o) {
		return fmt.Errorf("the squad %s is %v on the teacher's page and %v on the learner's", a.sample.Squad.Name, t, o)
	}
	if !slices.ContainsFunc(ours, a.sample.isMarkedLearner) {
		return fmt.Errorf("the sample's squad has no %s, the learner its feedback is written to", a.sample.markedLearner())
	}
	a.squadID = a.squadIDs[a.squads.Squads[at].ID]
	return nil
}

// testSquadScore is a class squad member's place on the squad's leaderboard, by their position in the squad: the
// week's score and the month's. Edwin asked for sample data so the leaderboard can be tested (24 December 2026). Nothing feeds a squad's scores yet, so these figures are test data for the
// development database and stand for no learner's work.
func testSquadScore(position int) (week, month int) {
	const (
		topWeek, weekStep   = 24, 3
		topMonth, monthStep = 86, 9
	)
	return max(topWeek-weekStep*position, 1), max(topMonth-monthStep*position, 4)
}

// leaderboard gives the class squad's members their test scores, so the squad's leaderboard has something to rank.
func (a *activityPageSeed) leaderboard() error {
	s := a.s
	rows, err := s.pool.Query(s.ctx, `SELECT user_id FROM study_squad_members WHERE squad_id = $1 AND removed_at IS NULL ORDER BY sort_order, user_id`, a.squadID)
	if err != nil {
		return fmt.Errorf("the squad's members: %w", err)
	}
	var members []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return fmt.Errorf("the squad's members: %w", err)
		}
		members = append(members, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return fmt.Errorf("the squad's members: %w", err)
	}
	for i, id := range members {
		week, month := testSquadScore(i)
		if err := s.exec(`UPDATE study_squad_members SET week_score = $3, month_score = $4 WHERE squad_id = $1 AND user_id = $2`,
			a.squadID, id, week, month); err != nil {
			return fmt.Errorf("a squad member's test scores: %w", err)
		}
	}
	return nil
}

// newMember makes a learner of the class who is in its squads. One who stands at a stage of the learner's page signs
// in, and their sign-in is in the accounts file under that stage; the others are only read by their teacher.
func (a *activityPageSeed) newMember(m squadMember, stage string) (pilotLearner, error) {
	first, _, _ := strings.Cut(m.Full, " ")
	l := pilotLearner{name: m.Full, key: a.marked.key, email: fmt.Sprintf("learner.%s.%s@%s", strings.ToLower(pilotLevel), strings.ToLower(first), designEmailDomain)}
	password := "!"
	if stage != "" {
		password, a.s.accountEmails[stage] = a.s.password, l.email
	}
	var err error
	if l.id, err = a.s.practiceAccount(l.name, l.email, password, a.school); err != nil {
		return l, err
	}
	if err := a.s.enrolID(a.class, l.id); err != nil {
		return l, fmt.Errorf("%s joins the class: %w", l.name, err)
	}
	return l, nil
}

// findPlace finds where the sample's work sits in the curriculum, which is where the pilot's task does: Business
// Arithmetic, with the outcomes and elements it assesses.
func (a *activityPageSeed) findPlace() error {
	view, err := a.p.call(a.marked.id, http.MethodGet, a.p.learnerPath(a.marked, a.p.task, ""), nil, 0, http.StatusOK)
	if err != nil {
		return fmt.Errorf("where %s sits in the curriculum: %w", a.p.task.title, err)
	}
	var like struct {
		Activity struct {
			ClassLevelID int64 `json:"class_level_id"`
			SubjectID    int64 `json:"subject_id"`
			Topics       []struct {
				ID int64 `json:"id"`
			} `json:"topics"`
			Outcomes []struct {
				ID int64 `json:"id"`
			} `json:"outcomes"`
			Elements []struct {
				ID int64 `json:"id"`
			} `json:"elements"`
		} `json:"activity"`
	}
	raw, err := json.Marshal(view)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, &like); err != nil {
		return fmt.Errorf("where %s sits in the curriculum: %w", a.p.task.title, err)
	}
	at := activityPlace{level: like.Activity.ClassLevelID, subject: like.Activity.SubjectID, elements: []int64{}}
	for _, t := range like.Activity.Topics {
		at.topics = append(at.topics, t.ID)
	}
	for _, o := range like.Activity.Outcomes {
		at.outcomes = append(at.outcomes, o.ID)
	}
	for _, e := range like.Activity.Elements {
		at.elements = append(at.elements, e.ID)
	}
	if len(at.topics) == 0 || len(at.outcomes) == 0 {
		return fmt.Errorf("%s names no topic or no outcome", a.p.task.title)
	}
	a.place = at
	return nil
}

// activities has the teacher set the activity and the follow-up task, where the pilot's task sits.
func (a *activityPageSeed) activities() error {
	at := a.place
	var err error
	if a.task, err = a.set(a.sample.activityBody(at)); err != nil {
		return err
	}
	a.followUp, err = a.set(a.sample.followUpTaskBody(at))
	return err
}

// set has the teacher create and publish an activity, and reads its criteria.
func (a *activityPageSeed) set(body map[string]any) (pilotActivity, error) {
	out := pilotActivity{title: fmt.Sprint(body["title"])}
	made, err := a.p.call(a.teacher, http.MethodPost, "/api/v1/activities/", body, 0, http.StatusCreated)
	if err != nil {
		return out, fmt.Errorf("set %s: %w", out.title, err)
	}
	id, _ := made["id"].(float64)
	if out.id = int64(id); out.id == 0 || made["status"] != "published" {
		return out, fmt.Errorf("%s was not published: %v", out.title, made["status"])
	}
	rows, err := a.s.pool.Query(a.s.ctx, `SELECT c.id, c.max_marks FROM assessment_rubric_criteria c
		JOIN learning_activities x ON x.rubric_id = c.rubric_id WHERE x.id = $1 ORDER BY c.position, c.id`, out.id)
	if err != nil {
		return out, fmt.Errorf("the criteria of %s: %w", out.title, err)
	}
	out.criteria, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (pilotCriterion, error) {
		var c pilotCriterion
		return c, row.Scan(&c.id, &c.marks)
	})
	return out, err
}

// journeys puts each member where a mockup shows the page: the marked learner's work assessed with a follow-up
// plan under way, two members with both parts handed in (they write in the discussion), one with Part 1 handed in and one
// with a draft just begun.
func (a *activityPageSeed) journeys() error {
	return steps(
		a.markedJourney,
		func() error { _, err := a.handInBoth(a.others[0]); return err },
		func() error { _, err := a.handInBoth(a.others[1]); return err },
		func() error { _, err := a.handInPartOne(a.others[2]); return err },
		func() error { return a.begin(a.others[3]) },
	)
}

// saveWork keeps a learner's first answer, step by step.
func (a *activityPageSeed) saveWork(l pilotLearner, work json.RawMessage) error {
	view, err := a.p.call(l.id, http.MethodGet, a.p.learnerPath(l, a.task, ""), nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	_, revision := attemptOf(view)
	if _, err := a.p.call(l.id, http.MethodPut, a.p.learnerPath(l, a.task, "attempt/"), map[string]any{"work": work}, revision, http.StatusOK); err != nil {
		return fmt.Errorf("%s saves %s: %w", l.name, a.task.title, err)
	}
	return nil
}

// begin saves the first step with nothing written yet, as a learner who has just opened the work has it.
func (a *activityPageSeed) begin(l pilotLearner) error {
	answers := make([]string, len(a.sample.Tasks))
	blank, err := json.Marshal(map[string]any{"step": "understand", "understand": map[string]string{"task": "", "information": ""},
		"plan":  map[string]any{"strategies": []string{}, "why": "", "steps": []string{}, "prediction": ""},
		"solve": map[string]any{"answers": answers, "changes": []string{}, "checks": []string{}}, "reflect": map[string]string{}})
	if err != nil {
		return err
	}
	return a.saveWork(l, blank)
}

// handInPartOne saves the sample's work as the learner's and hands it in. It answers the work's id and revision.
func (a *activityPageSeed) handInPartOne(l pilotLearner) (attempt int64, err error) {
	if err := a.saveWork(l, a.sample.Work); err != nil {
		return 0, err
	}
	view, err := a.p.call(l.id, http.MethodPost, a.p.learnerPath(l, a.task, "attempt/submit/"), nil, 0, http.StatusOK)
	if err != nil {
		return 0, fmt.Errorf("%s hands in %s: %w", l.name, a.task.title, err)
	}
	attempt, _ = attemptOf(view)
	return attempt, nil
}

// handInBoth hands in the first answer, then answers the second part's questions as the sample has them.
func (a *activityPageSeed) handInBoth(l pilotLearner) (int64, error) {
	attempt, err := a.handInPartOne(l)
	if err != nil {
		return 0, err
	}
	view, err := a.p.call(l.id, http.MethodGet, a.p.learnerPath(l, a.task, ""), nil, 0, http.StatusOK)
	if err != nil {
		return 0, err
	}
	_, revision := attemptOf(view)
	if _, err := a.p.call(l.id, http.MethodPut, a.p.learnerPath(l, a.task, "attempt/second-part/"), map[string]any{"answers": a.sample.PartTwo.Answers}, revision, http.StatusOK); err != nil {
		return 0, fmt.Errorf("%s answers the second part: %w", l.name, err)
	}
	if _, err := a.p.call(l.id, http.MethodPost, a.p.learnerPath(l, a.task, "attempt/second-part/submit/"), nil, 0, http.StatusOK); err != nil {
		return 0, fmt.Errorf("%s hands in the second part: %w", l.name, err)
	}
	return attempt, nil
}

// markedJourney: both parts handed in, the working marked, the work assessed two days later with the sample's marks, and
// the follow-up plan the teacher then scheduled, with its first lesson watched (markingplan_seed.go).
func (a *activityPageSeed) markedJourney() error {
	var work int64
	return steps(
		func() (err error) { work, err = a.handInBoth(a.marked); return },
		func() error { return a.markWorking(work) },
		func() error { return a.age(work, activityMarkedAfterDays) },
		func() error {
			body, err := a.sample.assessmentBody(a.task.criteria, a.marked.name)
			if err != nil {
				return err
			}
			if _, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/", work), body, 0, http.StatusCreated); err != nil {
				return fmt.Errorf("assess %s: %w", a.task.title, err)
			}
			return nil
		},
		func() error { return a.schedulePlan(work) },
		func() error { return a.startPlan(work) },
		func() error { return a.checkPlan(work) },
	)
}

// age moves one piece of work back by days, with its hand-ins, assessments, evidence and follow-ups, as that many
// days passing leaves it. The pilot's age moves everything a learner did; the marked learner has the pilot's own
// work too, which stays where the pilot left it.
func (a *activityPageSeed) age(attempt int64, days int) error {
	by := fmt.Sprintf("%d days", days)
	for _, q := range []string{
		`UPDATE activity_attempts SET started_at = started_at - $2::interval, saved_at = saved_at - $2::interval,
		   submitted_at = submitted_at - $2::interval, second_submitted_at = second_submitted_at - $2::interval WHERE id = $1`,
		`UPDATE activity_submissions SET submitted_at = submitted_at - $2::interval WHERE attempt_id = $1`,
		`UPDATE activity_assessments SET assessed_at = assessed_at - $2::interval, superseded_at = superseded_at - $2::interval WHERE attempt_id = $1`,
		`UPDATE competency_evidence e SET recorded_at = e.recorded_at - $2::interval, superseded_at = e.superseded_at - $2::interval
		 WHERE e.source_id IN (SELECT x.id FROM activity_assessments x WHERE x.attempt_id = $1) AND e.source_kind IN ('activity_of_integration', 'practical')`,
		`UPDATE activity_follow_ups SET opens_at = opens_at - $2::interval, due_at = due_at - $2::interval, created_at = created_at - $2::interval
		 WHERE source_attempt_id = $1`,
	} {
		if err := a.s.exec(q, attempt, by); err != nil {
			return fmt.Errorf("move the work back %s: %w", by, err)
		}
	}
	return nil
}

// rewriteEvent writes the assessment's event again from the records, now that they carry their dates.
func (a *activityPageSeed) rewriteEvent(attempt int64) error {
	return pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
		var assessment int64
		if err := tx.QueryRow(a.s.ctx, `SELECT id FROM activity_assessments WHERE attempt_id = $1 AND outcome = 'assessed' AND superseded_at IS NULL`, attempt).Scan(&assessment); err != nil {
			return fmt.Errorf("the assessment of the marked work: %w", err)
		}
		event := fmt.Sprintf("activity-assessment-%d", assessment)
		if _, err := tx.Exec(a.s.ctx, `DELETE FROM analytics_processing_events WHERE event_id = $1`, event); err != nil {
			return fmt.Errorf("clear the assessment's event: %w", err)
		}
		if err := dbgen.New(tx).AddActivityAssessedEvent(a.s.ctx, assessment); err != nil {
			return fmt.Errorf("the assessment's event: %w", err)
		}
		_, err := tx.Exec(a.s.ctx, `UPDATE analytics_processing_events e SET occurred_at = x.assessed_at FROM activity_assessments x WHERE x.id = $1 AND e.event_id = $2`, assessment, event)
		return err
	})
}

// check confirms through the API that each member reads the page at their stage, with the teacher and the squad
// beside it and the head's picture one of the site's own.
func (a *activityPageSeed) check() error {
	want := []struct {
		l      pilotLearner
		status string
		second bool
		squad  squadDrawn
	}{{l: a.marked, status: "assessed", second: true}, {l: a.others[0], status: "submitted", second: true}, {l: a.others[1], status: "submitted", second: true},
		{l: a.others[2], status: "submitted"}, {l: a.others[3], status: "in_progress"}}
	for i := range want {
		want[i].squad = a.discussedIn(want[i].l)
	}
	var wrong []string
	for _, w := range want {
		view, err := a.p.call(w.l.id, http.MethodGet, a.p.learnerPath(w.l, a.task, ""), nil, 0, http.StatusOK)
		if err != nil {
			return err
		}
		work, _ := view["attempt"].(map[string]any)
		teacher, _ := view["teacher"].(map[string]any)
		squad, _ := view["squad"].(map[string]any)
		activity, _ := view["activity"].(map[string]any)
		members, _ := squad["members"].(float64)
		switch {
		case work["status"] != w.status:
			wrong = append(wrong, fmt.Sprintf("%s's work is %v, want %s", w.l.name, work["status"], w.status))
		case (work["second_handed_in_at"] != nil) != w.second:
			wrong = append(wrong, fmt.Sprintf("%s's second part handed in: %v, want %v", w.l.name, work["second_handed_in_at"] != nil, w.second))
		case teacher["name"] != a.sample.Teacher.Name || teacher["page"] != handleFor(a.sample.Teacher.Name) || teacher["photo"] != site.AssetURL(a.sample.teacherPictureKey()):
			wrong = append(wrong, fmt.Sprintf("%s's teacher card is %v", w.l.name, teacher))
		case squad["name"] != w.squad.Name || int(members) != len(w.squad.Members):
			wrong = append(wrong, fmt.Sprintf("%s's squad card is %v", w.l.name, squad))
		case activity["hero_picture"] != pictureURL(a.sample.Art):
			wrong = append(wrong, fmt.Sprintf("the head's picture is %v", activity["hero_picture"]))
		}
	}
	ahead, err := a.s.scalar(`SELECT count(*) FROM activity_follow_ups WHERE learner_id = $1 AND activity_id = $2 AND status = 'scheduled' AND opens_at > now() AND plan_id IS NOT NULL`,
		a.marked.id, a.followUp.id)
	if err != nil {
		return err
	}
	if ahead != 1 {
		wrong = append(wrong, fmt.Sprintf("%s has %d follow-ups ahead on %s, want 1", a.marked.name, ahead, a.followUp.title))
	}
	if len(wrong) > 0 {
		return errors.New("the activity page's sample is not as planned: " + strings.Join(wrong, "; "))
	}
	return nil
}
