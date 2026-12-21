package main

// The Earnings design's teaching impact (Edwin, 17 Dec 2026): the commitment meter, the four badges and the
// term goal. The API works them out from the teacher's records, so the seed stores the records behind them in the
// design teacher's biggest class: twelve live classes held over the last six weeks (and four before), who came to
// each, and a quiz marked within two days of its due date. The design's own figures don't hold together (all four
// badges with a 92% score that averages 98, 94 and 100), so the seed follows the badges: every class held, every
// mark on time and attendance just over the 80% High Engagement needs, which scores 93%. The term goal is the one
// the design shows, about a fifth above the sample month's total. The Attendance page opens the teacher's latest
// class, so the class whose register its design shows (seeded by seedClassRegister) becomes the latest of the
// twelve, at its own time of day, and the others are held before it.

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	impactLinkPrefix = "https://meet.maple.test/impact-"
	impactQuiz       = "Quadratic Equations Check"
	impactMinutes    = 40
	// impactPresent is how many of the class's learners came to the twelve recent classes in all, at 28 places
	// each: 270 of 336 is 80.4%.
	impactPresent = 270
	impactMarked  = 8
	impactWindow  = 42
)

// impactDaysAgo are the live classes the seed holds, in days before today: twice a week for six weeks, then four
// from before the window for the classes taught so far.
var impactDaysAgo = []int{2, 5, 9, 12, 16, 19, 23, 26, 30, 33, 37, 40, 47, 51, 58, 62}

var impactTopics = []string{
	"Quadratic Equations", "Factorisation", "Completing the Square", "The Quadratic Formula", "Simultaneous Equations",
	"Inequalities", "Indices", "Logarithms", "Sequences", "Arithmetic Progressions", "Geometric Progressions",
	"Coordinate Geometry", "Gradients", "Linear Graphs", "Ratio and Proportion", "Percentages",
}

type impactSession struct {
	topic   string
	start   time.Time
	present int
}

type impactGrade struct {
	dueAt, submittedAt, gradedAt time.Time
}

type impactPlan struct {
	// register is when the register's class is moved to: the first of impactDaysAgo, at its own time of day.
	register time.Time
	sessions []impactSession
	grades   []impactGrade
}

// teachingImpactPlan is what the seed stores at now for a class of learners, beside its register's class.
func teachingImpactPlan(now time.Time, learners int, register impactSession) impactPlan {
	day := time.Date(now.Year(), now.Month(), now.Day(), 11, 0, 0, 0, time.UTC) // 14:00 in Kampala
	on := day.AddDate(0, 0, -impactDaysAgo[0]).In(eat)
	clock := register.start.In(eat)
	p := impactPlan{register: time.Date(on.Year(), on.Month(), on.Day(), clock.Hour(), clock.Minute(), 0, 0, eat).UTC()}
	others := impactDaysAgo[1:]
	recent := 0
	for _, d := range others {
		if d <= impactWindow {
			recent++
		}
	}
	rest := max(0, impactPresent-register.present)
	for i, d := range others {
		present := rest / recent
		if i < rest%recent {
			present++
		}
		p.sessions = append(p.sessions, impactSession{topic: impactTopics[(i+1)%len(impactTopics)], start: day.AddDate(0, 0, -d), present: min(present, learners)})
	}
	due := day.AddDate(0, 0, -11).Add(3 * time.Hour)
	for range min(impactMarked, learners) {
		p.grades = append(p.grades, impactGrade{dueAt: due, submittedAt: due.Add(-20 * time.Hour), gradedAt: due.Add(30 * time.Hour)})
	}
	return p
}

// termGoalFromExport is the design's term goal for the sample earnings ledger.
func termGoalFromExport(raw json.RawMessage) (int64, error) {
	var e struct {
		TotalEarnings string `json:"totalEarnings"`
	}
	if err := json.Unmarshal(raw, &e); err != nil {
		return 0, fmt.Errorf("read the earnings total: %w", err)
	}
	total, err := ugx(e.TotalEarnings)
	if err != nil {
		return 0, fmt.Errorf("earnings total %q: %w", e.TotalEarnings, err)
	}
	const step, floor = 500_000, 5_000_000
	return max(floor, int64(math.Ceil(float64(total)*1.18/step))*step), nil
}

// seedTeachingImpact replaces the design teacher's impact records and stores their term goal.
func seedTeachingImpact(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, teacherEmail string, now time.Time) (int, error) {
	var teacher struct {
		EarningsLedger json.RawMessage `json:"earningsLedger"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.EarningsLedger) == 0 {
		return 0, fmt.Errorf("the export has no sample earnings ledger: %v", err)
	}
	goal, err := termGoalFromExport(teacher.EarningsLedger)
	if err != nil {
		return 0, err
	}
	held := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		reg, err := heldRegisterOf(ctx, tx, teacherID)
		if err != nil {
			return err
		}
		class := reg.class
		rows, err := tx.Query(ctx, `SELECT student_id FROM classes_classenrollment WHERE enrolled_class_id = $1 AND status = 'active' ORDER BY student_id`, class)
		if err != nil {
			return fmt.Errorf("the class's learners: %w", err)
		}
		learners, err := pgx.CollectRows(rows, pgx.RowTo[int64])
		if err != nil {
			return fmt.Errorf("a learner: %w", err)
		}
		if err := clearTeachingImpact(ctx, tx, teacherID); err != nil {
			return err
		}
		plan := teachingImpactPlan(now, len(learners), impactSession{start: reg.start, present: reg.present})
		if err := moveRegisterClass(ctx, tx, reg, plan.register); err != nil {
			return err
		}
		for i, s := range plan.sessions {
			if err := storeImpactSession(ctx, tx, class, i, s, learners); err != nil {
				return err
			}
		}
		if err := storeImpactQuiz(ctx, tx, teacherID, plan.grades, learners); err != nil {
			return err
		}
		held = len(plan.sessions)
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_earnings_settings (teacher_id, term_target_minor) VALUES ($1, $2)
			ON CONFLICT (teacher_id) DO UPDATE SET term_target_minor = EXCLUDED.term_target_minor, updated_at = now()`, teacherID, goal); err != nil {
			return fmt.Errorf("the term goal: %w", err)
		}
		return nil
	})
	return held, err
}

// heldRegister is the class whose register the Attendance design shows, as seedClassRegister stored it.
type heldRegister struct {
	class, session, lesson int64
	start                  time.Time
	present                int
}

func heldRegisterOf(ctx context.Context, tx pgx.Tx, teacher int64) (heldRegister, error) {
	var r heldRegister
	err := tx.QueryRow(ctx, `SELECT c.id, s.id, l.id, s.scheduled_start,
			(SELECT count(*) FROM lessons_lessonattendance a WHERE a.lesson_id = l.id AND a.status IN ('present', 'late'))
		FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		WHERE c.teacher_id = $1 AND s.meeting_link LIKE $2 || '%' ORDER BY s.id LIMIT 1`, teacher, registerLinkPrefix).
		Scan(&r.class, &r.session, &r.lesson, &r.start, &r.present)
	if err != nil {
		return r, fmt.Errorf("the design teacher's register class (seed the register first): %w", err)
	}
	return r, nil
}

// moveRegisterClass moves the register's class, with when its learners came, left and were marked, to start at.
func moveRegisterClass(ctx context.Context, tx pgx.Tx, r heldRegister, at time.Time) error {
	shift := at.Sub(r.start)
	if shift == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `UPDATE live_sessions_livesession SET scheduled_start = $2 WHERE id = $1`, r.session, at); err != nil {
		return fmt.Errorf("move the register's class: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE live_class_register SET joined_at = joined_at + $2::interval, left_at = left_at + $2::interval,
		set_at = set_at + $2::interval WHERE session_id = $1`, r.session, shift); err != nil {
		return fmt.Errorf("move the register's times: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE lessons_lessonattendance SET recorded_at = recorded_at + $2::interval WHERE lesson_id = $1`, r.lesson, shift); err != nil {
		return fmt.Errorf("move the register's attendance: %w", err)
	}
	return nil
}

// clearTeachingImpact removes what the seed stored before: its live classes with their lessons and attendance,
// and its quiz with its submissions and marks.
func clearTeachingImpact(ctx context.Context, tx pgx.Tx, teacher int64) error {
	if _, err := tx.Exec(ctx, `WITH s AS (DELETE FROM live_sessions_livesession WHERE meeting_link LIKE $1 || '%' RETURNING lesson_id),
		  a AS (DELETE FROM lessons_lessonattendance WHERE lesson_id IN (SELECT lesson_id FROM s)),
		  r AS (DELETE FROM lessons_lessonrecording WHERE lesson_id IN (SELECT lesson_id FROM s))
		DELETE FROM lessons_lesson WHERE id IN (SELECT lesson_id FROM s)`, impactLinkPrefix); err != nil {
		return fmt.Errorf("clear the impact classes: %w", err)
	}
	if _, err := tx.Exec(ctx, `WITH q AS (SELECT id FROM assessments_assessment WHERE created_by_id = $1 AND title = $2),
		  sub AS (SELECT id FROM assessments_submission WHERE assessment_id IN (SELECT id FROM q)),
		  g AS (DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM sub)),
		  d AS (DELETE FROM assessments_submission WHERE id IN (SELECT id FROM sub))
		DELETE FROM assessments_assessment WHERE id IN (SELECT id FROM q)`, teacher, impactQuiz); err != nil {
		return fmt.Errorf("clear the impact quiz: %w", err)
	}
	return nil
}

// storeImpactSession stores one held live class with its lesson and who came; the absent move round the class.
func storeImpactSession(ctx context.Context, tx pgx.Tx, class int64, n int, s impactSession, learners []int64) error {
	var lesson int64
	if err := tx.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
		VALUES ($1, 'published', $2, $3, $3, $4) RETURNING id`, s.topic, s.start, s.start.AddDate(0, 0, -7), class).Scan(&lesson); err != nil {
		return fmt.Errorf("the lesson %s: %w", s.topic, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ($1, $2, $3, $4, $5, $5, 'completed', 'none', $6)`,
		fmt.Sprintf("%s%d", impactLinkPrefix, lesson), liveProvider, s.start, impactMinutes, len(learners), lesson); err != nil {
		return fmt.Errorf("the live class %s: %w", s.topic, err)
	}
	end := s.start.Add(impactMinutes * time.Minute)
	// Its recording is what makes it complete (lessoncompletion).
	if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id, measured)
		VALUES ($1, $2, $3, $4, true)`, fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), impactMinutes*60, end.Add(10*time.Minute), lesson); err != nil {
		return fmt.Errorf("the recording of %s: %w", s.topic, err)
	}
	for i, student := range learners {
		status, minutes := "present", impactMinutes
		if (i+n*3)%len(learners) >= s.present {
			status, minutes = "absent", 0
		}
		if _, err := tx.Exec(ctx, `INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id)
			VALUES ($1, $2, $3, $4, $5)`, status, minutes, end, lesson, student); err != nil {
			return fmt.Errorf("attendance at %s: %w", s.topic, err)
		}
	}
	return nil
}

// storeImpactQuiz stores the quiz the teacher marked on time, handed in by the class's first learners.
func storeImpactQuiz(ctx context.Context, tx pgx.Tx, teacher int64, grades []impactGrade, learners []int64) error {
	if len(grades) == 0 {
		return nil
	}
	var quiz int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at)
		VALUES ('quiz', 'teacher', 20, $1, $2, 'Solve each equation and show your working.', true, $3, $4) RETURNING id`,
		grades[0].dueAt.AddDate(0, 0, -5), teacher, impactQuiz, grades[0].dueAt).Scan(&quiz); err != nil {
		return fmt.Errorf("the impact quiz: %w", err)
	}
	for i, g := range grades {
		score := 12 + (i*5)%9
		var sub int64
		if err := tx.QueryRow(ctx, `INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
			VALUES ('graded', $1, '{}', $2, $3, $4) RETURNING id`, g.submittedAt, score, quiz, learners[i]).Scan(&sub); err != nil {
			return fmt.Errorf("a quiz submission: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO grading_graderecord (score, teacher_feedback, graded_at, submission_id) VALUES ($1, $2, $3, $4)`,
			score, "Clear working. Check your signs when you factorise.", g.gradedAt, sub); err != nil {
			return fmt.Errorf("a quiz mark: %w", err)
		}
	}
	return nil
}
