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
	Title       string `json:"title"`
	Submissions []struct {
		ID       string    `json:"id"`
		Name     string    `json:"name"`
		Photo    *assetRef `json:"photo"`
		Score    *int      `json:"score"`
		MaxScore int       `json:"maxScore"`
		Status   string    `json:"status"`
		Filename string    `json:"filename"`
	} `json:"submissions"`
}

type teacherGradingSubSeed struct {
	name, email string
	photoKey    string
	filename    string
	status      string // needs_review | ai_scored | graded
	score       *int
}

type teacherGradingSeed struct {
	title  string
	subs   []teacherGradingSubSeed
	assets map[string]string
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
		assets: make(map[string]string),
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
		slug := strings.ToLower(strings.NewReplacer(" ", ".", "'", "").Replace(strings.TrimSuffix(name, ".")))
		email := fmt.Sprintf("learner.%s.%d@design.maple.test", slug, i+1)
		out.subs = append(out.subs, teacherGradingSubSeed{
			name:     name,
			email:    email,
			photoKey: photoKey,
			filename: strings.TrimSpace(sub.Filename),
			status:   status,
			score:    sub.Score,
		})
	}
	return out, nil
}

func sampleWorkedSteps(idx int) []map[string]string {
	if idx%3 == 0 {
		return []map[string]string{
			{
				"question":  "Q1. Solve x² − 5x + 6 = 0 by factorisation.",
				"working":   "Find factors of +6 that sum to −5: (−2) and (−3).\n(x − 2)(x − 3) = 0",
				"answer":    "x = 2 or x = 3",
				"highlight": "Correct factor pair and roots.",
			},
			{
				"question":  "Q2. Solve 2x² + 3x − 2 = 0.",
				"working":   "Split middle term: 2x² + 4x − x − 2 = 0\n2x(x + 2) − 1(x + 2) = 0\n(2x − 1)(x + 2) = 0",
				"answer":    "x = 0.5 or x = −2",
				"highlight": "Clear grouping method.",
			},
			{
				"question":  "Q3. Solve x² + 4x − 12 = 0 using the quadratic formula.",
				"working":   "a = 1, b = 4, c = −12\nDiscriminant: b² − 4ac = 16 − 4(1)(12) = −32",
				"answer":    "No real roots",
				"highlight": "Check sign of c = −12 in 4ac (should be +48, discriminant = 64).",
			},
		}
	}
	if idx%3 == 1 {
		return []map[string]string{
			{
				"question":  "Q1. Solve x² − 5x + 6 = 0 by factorisation.",
				"working":   "(x − 2)(x − 3) = 0 ⇒ x − 2 = 0 or x − 3 = 0",
				"answer":    "x = 2, x = 3",
				"highlight": "Accurate and concise.",
			},
			{
				"question":  "Q2. Solve 2x² + 3x − 2 = 0.",
				"working":   "x = (−3 ± √(9 + 16)) / 4 = (−3 ± 5) / 4",
				"answer":    "x = 1/2 or x = −2",
				"highlight": "Correct formula substitution.",
			},
			{
				"question":  "Q3. Solve x² + 4x − 12 = 0 using the quadratic formula.",
				"working":   "(x + 6)(x − 2) = 0 ⇒ x = −6 or x = 2",
				"answer":    "x = −6 or x = 2",
				"highlight": "Correct roots; note prompt asked for quadratic formula.",
			},
		}
	}
	return []map[string]string{
		{
			"question":  "Q1. Solve x² − 5x + 6 = 0 by factorisation.",
			"working":   "(x − 2)(x − 3) = 0",
			"answer":    "x = 2 or x = 3",
			"highlight": "Correct final answer.",
		},
		{
			"question":  "Q2. Solve 2x² + 3x − 2 = 0.",
			"working":   "2x² + 3x = 2 ⇒ x(2x + 3) = 2",
			"answer":    "x = 2 or x = −0.5",
			"highlight": "Cannot set factors equal to 2; must equal 0 before solving.",
		},
		{
			"question":  "Q3. Solve x² + 4x − 12 = 0 using the quadratic formula.",
			"working":   "x = (−4 ± √(16 + 48)) / 2 = (−4 ± 8) / 2",
			"answer":    "x = 2 or x = −6",
			"highlight": "Great recovery on Q3.",
		},
	}
}

// seedTeacherGrading populates Quadratic Equations – Problem Set 2 with 10 realistic worked
// submissions (Needs Review, AI Scored, and Graded) for teacher@maple.school.
func seedTeacherGrading(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail, passwordHash string, now time.Time) (int, error) {
	var teacher struct {
		SpeedGrader json.RawMessage `json:"speedGrader"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.SpeedGrader) == 0 {
		return 0, fmt.Errorf("the export has no sample speed grader: %v", err)
	}
	g, err := teacherGradingFromExport(teacher.SpeedGrader)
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
			`, now.Add(-5*24*time.Hour), teacherID,
				"Solve all 3 quadratic equations showing each factorisation or quadratic formula step clearly.",
				g.title, now.Add(3*24*time.Hour)).Scan(&assessmentID); err != nil {
				return fmt.Errorf("create speed-grader assessment: %w", err)
			}
		} else if err != nil {
			return fmt.Errorf("lookup speed-grader assessment: %w", err)
		} else {
			if _, err := tx.Exec(ctx, `
				UPDATE assessments_assessment
				SET instructions = $2, due_at = COALESCE(due_at, $3), is_published = true
				WHERE id = $1
			`, assessmentID, "Solve all 3 quadratic equations showing each factorisation or quadratic formula step clearly.", now.Add(3*24*time.Hour)); err != nil {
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
			// Skip if this learner already has a submission on this assignment.
			var existingID int64
			if err := tx.QueryRow(ctx, `
				SELECT id FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2 LIMIT 1
			`, assessmentID, uid).Scan(&existingID); err == nil {
				continue
			}

			steps := sampleWorkedSteps(i)
			answersMap := map[string]any{
				"essay":      fmt.Sprintf("Completed all 3 quadratic problems. See worked steps below (%s).", sub.filename),
				"filename":   sub.filename,
				"avatar_key": sub.photoKey,
				"steps":      steps,
			}
			if sub.status == "ai_scored" && sub.score != nil {
				answersMap["ai_suggested_score"] = *sub.score
			}
			answersJSON, _ := json.Marshal(answersMap)

			dbStatus := "submitted"
			var totalScore any
			if sub.status == "graded" && sub.score != nil {
				dbStatus = "graded"
				totalScore = strconv.Itoa(*sub.score)
			}
			submittedAt := now.Add(-time.Duration(len(g.subs)-i+2) * time.Hour)

			var subID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO assessments_submission (status, submitted_at, answers_data, total_score, assessment_id, student_id)
				VALUES ($1, $2, $3::jsonb, $4, $5, $6)
				RETURNING id
			`, dbStatus, submittedAt, answersJSON, totalScore, assessmentID, uid).Scan(&subID); err != nil {
				return fmt.Errorf("insert submission for %s: %w", sub.name, err)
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
