package mastery

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/bands"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// The figures behind the Intervention Centre's support case and the parent's weekly report, read from the learner's
// own records (Edwin, 17 Dec 2026: "the learner intelligence figures should come from the database"). Python's
// analytics engine only words the analysis; when it is away the analysis is left out, never made up.

const (
	// strongSubjectPct and supportSubjectPct are the average topic mastery at which the weekly report names a subject
	// as going well or as needing practice.
	strongSubjectPct  = bands.ReadyFrom
	supportSubjectPct = bands.PracticeFrom
	parentPrivacy     = "This summary reflects Maple activity only and excludes private reading notes, peer conversations, and restricted assessment answers."
)

var errNoClass = errors.New("learner has no class")

// skillState is one of the learner's Skill Tree topics with its mastery: as the engine evaluates it now, or as last
// stored when the engine is away.
type skillState struct {
	Skill SkillPayload
	Score *float64
	// SoFar is the average mark of the topic's marked work, given while it has no score above nothing.
	SoFar  *float64
	Status string
	// Missed is how many of the topic's learning outcomes a teacher last assessed below Demonstrating. A topic whose
	// required work isn't all published has no score, only these.
	Missed int
}

func (s skillState) assessed() bool {
	return s.Score != nil && s.Status != "not_yet_assessed" && s.Status != "not_started"
}

// shown is the percentage the Skill Tree draws for the topic: its score, or while that is nothing what its marked work
// was given. Nil with nothing marked.
func (s skillState) shown() *float64 {
	if s.SoFar != nil && (s.Score == nil || *s.Score == 0) {
		return s.SoFar
	}
	if s.assessed() {
		return s.Score
	}
	return nil
}

// skillStates evaluates the learner's topics as their Skill Tree does.
func (h *Handler) skillStates(ctx context.Context, learner int64) ([]skillState, error) {
	req, err := h.gatherAuthoritativeSnapshot(ctx, identity.User{ID: learner, Role: "student"}, "", 0)
	if err != nil {
		return nil, err
	}
	scores, err := h.evaluatedScores(ctx, learner, req)
	if err != nil {
		return nil, err
	}
	missed := map[string]int{}
	for _, p := range req.Practicals {
		if p.OutcomeID != "" && !p.Demonstrated {
			missed[p.SkillID]++
		}
	}
	out := make([]skillState, 0, len(req.Skills))
	for _, sk := range req.Skills {
		st := scores[sk.SkillID]
		st.Skill, st.Missed = sk, missed[sk.SkillID]
		out = append(out, st)
	}
	return out, nil
}

func (h *Handler) evaluatedScores(ctx context.Context, learner int64, req EvaluateRequest) (map[string]skillState, error) {
	scores := map[string]skillState{}
	if out, err := h.client.Evaluate(ctx, req); err == nil {
		h.persistSnapshots(ctx, learner, out)
		raw, _ := out["skills"].([]any)
		for _, item := range raw {
			m, _ := item.(map[string]any)
			id, _ := m["skill_id"].(string)
			st := skillState{}
			if v, ok := m["weighted_mastery_score"].(float64); ok {
				st.Score = &v
			}
			if v, ok := m["score_so_far"].(float64); ok {
				st.SoFar = &v
			}
			st.Status, _ = m["status"].(string)
			scores[id] = st
		}
		return scores, nil
	}
	rows, err := h.pool.Query(ctx, `SELECT skill_code, weighted_mastery_score::float8, status FROM learner_skill_mastery WHERE learner_id = $1`, learner)
	if err != nil {
		return nil, fmt.Errorf("stored mastery: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var code string
		var st skillState
		if err := rows.Scan(&code, &st.Score, &st.Status); err != nil {
			return nil, fmt.Errorf("stored mastery: %w", err)
		}
		scores[code] = st
	}
	return scores, rows.Err()
}

// learnerClass is the class a support case is about: the learner's class the teacher teaches (teacher 0: their
// first class, for a parent or a school administrator).
type learnerClass struct {
	ID, Subject                int64
	SubjectName, Level, Person string
}

func (c learnerClass) firstName() string {
	if f := strings.Fields(c.Person); len(f) > 0 {
		return f[0]
	}
	return c.Person
}

func (h *Handler) learnerClass(ctx context.Context, learner, teacher int64) (learnerClass, error) {
	var c learnerClass
	if h.pool == nil {
		return c, errNoClass
	}
	err := h.pool.QueryRow(ctx, `
		SELECT c.id, coalesce(s.id, 0), coalesce(s.name, c.title), coalesce(cl.name, ''), u.full_name
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN accounts_user u ON u.id = e.student_id
		LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		LEFT JOIN curriculum_subject s ON s.id = i.subject_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		WHERE e.student_id = $1 AND e.status = 'active' AND ($2 = 0 OR c.teacher_id = $2)
		ORDER BY s.id IS NULL, c.id
		LIMIT 1`, learner, teacher).Scan(&c.ID, &c.Subject, &c.SubjectName, &c.Level, &c.Person)
	if errors.Is(err, pgx.ErrNoRows) {
		if teacher != 0 {
			return c, errNoClass
		}
		return h.ownStudies(ctx, learner)
	}
	if err != nil {
		return c, fmt.Errorf("learner class: %w", err)
	}
	return c, nil
}

// ownStudies stands for the class of a learner no school teaches: their own class level, in the subject they practised
// last. It has no class, so nothing of a school's, its terms or its lessons, is read for them.
func (h *Handler) ownStudies(ctx context.Context, learner int64) (learnerClass, error) {
	var c learnerClass
	err := h.pool.QueryRow(ctx, `WITH `+studiesCTE+`
		SELECT s.id, s.name, COALESCE(cl.name, ''), u.full_name
		FROM mine m JOIN curriculum_subject s ON s.id = m.subject_id JOIN accounts_user u ON u.id = $1
		LEFT JOIN curriculum_classlevel cl ON cl.id = m.class_level_id
		ORDER BY (SELECT max(a.submitted_at) FROM exercise_attempts a JOIN exercises x ON x.id = a.exercise_id
		          WHERE a.learner_id = $1 AND x.subject_id = s.id AND x.class_level_id = m.class_level_id) DESC NULLS LAST, s.name, s.id
		LIMIT 1`, learner).Scan(&c.Subject, &c.SubjectName, &c.Level, &c.Person)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, errNoClass
	}
	if err != nil {
		return c, fmt.Errorf("the learner's own studies: %w", err)
	}
	return c, nil
}

// focusSkill is the topic a support case is about: the weakest the learner has been assessed on and not mastered,
// else the one with the most outcomes marked and not yet demonstrated, else the first not mastered. assessed is how many
// of the subject's total topics have marked work.
func focusSkill(states []skillState, subjectKey string) (focus skillState, assessed, total int) {
	var subject []skillState
	for _, s := range states {
		if s.Skill.SubjectKey == subjectKey {
			subject = append(subject, s)
		}
	}
	if len(subject) == 0 {
		return skillState{}, 0, 0
	}
	total = len(subject)
	found := false
	for _, s := range subject {
		if s.shown() == nil {
			continue
		}
		assessed++
		if s.Status != "mastered" && (!found || *s.shown() < *focus.shown()) {
			focus, found = s, true
		}
	}
	if found {
		return focus, assessed, total
	}
	for _, s := range subject {
		if s.Missed > focus.Missed {
			focus = s
		}
	}
	if focus.Missed > 0 {
		return focus, assessed, total
	}
	for _, s := range subject {
		if s.Status != "mastered" {
			return s, assessed, total
		}
	}
	return subject[0], assessed, total
}

// evidence counts the learner's marked work from since to until; topic 0 counts every topic.
type evidence struct {
	ExercisesTried, ExercisesFull, AssignmentsPassed, Awaiting, PapersPassed int
}

func (h *Handler) evidenceOf(ctx context.Context, learner, topic int64, since, until time.Time, pol PolicyPayload) (evidence, error) {
	var e evidence
	err := h.pool.QueryRow(ctx, `
		SELECT
		  (SELECT count(DISTINCT x.exercise_id) FROM exercise_attempts x JOIN exercises ex ON ex.id = x.exercise_id
		   WHERE x.learner_id = $1 AND ($2 = 0 OR ex.topic_id = $2) AND x.submitted_at BETWEEN $3 AND $4),
		  (SELECT count(DISTINCT x.exercise_id) FROM exercise_attempts x JOIN exercises ex ON ex.id = x.exercise_id
		   WHERE x.learner_id = $1 AND ($2 = 0 OR ex.topic_id = $2) AND x.submitted_at BETWEEN $3 AND $4
		     AND x.checked AND NOT x.diagnostic AND x.max_score > 0 AND x.score >= x.max_score),
		  (SELECT count(DISTINCT a.id) FROM assessments_submission s
		   JOIN assessments_assessment a ON a.id = s.assessment_id
		   JOIN grading_graderecord g ON g.submission_id = s.id
		   WHERE s.student_id = $1 AND ($2 = 0 OR a.topic_id = $2) AND g.graded_at BETWEEN $3 AND $4
		     AND a.max_score > 0 AND g.score * 100.0 / a.max_score >= $5),
		  (SELECT count(*) FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
		   WHERE s.student_id = $1 AND ($2 = 0 OR a.topic_id = $2) AND s.status = 'submitted'),
		  (SELECT count(DISTINCT p.paper_id) FROM practice_attempts p
		   WHERE p.user_id = $1 AND $2 = 0 AND p.completed AND p.total > 0 AND p.created_at BETWEEN $3 AND $4
		     AND p.correct * 100.0 / p.total >= $6)`,
		learner, topic, since, until, pol.AssignmentMasteryThreshold, pol.PastPaperMasteryThreshold,
	).Scan(&e.ExercisesTried, &e.ExercisesFull, &e.AssignmentsPassed, &e.Awaiting, &e.PapersPassed)
	if err != nil {
		return e, fmt.Errorf("learner evidence: %w", err)
	}
	return e, nil
}

// engagement is the learner's study in a class (0: all their classes) from since to until. Minutes are videos
// watched and live classes attended there; Squad is what a teacher confirmed of their part in study squads.
type engagement struct {
	Minutes                                                              float64
	VideosDone, VideosTotal, LiveAttended, LiveHeld, Books, Notes, Squad int
}

func (h *Handler) engagementOf(ctx context.Context, learner, class, subject int64, since, until time.Time) (engagement, error) {
	var e engagement
	err := h.pool.QueryRow(ctx, `
		WITH les AS (
		  SELECT l.id, l.kind, l.published_at, l.access_mode FROM lessons_lesson l
		  WHERE l.parent_class_id IN (
		    SELECT e.enrolled_class_id FROM classes_classenrollment e
		    WHERE e.student_id = $1 AND e.status = 'active' AND ($2 = 0 OR e.enrolled_class_id = $2))
		), held AS (
		  SELECT s.lesson_id FROM live_sessions_livesession s
		  WHERE s.lesson_id IN (SELECT id FROM les) AND s.scheduled_start BETWEEN $3 AND $4 AND s.status <> 'cancelled'
		    -- Whoever was excused wasn't expected.
		    AND NOT EXISTS (SELECT 1 FROM lessons_lessonattendance x WHERE x.lesson_id = s.lesson_id AND x.student_id = $1 AND x.status = 'excused')
		)
		SELECT
		  (SELECT coalesce(sum(w.seconds), 0) / 60.0 FROM lesson_watch_progress w
		   WHERE w.user_id = $1 AND w.lesson_id IN (SELECT id FROM les) AND w.watched_at BETWEEN $3 AND $4)
		  + (SELECT coalesce(sum(a.duration_minutes), 0) FROM lessons_lessonattendance a
		     WHERE a.student_id = $1 AND a.lesson_id IN (SELECT id FROM les) AND a.status IN ('present', 'late')
		       AND a.recorded_at BETWEEN $3 AND $4),
		  (SELECT count(DISTINCT w.lesson_id) FROM lesson_watch_progress w
		   WHERE w.user_id = $1 AND w.completed AND w.lesson_id IN (SELECT id FROM les) AND w.watched_at BETWEEN $3 AND $4),
		  (SELECT count(*) FROM les WHERE kind = 'video' AND access_mode <> 'draft' AND published_at <= $4),
		  (SELECT count(DISTINCT a.lesson_id) FROM lessons_lessonattendance a
		   WHERE a.student_id = $1 AND a.lesson_id IN (SELECT lesson_id FROM held) AND a.status IN ('present', 'late')),
		  (SELECT count(DISTINCT lesson_id) FROM held),
		  (SELECT count(*) FROM resources_contentengagement g JOIN resources_contentitem i ON i.id = g.content_item_id
		   WHERE g.student_id = $1 AND i.content_type = 'textbook' AND g.is_completed AND g.completion_basis = 'pages' AND g.completed_at BETWEEN $3 AND $4
		     AND ($5 = 0 OR i.subject_id = $5)),
		  (SELECT count(*) FROM lesson_note_reads r WHERE r.user_id = $1 AND r.lesson_id IN (SELECT id FROM les) AND r.read_at BETWEEN $3 AND $4)
		  + (SELECT count(*) FROM resources_contentengagement g JOIN resources_contentitem i ON i.id = g.content_item_id
		     WHERE g.student_id = $1 AND i.content_type = 'notes' AND g.last_accessed BETWEEN $3 AND $4 AND ($5 = 0 OR i.subject_id = $5)),
		  -- A squad's talk counts once for each discussion in which a teacher confirmed what the learner explained, and once
		  -- for each group project in which a teacher assessed their own part. How much they wrote counts for nothing.
		  (SELECT count(DISTINCT coalesce(m.parent_id, m.id)) FROM study_squad_messages m JOIN study_squads q ON q.id = m.squad_id
		   WHERE m.sender_user_id = $1 AND ($2 = 0 OR q.class_id = $2) AND m.removed_at IS NULL AND m.held_at IS NULL AND m.verified_at BETWEEN $3 AND $4)
		  + (SELECT count(DISTINCT p.activity_id) FROM study_squad_projects p JOIN study_squads q ON q.id = p.squad_id
		     JOIN project_team_members t ON t.team_id = p.team_id AND t.learner_id = $1
		     JOIN activity_assessments a ON a.attempt_id = t.attempt_id AND a.outcome = 'assessed' AND a.superseded_at IS NULL
		     WHERE ($2 = 0 OR q.class_id = $2) AND a.assessed_at BETWEEN $3 AND $4)`,
		learner, class, since, until, subject,
	).Scan(&e.Minutes, &e.VideosDone, &e.VideosTotal, &e.LiveAttended, &e.LiveHeld, &e.Books, &e.Notes, &e.Squad)
	if err != nil {
		return e, fmt.Errorf("learner engagement: %w", err)
	}
	return e, nil
}

// supportCase is the Intervention Centre's case for a learner, in the class the teacher teaches them.
func (h *Handler) supportCase(ctx context.Context, learner, teacher int64) (map[string]any, error) {
	class, err := h.learnerClass(ctx, learner, teacher)
	if err != nil {
		return nil, err
	}
	states, err := h.skillStates(ctx, learner)
	if err != nil {
		return nil, err
	}
	pol := h.activePolicy(ctx)
	focus, assessed, total := focusSkill(states, fmt.Sprintf("subject-%d", class.Subject))
	topic, _ := strconv.ParseInt(focus.Skill.TopicID, 10, 64)
	now := time.Now()
	ev, err := h.evidenceOf(ctx, learner, topic, time.Time{}, now, pol)
	if err != nil {
		return nil, err
	}
	eng, err := h.engagementOf(ctx, learner, class.ID, class.Subject, time.Time{}, now)
	if err != nil {
		return nil, err
	}
	var pct any
	if shown := focus.shown(); shown != nil {
		pct = math.Round(*shown*10) / 10
	}
	out := map[string]any{
		"learner_id":            learner,
		"learner_name":          class.Person,
		"academic_class":        class.Level,
		"subject_name":          class.SubjectName,
		"topic_name":            focus.Skill.TopicName,
		"topic_id":              focus.Skill.TopicID,
		"topic_mastery_pct":     pct,
		"private_notes_exposed": false,
		"engagement": map[string]any{
			"active_study_minutes":   math.Round(eng.Minutes),
			"books_completed":        eng.Books,
			"videos_completed":       eng.VideosDone,
			"videos_total":           eng.VideosTotal,
			"live_classes_attended":  eng.LiveAttended,
			"live_classes_eligible":  eng.LiveHeld,
			"exercises_fully_passed": ev.ExercisesFull,
			"exercises_required":     pol.MinDistinctExercises,
			"assignments_qualifying": ev.AssignmentsPassed,
			"assignments_required":   pol.MinDistinctAssignments,
			"study_squad_meaningful": eng.Squad,
		},
	}
	profile, err := h.analyse(ctx, "/v1/intelligence/support-profile", map[string]any{
		"mastery_pct":            pct,
		"assessed_coverage_pct":  float64(assessed) * 100 / float64(max(total, 1)),
		"topics_assessed":        assessed,
		"topics_total":           total,
		"active_study_minutes":   eng.Minutes,
		"videos_completed":       eng.VideosDone,
		"exercises_completed":    ev.ExercisesTried,
		"exercises_fully_passed": ev.ExercisesFull,
		"outcomes_to_revisit":    focus.Missed,
	})
	out["analytics_pending"] = err != nil
	out["support_profile"] = nil
	if err == nil {
		out["support_profile"] = profile
	}
	return out, nil
}

// weekStart is the start of the day six days before now, in loc: the week the parent's report covers.
func weekStart(now time.Time, loc *time.Location) time.Time {
	d := now.In(loc)
	return time.Date(d.Year(), d.Month(), d.Day()-6, 0, 0, 0, 0, loc)
}

// weekFigures are the child's figures for the week the parent's report covers.
type weekFigures struct {
	class             learnerClass
	ev                evidence
	eng               engagement
	minutes           float64
	mastered          int // key skills they came to master, counted as the monthly report names them
	previous, current *float64
	strong, support   []string
}

func (h *Handler) weekFiguresOf(ctx context.Context, child int64, loc *time.Location) (weekFigures, error) {
	var f weekFigures
	var err error
	if f.class, err = h.learnerClass(ctx, child, 0); err != nil {
		return f, err
	}
	now := time.Now()
	since := weekStart(now, loc)
	if f.ev, err = h.evidenceOf(ctx, child, 0, since, now, h.activePolicy(ctx)); err != nil {
		return f, err
	}
	if f.eng, err = h.engagementOf(ctx, child, 0, 0, since, now); err != nil {
		return f, err
	}
	days, err := h.activityDays(ctx, child, loc, now, 7)
	if err != nil {
		return f, err
	}
	for _, d := range days {
		f.minutes += d.Video + d.Practice + d.Assignments + d.Live + d.Reading
	}
	states, err := h.skillStates(ctx, child)
	if err != nil {
		return f, err
	}
	delta, err := h.weekChange(ctx, child, since, now)
	if err != nil {
		return f, err
	}
	came, err := h.newlyMastered(ctx, child, states, since, now)
	if err != nil {
		return f, err
	}
	f.mastered = len(came)
	f.previous, f.current = masteryBefore(states, delta)
	f.strong, f.support = subjectStanding(states)
	return f, nil
}

// weeklyReport is the parent's "Week in Learning" for their child, over the last seven days in loc.
func (h *Handler) weeklyReport(ctx context.Context, child int64, loc *time.Location) (map[string]any, error) {
	f, err := h.weekFiguresOf(ctx, child, loc)
	if err != nil {
		return nil, err
	}
	improvement := map[string]any{"previous_mastery_pct": f.previous, "current_mastery_pct": f.current, "delta_pts": nil}
	if f.previous != nil && f.current != nil {
		improvement["delta_pts"] = math.Round((*f.current-*f.previous)*10) / 10
	}
	report := map[string]any{
		"title":          f.class.firstName() + "’s Week in Learning",
		"academic_class": f.class.Level,
		"achievements": map[string]any{
			"books_completed":              f.eng.Books,
			"notes_studied":                f.eng.Notes,
			"active_learning_minutes":      math.Round(f.minutes),
			"videos_completed":             f.eng.VideosDone,
			"live_classes_attended":        f.eng.LiveAttended,
			"live_classes_eligible":        f.eng.LiveHeld,
			"assignments_passed":           f.ev.AssignmentsPassed,
			"assignments_awaiting_marking": f.ev.Awaiting,
			"exercises_fully_passed":       f.ev.ExercisesFull,
			"past_papers_passed":           f.ev.PapersPassed,
			"study_squad_contributions":    f.eng.Squad,
			"new_skills_mastered":          f.mastered,
		},
		"academic_improvement": improvement,
		"study_squad_summary":  squadSummary(f.eng.Squad),
		"privacy_notice":       parentPrivacy,
	}
	words, err := h.analyse(ctx, "/v1/intelligence/parent-weekly", map[string]any{
		"learner_name": f.class.firstName(), "academic_class": f.class.Level,
		"previous_mastery_pct": f.previous, "current_mastery_pct": f.current,
		"assignments_passed": f.ev.AssignmentsPassed, "assignments_awaiting_marking": f.ev.Awaiting,
		"exercises_fully_passed": f.ev.ExercisesFull, "past_papers_passed": f.ev.PapersPassed,
		"new_skills_mastered": f.mastered, "strong_subjects": f.strong, "support_subjects": f.support,
	})
	report["analytics_pending"] = err != nil
	report["parent_message"], report["suggested_encouragement"] = "", ""
	if err == nil {
		report["parent_message"], report["suggested_encouragement"] = words["parent_message"], words["suggested_encouragement"]
	}
	return report, nil
}

func squadSummary(n int) string {
	switch n {
	case 0:
		return "Nothing confirmed by a teacher yet this week."
	case 1:
		return "1 explanation or piece of group work confirmed by a teacher this week."
	}
	return fmt.Sprintf("%d explanations or pieces of group work confirmed by a teacher this week.", n)
}

// weekChange is how far each topic's mastery moved over the week, by skill.
func (h *Handler) weekChange(ctx context.Context, learner int64, since, until time.Time) (map[string]float64, error) {
	moved := map[string]float64{}
	rows, err := h.pool.Query(ctx, `
		SELECT skill_code, coalesce(sum(coalesce(updated_score, 0) - coalesce(previous_score, 0)), 0)::float8
		FROM learner_mastery_history
		WHERE learner_id = $1 AND recorded_at BETWEEN $2 AND $3
		GROUP BY skill_code`, learner, since, until)
	if err != nil {
		return nil, fmt.Errorf("mastery history: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var code string
		var delta float64
		if err := rows.Scan(&code, &delta); err != nil {
			return nil, fmt.Errorf("mastery history: %w", err)
		}
		moved[code] = delta
	}
	return moved, rows.Err()
}

// masteryBefore is the learner's average topic mastery a week ago and now, over the topics assessed; nil with none.
func masteryBefore(states []skillState, delta map[string]float64) (previous, current *float64) {
	var before, now float64
	n := 0
	for _, s := range states {
		if !s.assessed() {
			continue
		}
		n++
		now += *s.Score
		before += *s.Score - delta[s.Skill.SkillID]
	}
	if n == 0 {
		return nil, nil
	}
	p, c := math.Round(before/float64(n)*10)/10, math.Round(now/float64(n)*10)/10
	return &p, &c
}

// subjectStanding names the subjects going well and those needing practice, by the average of what their topics show.
func subjectStanding(states []skillState) (strong, support []string) {
	sum, count := map[string]float64{}, map[string]int{}
	for _, s := range states {
		if shown := s.shown(); shown != nil {
			sum[s.Skill.SubjectName] += *shown
			count[s.Skill.SubjectName]++
		}
	}
	strong, support = []string{}, []string{}
	for name, n := range count {
		switch avg := sum[name] / float64(n); {
		case avg >= strongSubjectPct:
			strong = append(strong, name)
		case avg < supportSubjectPct:
			support = append(support, name)
		}
	}
	sort.Strings(strong)
	sort.Strings(support)
	return strong, support
}

// analyse asks Python's analytics engine to word an analysis of the figures given.
func (h *Handler) analyse(ctx context.Context, path string, figures map[string]any) (map[string]any, error) {
	if h.client == nil {
		return nil, errors.New("intelligence engine not configured")
	}
	return h.client.postJSON(ctx, path, figures)
}
