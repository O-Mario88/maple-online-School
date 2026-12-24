package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The teacher Speed-Grader design sample (teacher.speedGrader, /teach/grading) becomes real
// assessments_submission and grading_graderecord rows on Sarah's "Quadratic Equations – Problem Set 2"
// assignment so the live Speed-Grader has 10 realistic worked submissions to mark right away.

const teacherGradingPictureDir = "teacher-grading/"

type sampleSpeedGrader struct {
	Title       string              `json:"title"`
	DueAt       string              `json:"dueAt"`
	Prompt      string              `json:"prompt"`
	Steps       []map[string]string `json:"steps"`
	Submissions []struct {
		ID          string    `json:"id"`
		Name        string    `json:"name"`
		SubmittedAt string    `json:"submittedAt"`
		Photo       *assetRef `json:"photo"`
		Score       *int      `json:"score"`
		MaxScore    int       `json:"maxScore"`
		Status      string    `json:"status"`
		Filename    string    `json:"filename"`
	} `json:"submissions"`
}

type teacherGradingSubSeed struct {
	name, email string
	photoKey    string
	filename    string
	status      string // needs_review | ai_scored | graded
	score       *int
	submittedAt time.Time // zero when the sample gives no time
}

type teacherGradingSeed struct {
	title  string
	prompt string
	steps  []map[string]string
	subs   []teacherGradingSubSeed
	assets map[string]string
}

// ungraded is how many of the queue's papers have no grade record once seeded: all but the graded ones with a score.
func (g teacherGradingSeed) ungraded() int {
	n := 0
	for _, sub := range g.subs {
		if sub.status != "graded" || sub.score == nil {
			n++
		}
	}
	return n
}

// sampleSubmittedAt reads the sample's "Submitted 28 Oct, 10:14 AM" on Kampala's clock in the given year.
func sampleSubmittedAt(label string, year int) (time.Time, error) {
	text := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(label), "Submitted"))
	if text == "" {
		return time.Time{}, nil
	}
	t, err := time.ParseInLocation("2 Jan, 3:04 PM 2006", fmt.Sprintf("%s %d", text, year), kampala)
	if err != nil {
		return time.Time{}, fmt.Errorf("read submission time %q: %w", label, err)
	}
	return t, nil
}

func teacherGradingPictureKey(p string) string {
	return teacherGradingPictureDir + strings.ToLower(path.Base(p))
}

func teacherGradingFromExport(raw json.RawMessage) (teacherGradingSeed, error) {
	var s sampleSpeedGrader
	if err := json.Unmarshal(raw, &s); err != nil {
		return teacherGradingSeed{}, fmt.Errorf("read sample speed grader: %w", err)
	}
	if len(s.Submissions) == 0 {
		return teacherGradingSeed{}, errors.New("sample speed grader has no submissions")
	}
	out := teacherGradingSeed{
		title:  strings.TrimSpace(s.Title),
		prompt: strings.TrimSpace(s.Prompt),
		steps:  s.Steps,
		assets: make(map[string]string),
	}
	year := time.Now().In(kampala).Year()
	if due, err := time.Parse(time.RFC3339, s.DueAt); err == nil {
		year = due.In(kampala).Year()
	}
	if out.title == "" {
		out.title = "Quadratic Equations – Problem Set 2"
	}
	for i, sub := range s.Submissions {
		name := strings.TrimSpace(sub.Name)
		if name == "" {
			continue
		}
		photoKey := ""
		if sub.Photo != nil && strings.TrimSpace(sub.Photo.Path) != "" {
			photoKey = teacherGradingPictureKey(sub.Photo.Path)
			out.assets[photoKey] = sub.Photo.Path
		}
		status := "needs_review"
		switch strings.ToLower(strings.TrimSpace(sub.Status)) {
		case "graded":
			status = "graded"
		case "ai scored", "ai_scored":
			status = "ai_scored"
		}
		submittedAt, err := sampleSubmittedAt(sub.SubmittedAt, year)
		if err != nil {
			return teacherGradingSeed{}, err
		}
		slug := strings.ToLower(strings.NewReplacer(" ", ".", "'", "").Replace(strings.TrimSuffix(name, ".")))
		email := fmt.Sprintf("learner.%s.%d@design.maple.test", slug, i+1)
		out.subs = append(out.subs, teacherGradingSubSeed{
			name:        name,
			email:       email,
			photoKey:    photoKey,
			filename:    strings.TrimSpace(sub.Filename),
			status:      status,
			score:       sub.Score,
			submittedAt: submittedAt,
		})
	}
	return out, nil
}

// seedTeacherGrading populates Quadratic Equations – Problem Set 2 with 10 realistic worked
// submissions (Needs Review, AI Scored, and Graded) for teacher@maple.school.
func seedTeacherGrading(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail, passwordHash string, now time.Time) (int, error) {
	var teacher struct {
		SpeedGrader       json.RawMessage `json:"speedGrader"`
		AssignmentBuilder json.RawMessage `json:"assignmentBuilder"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.SpeedGrader) == 0 {
		return 0, fmt.Errorf("the export has no sample speed grader: %v", err)
	}
	g, err := teacherGradingFromExport(teacher.SpeedGrader)
	if err != nil {
		return 0, err
	}
	cards, err := teacherAssignmentCardsFromExport(teacher.AssignmentBuilder, now)
	if err != nil {
		return 0, err
	}

	seeded := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, g.assets); err != nil {
			return err
		}
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		if err := seedTeacherAssignmentCards(ctx, tx, teacherID, cards, now); err != nil {
			return err
		}

		// Reuse existing Quadratic Equations – Problem Set 2 assessment if present, else create it.
		var assessmentID int64
		err := tx.QueryRow(ctx, `
			SELECT id FROM assessments_assessment
			WHERE created_by_id = $1 AND title = $2
			ORDER BY id ASC LIMIT 1
		`, teacherID, g.title).Scan(&assessmentID)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := tx.QueryRow(ctx, `
				INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions, is_published, title, due_at)
				VALUES ('assignment', 'teacher', 100.00, $1, $2, $3, true, $4, $5)
				RETURNING id
			`, now.Add(-5*24*time.Hour), teacherID, g.prompt,
				g.title, graderDue(cards, g.title, now)).Scan(&assessmentID); err != nil {
				return fmt.Errorf("create speed-grader assessment: %w", err)
			}
		} else if err != nil {
			return fmt.Errorf("lookup speed-grader assessment: %w", err)
		} else {
			if _, err := tx.Exec(ctx, `
				UPDATE assessments_assessment
				SET instructions = $2, due_at = $3, is_published = true
				WHERE id = $1
			`, assessmentID, g.prompt, graderDue(cards, g.title, now)); err != nil {
				return fmt.Errorf("update speed-grader assessment: %w", err)
			}
		}

		ensureLearner := func(email, name string) (int64, error) {
			var uid int64
			err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&uid)
			if err == nil {
				return uid, nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return 0, err
			}
			if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
				  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
				VALUES ($1, false, $2, $3, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`,
				passwordHash, email, name).Scan(&uid); err != nil {
				return 0, err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active') ON CONFLICT DO NOTHING`, uid); err != nil {
				return 0, err
			}
			return uid, nil
		}

		for i, sub := range g.subs {
			uid, err := ensureLearner(sub.email, sub.name)
			if err != nil {
				return fmt.Errorf("ensure learner %s: %w", sub.name, err)
			}
			answersMap := map[string]any{
				"essay":      fmt.Sprintf("Completed all 3 quadratic problems. See worked steps below (%s).", sub.filename),
				"filename":   sub.filename,
				"avatar_key": sub.photoKey,
				"steps":      g.steps,
			}
			answersJSON, _ := json.Marshal(answersMap)
			submittedAt := sub.submittedAt
			if submittedAt.IsZero() {
				submittedAt = now.Add(-time.Duration(len(g.subs)-i+2) * time.Hour)
			}

			dbStatus := "submitted"
			var totalScore any
			if sub.status == "graded" && sub.score != nil {
				dbStatus = "graded"
				totalScore = strconv.Itoa(*sub.score)
			}
			// A paper already stored goes back to the sample's state, so a reseed undoes marking done since.
			var subID int64
			err = tx.QueryRow(ctx, `
				UPDATE assessments_submission SET status = $3, submitted_at = $4, answers_data = $5::jsonb, total_score = $6
				WHERE id = (SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2 ORDER BY id LIMIT 1)
				RETURNING id
			`, assessmentID, uid, dbStatus, submittedAt, answersJSON, totalScore).Scan(&subID)
			if errors.Is(err, pgx.ErrNoRows) {
				err = tx.QueryRow(ctx, `
					INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
					VALUES ($1, $2, $3::jsonb, $4, $5, $6)
					RETURNING id
				`, dbStatus, submittedAt, answersJSON, totalScore, assessmentID, uid).Scan(&subID)
			}
			if err != nil {
				return fmt.Errorf("store submission for %s: %w", sub.name, err)
			}
			if _, err := tx.Exec(ctx, `DELETE FROM grading_graderecord WHERE submission_id = $1`, subID); err != nil {
				return fmt.Errorf("clear marking for %s: %w", sub.name, err)
			}
			// The sample's pre-scored papers carry their suggestion as the server's own record, never inside the
			// hand-in; a reseed puts it back as the sample has it.
			if _, err := tx.Exec(ctx, `DELETE FROM marking_suggestions WHERE submission_id = $1`, subID); err != nil {
				return fmt.Errorf("clear the suggestion for %s: %w", sub.name, err)
			}
			if sub.status == "ai_scored" && sub.score != nil {
				if _, err := tx.Exec(ctx, `INSERT INTO marking_suggestions (submission_id, suggested_score, source) VALUES ($1, $2, 'sample')`, subID, *sub.score); err != nil {
					return fmt.Errorf("store the suggestion for %s: %w", sub.name, err)
				}
			}
			seeded++

			if sub.status == "graded" && sub.score != nil {
				sc := *sub.score
				rubric := map[string]int{
					"correctness":   min(40, int(float64(sc)*0.40)),
					"method":        min(30, int(float64(sc)*0.30)),
					"communication": min(20, int(float64(sc)*0.20)),
					"presentation":  max(0, sc-min(40, int(float64(sc)*0.40))-min(30, int(float64(sc)*0.30))-min(20, int(float64(sc)*0.20))),
				}
				rubricJSON, _ := json.Marshal(rubric)
				quickJSON, _ := json.Marshal([]string{"Great effort!", "Show more working"})
				if _, err := tx.Exec(ctx, `
					INSERT INTO grading_graderecord (submission_id, score, teacher_feedback, graded_at, rubric_scores, quick_comments)
					VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
					ON CONFLICT (submission_id) DO NOTHING
				`, subID, strconv.Itoa(sc), "Solid factorisation on Q1 and Q2. Double-check the negative sign in Q3's discriminant.",
					submittedAt.Add(35*time.Minute), rubricJSON, quickJSON); err != nil {
					return fmt.Errorf("insert grade record for %s: %w", sub.name, err)
				}
			}
		}

		return nil
	})
	if err != nil {
		return 0, err
	}
	return seeded, nil
}

// teacherAssignmentCard is one of the sample's cards on the Assignments board (teacher.assignmentBuilder.assignments).
// graderDue is when the grader's set falls due: its board card's date, or in three days when the board has no card.
func graderDue(cards []teacherAssignmentCard, title string, now time.Time) time.Time {
	for _, c := range cards {
		if c.title == title {
			return c.dueAt
		}
	}
	return now.Add(3 * 24 * time.Hour)
}

type teacherAssignmentCard struct {
	title, instructions string
	maxScore            int
	published           bool
	format              string
	viva                bool
	kind                string // assessments_assessment.type: quiz for a quiz, else assignment
	dueAt               time.Time
}

// teacherAssignmentCardsFromExport reads the board's cards; each is due its number of days from now, at its time
// on Kampala's clock.
func teacherAssignmentCardsFromExport(raw json.RawMessage, now time.Time) ([]teacherAssignmentCard, error) {
	var sample struct {
		Assignments []struct {
			Title        string `json:"title"`
			Instructions string `json:"instructions"`
			MaxScore     int    `json:"maxScore"`
			Published    bool   `json:"published"`
			Format       string `json:"format"`
			RequireViva  bool   `json:"requireViva"`
			DueInDays    int    `json:"dueInDays"`
			DueTime      string `json:"dueTime"`
		} `json:"assignments"`
	}
	if err := json.Unmarshal(raw, &sample); err != nil {
		return nil, fmt.Errorf("read sample assignments: %w", err)
	}
	local := now.In(kampala)
	cards := make([]teacherAssignmentCard, 0, len(sample.Assignments))
	for _, a := range sample.Assignments {
		clock, err := time.Parse("15:04", a.DueTime)
		if err != nil {
			return nil, fmt.Errorf("read due time of %q: %w", a.Title, err)
		}
		kind := "assignment"
		if a.Format == "quiz" {
			kind = "quiz"
		}
		cards = append(cards, teacherAssignmentCard{
			title:        strings.TrimSpace(a.Title),
			instructions: strings.TrimSpace(a.Instructions),
			maxScore:     a.MaxScore,
			published:    a.Published,
			format:       a.Format,
			viva:         a.RequireViva,
			kind:         kind,
			dueAt: time.Date(local.Year(), local.Month(), local.Day()+a.DueInDays,
				clock.Hour(), clock.Minute(), 0, 0, kampala),
		})
	}
	return cards, nil
}

// seedTeacherAssignmentCards gives the teacher the board's cards. A card whose assignment another sample already
// stored (Problem Sets 1 and 2) only takes the card's format and viva, so that sample's dates and wording stand, and
// its place on the board, which lists the newest first.
func seedTeacherAssignmentCards(ctx context.Context, tx pgx.Tx, teacherID int64, cards []teacherAssignmentCard, now time.Time) error {
	for i, c := range cards {
		cfg, _ := json.Marshal(map[string]any{"format": c.format, "require_viva": c.viva})
		tag, err := tx.Exec(ctx, `
			UPDATE assessments_assessment SET builder_config = builder_config || $3::jsonb, created_at = $4
			WHERE id = (SELECT id FROM assessments_assessment WHERE created_by_id = $1 AND title = $2 ORDER BY id LIMIT 1)
		`, teacherID, c.title, cfg, now.Add(-time.Duration(i+1)*time.Hour))
		if err != nil {
			return fmt.Errorf("update assignment %q: %w", c.title, err)
		}
		if tag.RowsAffected() > 0 {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions,
			    is_published, title, due_at, builder_config)
			VALUES ($1, 'teacher', $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
		`, c.kind, c.maxScore, now.Add(-time.Duration(i+1)*time.Hour), teacherID, c.instructions,
			c.published, c.title, c.dueAt, cfg); err != nil {
			return fmt.Errorf("create assignment %q: %w", c.title, err)
		}
	}
	return nil
}
