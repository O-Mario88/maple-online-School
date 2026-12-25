package main

// The learning pilot (docs/learning-framework.md, step 8; the critical thinking and independent learning brief,
// section 5): Senior One Mathematics as NCDC's syllabus has it, and Business Arithmetic's Activity of Integration,
// Maize or beans?, at each stage of its journey for learners of two schools and one independent learner.
//
// Nothing a learner or a teacher did is written to the tables here. Each learner's work is saved, handed in,
// assessed, corrected and followed up through Maple's own API, signed in as that learner or teacher, so what is
// stored is what the API stores and its rules decided it. The API works in the present, so between steps a
// learner's records are moved back in time, as the days passing would have left them, and the assessment events
// are then written again from the records with the dates they now carry. The independence measures are not
// stored: Python works them out from the events when the API next runs with analytics.
//
// The answers are sample content written for Maple's demonstration.

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	accountapi "github.com/O-Mario88/maple-online-School/api/internal/account"
	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/classsquads"
	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerlesson"
	"github.com/O-Mario88/maple-online-School/api/internal/learning"
	"github.com/O-Mario88/maple-online-School/api/internal/lessons"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/livesessions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/subjects"
	"github.com/O-Mario88/maple-online-School/api/internal/teachergrading"
)

const (
	pilotSyllabusSet  = "ug-lower-secondary"
	pilotSyllabusFile = "s1/mathematics.yaml"
	pilotLevel        = "S1"
	pilotSubjectCode  = "MATH"
	pilotSchoolName   = "Maple Pilot School"
	// The syllabus codes of the pilot's task, its follow-up task, and an earlier task learners do without prompts.
	pilotTaskCode     = "s1-math-13-aoi"
	pilotTransferCode = "s1-math-13-transfer"
	pilotEarlierCode  = "s1-math-12-aoi"
	// The topic the independent learner's tutor set them work on.
	pilotTutorTopic = "s1-math-12"

	levelFurther = "further_practice"
	levelDev     = "developing"
	levelDemo    = "demonstrating"
)

// pilotActivity is one of Maple's activities as the pilot uses it.
type pilotActivity struct {
	id       int64
	title    string
	kinds    []string
	criteria []pilotCriterion
}

type pilotCriterion struct {
	id    int64
	marks *int16
}

// pilotLearner is a learner and the subject key their Mathematics has in the API: their class's, or for an
// independent learner the subject of their own set-up.
type pilotLearner struct {
	id    int64
	name  string
	email string
	key   string
}

// pilotAnswer is a learner's work on an activity. evidence has the words for each kind of evidence the activity asks.
type pilotAnswer struct {
	understanding, plan, response string
	evidence                      map[string]string
	second                        string
}

type pilot struct {
	s      *seeder
	api    http.Handler
	tokens *identity.TokenIssuer

	task, transfer, earlier pilotActivity
	learners                []int64
	// assessor is who assesses each learner's work: their school's teacher, or an independent learner's tutor.
	assessor map[int64]int64
}

func (s *seeder) seedLearningPilot() error {
	topics, err := s.importPilotSyllabus()
	if err != nil {
		return err
	}
	p, err := newPilot(s)
	if err != nil {
		return err
	}
	if err := p.publishGuidance(); err != nil {
		return err
	}
	if err := p.practiceSchool(); err != nil {
		return fmt.Errorf("%s: %w", practiceSchoolName, err)
	}
	if err := p.pilotSchool(); err != nil {
		return fmt.Errorf("%s: %w", pilotSchoolName, err)
	}
	if err := p.independentLearner(); err != nil {
		return fmt.Errorf("the independent learner: %w", err)
	}
	events, err := p.rewriteEvents()
	if err != nil {
		return err
	}
	if err := p.check(events); err != nil {
		return fmt.Errorf("the pilot is not as planned: %w", err)
	}
	fmt.Printf("Stored the learning pilot: Senior One Mathematics from the syllabus (%d topics), and %s at every stage for %d learners of %s, %s and one independent learner, with %d assessments waiting for analysis.\n",
		topics, p.task.title, len(p.learners), practiceSchoolName, pilotSchoolName, events)
	return nil
}

// importPilotSyllabus imports Senior One Mathematics as the curriculum import does, and answers how many topics it has.
func (s *seeder) importPilotSyllabus() (int, error) {
	names, err := syllabus.Files(pilotSyllabusSet)
	if err != nil {
		return 0, err
	}
	for _, name := range names {
		if !strings.HasSuffix(name, pilotSyllabusFile) {
			continue
		}
		report, err := importSyllabus(s.ctx, s.pool, name)
		if err != nil {
			return 0, err
		}
		return report.TopicsAdded + report.TopicsUpdated, nil
	}
	return 0, fmt.Errorf("the syllabus set %s has no %s", pilotSyllabusSet, pilotSyllabusFile)
}

// newPilot mounts the learner's and the teacher's activity routes as the API serves them, behind its own sign-in
// check. The signing key is made here and never leaves this run.
func newPilot(s *seeder) (*pilot, error) {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		return nil, fmt.Errorf("a signing key for the pilot: %w", err)
	}
	ids := identity.NewPostgresStore(s.pool)
	tokens := &identity.TokenIssuer{SigningKey: key, AccessTTL: time.Hour, RefreshTTL: time.Hour}
	auth := identity.NewHandler(ids, ids, ids, tokens, false)
	r := chi.NewRouter()
	// Squad chat is open in the seeder's own API, so the sample's squad members write their discussion through it. A
	// real API keeps its own switch (SQUAD_CHAT_OPEN): with it off, learners read what is stored and cannot write.
	subjects.NewHandler(s.pool, library.NewPostgresStore(s.pool), auth.RequireUser).WithSquadChat(true).Mount(r)
	// The class's teacher makes the class's study squad there too.
	classsquads.NewHandler(s.pool, auth.RequireUser).WithSquadChat(true).Mount(r)
	// Its learners write in the squad's own room there.
	accountapi.NewHandler(s.pool, auth.RequireUser).WithSquadChat(true).Mount(r)
	// A learner says there what they have done of the study their teacher set.
	studyrecs.NewHandler(s.pool, auth.RequireUser, nil).Mount(r)
	// The teacher sets an assignment there, and asks in a lesson's video, a live class and a book, where learners answer.
	learning.NewHandler(learning.NewPostgresStore(s.pool), ids, auth.RequireUser).Mount(r)
	// Its learners hand the assignment in there, and the teacher marks it.
	assignmentwork.NewHandler(s.pool, auth.RequireUser).Mount(r)
	teachergrading.NewHandler(s.pool, auth.RequireUser).Mount(r)
	lessons.NewHandler(lessons.NewPostgresStore(s.pool), auth.RequireUser).Mount(r)
	livesessions.NewHandler(livesessions.NewPostgresStore(s.pool), access.NewLiveAllowance(s.pool), auth.RequireUser).Mount(r)
	learnerlesson.NewHandler(s.pool, auth.RequireUser).Mount(r)
	library.NewHandler(library.NewPostgresStore(s.pool), auth.RequireUser, library.Files{Blobs: mediaBlobs(), Links: library.FileSigner(key)}).Mount(r)
	p := &pilot{s: s, api: r, tokens: tokens, assessor: map[int64]int64{}}
	var err error
	for code, a := range map[string]*pilotActivity{pilotTaskCode: &p.task, pilotTransferCode: &p.transfer, pilotEarlierCode: &p.earlier} {
		if *a, err = p.activity(code); err != nil {
			return nil, err
		}
	}
	return p, nil
}

func (p *pilot) activity(code string) (pilotActivity, error) {
	var a pilotActivity
	var rubric int64
	if err := p.s.pool.QueryRow(p.s.ctx, `SELECT id, title, evidence_kinds, rubric_id FROM learning_activities
		WHERE syllabus_code = $1 AND origin = 'maple' AND status = 'published'`, code).Scan(&a.id, &a.title, &a.kinds, &rubric); err != nil {
		return a, fmt.Errorf("Maple's activity %s: %w", code, err)
	}
	rows, err := p.s.pool.Query(p.s.ctx, `SELECT id, max_marks FROM assessment_rubric_criteria WHERE rubric_id = $1 ORDER BY position, id`, rubric)
	if err != nil {
		return a, fmt.Errorf("the criteria of %s: %w", code, err)
	}
	defer rows.Close()
	for rows.Next() {
		var c pilotCriterion
		if err := rows.Scan(&c.id, &c.marks); err != nil {
			return a, err
		}
		a.criteria = append(a.criteria, c)
	}
	return a, rows.Err()
}

// call sends a request to the API as user and answers its body; any status but want is an error.
func (p *pilot) call(user int64, method, path string, body any, revision int64, want int) (map[string]any, error) {
	headers := map[string]string{}
	if revision > 0 {
		headers["If-Match"] = fmt.Sprint(revision)
	}
	return p.send(user, method, path, body, headers, want)
}

// send is call with headers of its own.
func (p *pilot) send(user int64, method, path string, body any, headers map[string]string, want int) (map[string]any, error) {
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			return nil, err
		}
	}
	pair, err := p.tokens.IssuePair(user)
	if err != nil {
		return nil, fmt.Errorf("sign in for the pilot: %w", err)
	}
	req := httptest.NewRequest(method, path, &buf).WithContext(p.s.ctx)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+pair.Access)
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	p.api.ServeHTTP(rec, req)
	if rec.Code != want {
		return nil, fmt.Errorf("%s %s answered %d: %s", method, path, rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		return nil, fmt.Errorf("%s %s: %w", method, path, err)
	}
	return out, nil
}

func (p *pilot) learnerPath(l pilotLearner, a pilotActivity, rest string) string {
	return fmt.Sprintf("/api/v1/learner/subjects/%s/activities/%d/%s", l.key, a.id, rest)
}

// attemptOf reads the id and revision of the work in a learner's view of an activity (0, 0 before they start).
func attemptOf(view map[string]any) (id, revision int64) {
	work, _ := view["attempt"].(map[string]any)
	a, _ := work["id"].(float64)
	r, _ := work["revision"].(float64)
	return int64(a), int64(r)
}

// save keeps the learner's work as a draft.
func (p *pilot) save(l pilotLearner, a pilotActivity, ans pilotAnswer) error {
	view, err := p.call(l.id, http.MethodGet, p.learnerPath(l, a, ""), nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	_, revision := attemptOf(view)
	evidence := map[string]any{}
	for _, kind := range a.kinds {
		text, ok := ans.evidence[kind]
		if !ok {
			return fmt.Errorf("%s has no %s for %s", l.name, kind, a.title)
		}
		evidence[kind] = map[string]string{"text": text}
	}
	body := map[string]any{"plan": ans.plan, "response": ans.response, "evidence": evidence}
	if ans.understanding != "" {
		body["understanding"] = ans.understanding
	}
	_, err = p.call(l.id, http.MethodPut, p.learnerPath(l, a, "attempt/"), body, revision, http.StatusOK)
	return err
}

// does saves the learner's work and hands it in, then answers the second part where the answer has one. It
// answers the work's id.
func (p *pilot) does(l pilotLearner, a pilotActivity, ans pilotAnswer) (int64, error) {
	if err := p.save(l, a, ans); err != nil {
		return 0, fmt.Errorf("%s saves %s: %w", l.name, a.title, err)
	}
	view, err := p.call(l.id, http.MethodPost, p.learnerPath(l, a, "attempt/submit/"), nil, 0, http.StatusOK)
	if err != nil {
		return 0, fmt.Errorf("%s hands in %s: %w", l.name, a.title, err)
	}
	attempt, revision := attemptOf(view)
	if ans.second == "" {
		return attempt, nil
	}
	if _, err := p.call(l.id, http.MethodPut, p.learnerPath(l, a, "attempt/second-part/"), map[string]any{"response": ans.second}, revision, http.StatusOK); err != nil {
		return 0, fmt.Errorf("%s answers the second part: %w", l.name, err)
	}
	if _, err := p.call(l.id, http.MethodPost, p.learnerPath(l, a, "attempt/second-part/submit/"), nil, 0, http.StatusOK); err != nil {
		return 0, fmt.Errorf("%s hands in the second part: %w", l.name, err)
	}
	return attempt, nil
}

// pilotMarks is the marks a level earns on a criterion that carries marks: all of them, half (rounded up) or none.
func pilotMarks(level string, max int16) int16 {
	switch level {
	case levelDemo:
		return max
	case levelDev:
		return int16(math.Ceil(float64(max) / 2))
	}
	return 0
}

// assessment is a teacher's assessment as the API takes it: a level for each criterion in the rubric's order, marks
// where a criterion carries them, and the grid's scores for work that is assessed.
func (p *pilot) assessment(a pilotActivity, outcome, feedback string, levels []string, grid [4]int16) (map[string]any, error) {
	if len(levels) != len(a.criteria) {
		return nil, fmt.Errorf("%s has %d criteria and %d levels were given", a.title, len(a.criteria), len(levels))
	}
	criteria := make([]map[string]any, len(levels))
	for i, c := range a.criteria {
		criteria[i] = map[string]any{"criterion_id": c.id, "level": levels[i]}
		if c.marks != nil {
			criteria[i]["marks"] = pilotMarks(levels[i], *c.marks)
		}
	}
	body := map[string]any{"outcome": outcome, "feedback": feedback, "criteria": criteria}
	if outcome == "assessed" {
		body["scores"] = map[string]int16{"relevance": grid[0], "accuracy": grid[1], "coherence": grid[2], "excellence": grid[3]}
	}
	return body, nil
}

func (p *pilot) assess(teacher, attempt int64, a pilotActivity, outcome, feedback string, levels []string, grid [4]int16) error {
	body, err := p.assessment(a, outcome, feedback, levels, grid)
	if err != nil {
		return err
	}
	if _, err := p.call(teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/", attempt), body, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("assess %s: %w", a.title, err)
	}
	return nil
}

func (p *pilot) correct(teacher, attempt int64, a pilotActivity, reason, feedback string, levels []string, grid [4]int16) error {
	body, err := p.assessment(a, "assessed", feedback, levels, grid)
	if err != nil {
		return err
	}
	delete(body, "outcome") // a correction is always of assessed work, and its request names no outcome
	body["reason"] = reason
	if _, err := p.call(teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/assessment/correction/", attempt), body, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("correct %s: %w", a.title, err)
	}
	return nil
}

// followUp schedules the pilot's follow-up task for assessed work, on the day the API chooses.
func (p *pilot) followUp(teacher, attempt int64) error {
	if _, err := p.call(teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/follow-ups/", attempt),
		map[string]any{"activity_id": p.transfer.id}, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("schedule %s: %w", p.transfer.title, err)
	}
	return nil
}

// age moves everything the learner has done in activities back by days, as that many days passing leaves it.
func (p *pilot) age(l pilotLearner, days int) error {
	by := fmt.Sprintf("%d days", days)
	for _, q := range []string{
		`UPDATE activity_attempts SET started_at = started_at - $2::interval, saved_at = saved_at - $2::interval,
		   submitted_at = submitted_at - $2::interval, second_submitted_at = second_submitted_at - $2::interval WHERE learner_id = $1`,
		`UPDATE activity_submissions s SET submitted_at = s.submitted_at - $2::interval
		 FROM activity_attempts at WHERE at.id = s.attempt_id AND at.learner_id = $1`,
		`UPDATE activity_assessments x SET assessed_at = x.assessed_at - $2::interval, superseded_at = x.superseded_at - $2::interval
		 FROM activity_attempts at WHERE at.id = x.attempt_id AND at.learner_id = $1`,
		`UPDATE competency_evidence e SET recorded_at = e.recorded_at - $2::interval, superseded_at = e.superseded_at - $2::interval
		 WHERE e.learner_id = $1 AND e.source_id IN (SELECT x.id FROM activity_assessments x JOIN activity_attempts at ON at.id = x.attempt_id WHERE at.learner_id = $1)
		   AND e.source_kind IN ('activity_of_integration', 'practical')`,
		`UPDATE activity_follow_ups SET opens_at = opens_at - $2::interval, due_at = due_at - $2::interval,
		   completed_at = completed_at - $2::interval, cancelled_at = cancelled_at - $2::interval, created_at = created_at - $2::interval WHERE learner_id = $1`,
	} {
		if err := p.s.exec(q, l.id, by); err != nil {
			return fmt.Errorf("move %s's work back %s: %w", l.name, by, err)
		}
	}
	return nil
}

// steps runs a learner's journey in order and stops at the first step that fails.
func steps(fns ...func() error) error {
	for _, fn := range fns {
		if err := fn(); err != nil {
			return err
		}
	}
	return nil
}

// publishGuidance gives the pilot's task guided support with a prompt for each step it may carry, and the earlier
// task independent support, as Maple's administrator. The follow-up task carries none: it is always done alone.
func (p *pilot) publishGuidance() error {
	admin, err := p.s.scalar(`SELECT id FROM accounts_user WHERE email = $1`, p.s.accountEmails["admin"])
	if err != nil {
		return fmt.Errorf("Maple's administrator: %w", err)
	}
	guided := map[string]any{"mode": "guided", "prompts": map[string]string{
		"understand": "Say in your own words what you must decide, and list every limit on what you can buy.",
		"plan":       "Which amounts will you work out for each product so that the two can be compared fairly?",
		"solve":      "Show each calculation, and use the same method for maize and for beans.",
	}}
	if _, err := p.call(admin, http.MethodPost, fmt.Sprintf("/api/v1/activities/%d/guidance/", p.task.id), guided, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("guidance for %s: %w", p.task.title, err)
	}
	if _, err := p.call(admin, http.MethodPost, fmt.Sprintf("/api/v1/activities/%d/guidance/", p.earlier.id), map[string]any{"mode": "independent"}, 0, http.StatusCreated); err != nil {
		return fmt.Errorf("guidance for %s: %w", p.earlier.title, err)
	}
	return nil
}

// levels is one level for every criterion of an activity.
func (p *pilot) levels(a pilotActivity, level string) []string {
	out := make([]string, len(a.criteria))
	for i := range out {
		out[i] = level
	}
	return out
}

// classLearners is a class's learners in the order they were enrolled, each with the class as their subject; their
// work is the class teacher's to assess.
func (p *pilot) classLearners(class, teacher int64) ([]pilotLearner, error) {
	rows, err := p.s.pool.Query(p.s.ctx, `SELECT u.id, u.full_name, u.email FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
		WHERE e.enrolled_class_id = $1 AND e.status = 'active' ORDER BY e.id`, class)
	if err != nil {
		return nil, fmt.Errorf("the class's learners: %w", err)
	}
	defer rows.Close()
	var out []pilotLearner
	for rows.Next() {
		l := pilotLearner{key: fmt.Sprintf("class-%d", class)}
		if err := rows.Scan(&l.id, &l.name, &l.email); err != nil {
			return nil, err
		}
		out = append(out, l)
		p.learners = append(p.learners, l.id)
		p.assessor[l.id] = teacher
	}
	return out, rows.Err()
}

// account makes a person who signs in with the design password (a learner gets a learner's profile).
func (p *pilot) account(name, email, role string) (int64, error) {
	id, err := p.s.scalar(`INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
		  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
		VALUES ($1, false, $2, $3, 'UG', $4, false, true, false, now(), true, now()) RETURNING id`, p.s.password, email, name, role)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", name, err)
	}
	if role != "student" {
		return id, nil
	}
	if err := p.s.exec(`INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active')`, id); err != nil {
		return 0, fmt.Errorf("%s's profile: %w", name, err)
	}
	return id, nil
}

// rewriteEvents writes each assessment's event again from the records, now that they carry their dates, and
// answers how many there are. An event is at the time of its assessment.
func (p *pilot) rewriteEvents() (int, error) {
	n := 0
	err := pgx.BeginFunc(p.s.ctx, p.s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(p.s.ctx, `DELETE FROM analytics_processing_events WHERE event_type = 'activity_assessed' AND learner_id = ANY($1)`, p.learners); err != nil {
			return fmt.Errorf("clear the pilot's events: %w", err)
		}
		rows, err := tx.Query(p.s.ctx, `SELECT x.id FROM activity_assessments x JOIN activity_attempts at ON at.id = x.attempt_id
			WHERE at.learner_id = ANY($1) AND x.outcome = 'assessed' ORDER BY x.id`, p.learners)
		if err != nil {
			return fmt.Errorf("the pilot's assessments: %w", err)
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
		if err != nil {
			return err
		}
		q := dbgen.New(tx)
		for _, id := range ids {
			if err := q.AddActivityAssessedEvent(p.s.ctx, id); err != nil {
				return fmt.Errorf("the event of assessment %d: %w", id, err)
			}
		}
		n = len(ids)
		_, err = tx.Exec(p.s.ctx, `UPDATE analytics_processing_events e SET occurred_at = x.assessed_at
			FROM activity_assessments x WHERE e.event_id = 'activity-assessment-' || x.id AND e.learner_id = ANY($1)`, p.learners)
		return err
	})
	return n, err
}

// check confirms the pilot stands as planned: every stage of the journey has a learner at it, and every assessment
// has its event waiting.
func (p *pilot) check(events int) error {
	want := map[string]int64{
		"work waiting to be assessed":                   1,
		"drafts":                                        1,
		"assessments that were corrected":               1,
		"follow-ups open today":                         1,
		"follow-ups not yet open":                       1,
		"follow-ups whose window passed":                1,
		"follow-ups handed in in their window":          1,
		"follow-ups handed in late":                     1,
		"events waiting":                                int64(events),
		"work done on guided, then independent support": 2,
	}
	queries := map[string]string{
		"work waiting to be assessed":          `SELECT count(*) FROM activity_attempts WHERE learner_id = ANY($1) AND status = 'submitted'`,
		"drafts":                               `SELECT count(*) FROM activity_attempts WHERE learner_id = ANY($1) AND status = 'in_progress'`,
		"assessments that were corrected":      `SELECT count(*) FROM activity_assessments x JOIN activity_attempts at ON at.id = x.attempt_id WHERE at.learner_id = ANY($1) AND x.superseded_at IS NOT NULL`,
		"follow-ups open today":                `SELECT count(*) FROM activity_follow_ups WHERE learner_id = ANY($1) AND status = 'scheduled' AND opens_at <= now() AND due_at > now()`,
		"follow-ups not yet open":              `SELECT count(*) FROM activity_follow_ups WHERE learner_id = ANY($1) AND status = 'scheduled' AND opens_at > now()`,
		"follow-ups whose window passed":       `SELECT count(*) FROM activity_follow_ups WHERE learner_id = ANY($1) AND status = 'scheduled' AND due_at <= now()`,
		"follow-ups handed in in their window": `SELECT count(*) FROM activity_follow_ups WHERE learner_id = ANY($1) AND status = 'completed'`,
		"follow-ups handed in late":            `SELECT count(*) FROM activity_follow_ups WHERE learner_id = ANY($1) AND status = 'completed_late'`,
		"events waiting":                       `SELECT count(*) FROM analytics_processing_events WHERE learner_id = ANY($1) AND event_type = 'activity_assessed' AND status = 'pending'`,
		"work done on guided, then independent support": `SELECT count(DISTINCT payload->>'support') FROM analytics_processing_events
			WHERE learner_id = ANY($1) AND event_type = 'activity_assessed' AND payload->>'support' IN ('guided', 'independent')`,
	}
	var wrong []string
	for name, q := range queries {
		got, err := p.s.scalar(q, p.learners)
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		if got != want[name] {
			wrong = append(wrong, fmt.Sprintf("%s: %d, want %d", name, got, want[name]))
		}
	}
	if len(wrong) > 0 {
		return errors.New(strings.Join(wrong, "; "))
	}
	return p.checkScope()
}

// checkScope confirms through the API that each piece of work handed in is read by the teacher who assesses it and
// is not found by the other school's teacher or by the tutor, and that the tutor's learner is theirs alone.
func (p *pilot) checkScope() error {
	rows, err := p.s.pool.Query(p.s.ctx, `SELECT id, learner_id FROM activity_attempts
		WHERE learner_id = ANY($1) AND status <> 'in_progress' ORDER BY id`, p.learners)
	if err != nil {
		return fmt.Errorf("the pilot's work: %w", err)
	}
	type work struct{ id, learner int64 }
	handedIn, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (work, error) {
		var w work
		return w, row.Scan(&w.id, &w.learner)
	})
	if err != nil {
		return fmt.Errorf("the pilot's work: %w", err)
	}
	staff := map[int64]bool{}
	for _, teacher := range p.assessor {
		staff[teacher] = true
	}
	if len(staff) != 3 {
		return fmt.Errorf("the pilot has %d assessors, want two schools' teachers and a tutor", len(staff))
	}
	for _, w := range handedIn {
		for teacher := range staff {
			want := http.StatusNotFound
			if teacher == p.assessor[w.learner] {
				want = http.StatusOK
			}
			if _, err := p.call(teacher, http.MethodGet, fmt.Sprintf("/api/v1/activities/attempts/%d/", w.id), nil, 0, want); err != nil {
				return fmt.Errorf("who may read the work: %w", err)
			}
		}
	}
	return nil
}
