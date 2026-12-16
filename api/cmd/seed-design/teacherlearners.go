package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The teacher learners mastery heatmap sample (teacher.masteryHeatmap, /teach/learners)
// becomes the design teacher's real cohorts, curriculum competencies, per-student mastery
// scores, and starter intervention history in PostgreSQL.

const teacherLearnersPictureDir = "teacher-learners/"

type sampleMasteryHeatmap struct {
	Course    string `json:"course"`
	Term      string `json:"term"`
	MyClasses []struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	} `json:"myClasses"`
	Competencies []struct {
		Key        string `json:"key"`
		SingleLine string `json:"singleLine"`
	} `json:"competencies"`
	Students []struct {
		ID     string    `json:"id"`
		Name   string    `json:"name"`
		Photo  *assetRef `json:"photo"`
		Scores []int     `json:"scores"`
	} `json:"students"`
}

type teacherLearnersCohortSeed struct {
	title    string
	colorKey string
}

type teacherLearnersCompSeed struct {
	slug  string
	label string
}

type teacherLearnersStudentSeed struct {
	name     string
	email    string
	photoKey string
	scores   []int
}

type teacherLearnersSeed struct {
	term         string
	cohorts      []teacherLearnersCohortSeed
	competencies []teacherLearnersCompSeed
	students     []teacherLearnersStudentSeed
	assets       map[string]string
}

func teacherLearnersPictureKey(p string) string {
	return teacherLearnersPictureDir + strings.ToLower(path.Base(p))
}

func teacherLearnersFromExport(raw json.RawMessage) (teacherLearnersSeed, error) {
	var s sampleMasteryHeatmap
	if err := json.Unmarshal(raw, &s); err != nil {
		return teacherLearnersSeed{}, fmt.Errorf("read sample mastery heatmap: %w", err)
	}
	if len(s.Competencies) == 0 || len(s.Students) == 0 {
		return teacherLearnersSeed{}, errors.New("sample mastery heatmap has no competencies or students")
	}
	out := teacherLearnersSeed{
		term:   strings.TrimSpace(s.Term),
		assets: make(map[string]string),
	}
	if out.term == "" {
		out.term = "Term 3"
	}

	colors := []string{"blue", "green", "amber", "red"}
	for i, cl := range s.MyClasses {
		title := strings.TrimSpace(cl.Title)
		if title == "" {
			continue
		}
		out.cohorts = append(out.cohorts, teacherLearnersCohortSeed{
			title:    title,
			colorKey: colors[i%len(colors)],
		})
	}
	if len(out.cohorts) == 0 {
		title := strings.TrimSpace(s.Course)
		if title == "" {
			title = "O-Level Mathematics"
		}
		out.cohorts = append(out.cohorts, teacherLearnersCohortSeed{title: title, colorKey: "blue"})
	}

	for i, comp := range s.Competencies {
		label := strings.TrimSpace(comp.SingleLine)
		slug := strings.TrimSpace(comp.Key)
		if label == "" {
			continue
		}
		if slug == "" {
			slug = fmt.Sprintf("comp-%d", i+1)
		}
		out.competencies = append(out.competencies, teacherLearnersCompSeed{slug: slug, label: label})
	}

	for i, st := range s.Students {
		name := strings.TrimSpace(st.Name)
		if name == "" {
			continue
		}
		photoKey := ""
		if st.Photo != nil && strings.TrimSpace(st.Photo.Path) != "" {
			photoKey = teacherLearnersPictureKey(st.Photo.Path)
			out.assets[photoKey] = st.Photo.Path
		}
		slug := strings.ToLower(strings.NewReplacer(" ", ".", "'", "").Replace(strings.TrimSuffix(name, ".")))
		email := fmt.Sprintf("learner.%s.%d@design.maple.test", slug, i+1)
		out.students = append(out.students, teacherLearnersStudentSeed{
			name:     name,
			email:    email,
			photoKey: photoKey,
			scores:   st.Scores,
		})
	}
	return out, nil
}

// seedTeacherLearners stores the teacher's Mastery Heatmap cohorts, competencies, student
// scores, and starter interventions into Postgres. Returns the number of enrolled students.
func seedTeacherLearners(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail, passwordHash string, now time.Time) (int, error) {
	var teacher struct {
		MasteryHeatmap json.RawMessage `json:"masteryHeatmap"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.MasteryHeatmap) == 0 {
		return 0, fmt.Errorf("the export has no sample mastery heatmap: %v", err)
	}
	m, err := teacherLearnersFromExport(teacher.MasteryHeatmap)
	if err != nil {
		return 0, err
	}

	totalEnrolled := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, m.assets); err != nil {
			return err
		}
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}

		// Ensure student accounts exist once and reuse across cohorts.
		ensureLearner := func(email, name string) (int64, error) {
			var uid int64
			err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, email).Scan(&uid)
			if err == nil {
				return uid, nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return 0, fmt.Errorf("lookup learner %s: %w", email, err)
			}
			if err := tx.QueryRow(ctx, `INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role,
				  whatsapp_opt_in, is_active, is_staff, date_joined, email_verified, verified_at)
				VALUES ($1, false, $2, $3, 'UG', 'student', false, true, false, now(), true, now()) RETURNING id`,
				passwordHash, email, name).Scan(&uid); err != nil {
				return 0, fmt.Errorf("create learner %s: %w", name, err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO accounts_studentprofile (user_id, onboarding_status) VALUES ($1, 'active') ON CONFLICT DO NOTHING`, uid); err != nil {
				return 0, fmt.Errorf("create learner profile %s: %w", name, err)
			}
			return uid, nil
		}

		studentIDs := make([]int64, len(m.students))
		for i, st := range m.students {
			uid, err := ensureLearner(st.email, st.name)
			if err != nil {
				return err
			}
			studentIDs[i] = uid
		}

		// Also create one newly joined learner with no scores yet so the "Not Enough Data" band is live.
		newLearnerID, err := ensureLearner("learner.samuel.new@design.maple.test", "Samuel B.")
		if err != nil {
			return err
		}

		secondaryComps := map[int][]teacherLearnersCompSeed{
			1: {
				{slug: "cell", label: "Cell Biology"},
				{slug: "force", label: "Forces & Motion"},
				{slug: "atom", label: "Atomic Structure"},
				{slug: "energy", label: "Energy Transfer"},
				{slug: "eco", label: "Ecology"},
				{slug: "lab", label: "Lab Skills"},
			},
			2: {
				{slug: "calc", label: "Differentiation"},
				{slug: "vec", label: "Vectors"},
				{slug: "mat", label: "Matrices"},
				{slug: "log", label: "Logarithms"},
				{slug: "seq", label: "Series & Proof"},
				{slug: "trig2", label: "Trig Identities"},
			},
			3: {
				{slug: "p1", label: "Paper 1 Speed"},
				{slug: "p2", label: "Structured Proof"},
				{slug: "alg", label: "Core Algebra"},
				{slug: "trig", label: "Trigonometry"},
				{slug: "stat", label: "Data & Probability"},
			},
		}

		for ci, coh := range m.cohorts {
			var cohortID int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO teacher_cohorts (teacher_id, title, term, color_key)
				VALUES ($1, $2, $3, $4)
				RETURNING id
			`, teacherID, coh.title, m.term, coh.colorKey).Scan(&cohortID); err != nil {
				return fmt.Errorf("create cohort %s: %w", coh.title, err)
			}

			comps := m.competencies
			if alt, ok := secondaryComps[ci]; ok {
				comps = alt
			}
			compIDs := make([]int64, len(comps))
			for idx, comp := range comps {
				if err := tx.QueryRow(ctx, `
					INSERT INTO teacher_cohort_competencies (cohort_id, slug, label, position)
					VALUES ($1, $2, $3, $4)
					RETURNING id
				`, cohortID, comp.slug, comp.label, idx).Scan(&compIDs[idx]); err != nil {
					return fmt.Errorf("create competency %s: %w", comp.label, err)
				}
			}

			// Enroll students into this cohort.
			limit := len(m.students)
			if ci > 0 && limit > 6 {
				limit = 6
			}
			for si := 0; si < limit; si++ {
				st := m.students[si]
				uid := studentIDs[si]
				if _, err := tx.Exec(ctx, `
					INSERT INTO teacher_cohort_students (cohort_id, student_id, avatar_key, enrolled_at)
					VALUES ($1, $2, $3, $4)
					ON CONFLICT (cohort_id, student_id) DO NOTHING
				`, cohortID, uid, st.photoKey, now.Add(-time.Duration(limit-si)*24*time.Hour)); err != nil {
					return fmt.Errorf("enroll learner %s: %w", st.name, err)
				}
				if ci == 0 {
					totalEnrolled++
				}

				for compIdx, compID := range compIDs {
					var score int
					if ci == 0 && compIdx < len(st.scores) {
						score = st.scores[compIdx]
					} else if len(st.scores) > 0 {
						base := st.scores[compIdx%len(st.scores)]
						shift := ((ci*3 + compIdx*2) % 9) - 4
						score = max(45, min(98, base+shift))
					} else {
						continue
					}
					if _, err := tx.Exec(ctx, `
						INSERT INTO teacher_cohort_mastery (cohort_id, student_id, competency_id, score)
						VALUES ($1, $2, $3, $4)
						ON CONFLICT (cohort_id, student_id, competency_id) DO UPDATE SET score = EXCLUDED.score
					`, cohortID, uid, compID, score); err != nil {
						return fmt.Errorf("seed mastery score: %w", err)
					}
				}
			}

			// Enroll the newly added student with no scores in the primary cohort.
			if ci == 0 {
				if _, err := tx.Exec(ctx, `
					INSERT INTO teacher_cohort_students (cohort_id, student_id, avatar_key, enrolled_at)
					VALUES ($1, $2, '', $3)
					ON CONFLICT (cohort_id, student_id) DO NOTHING
				`, cohortID, newLearnerID, now.Add(-2*time.Hour)); err != nil {
					return fmt.Errorf("enroll new learner: %w", err)
				}
				totalEnrolled++

				// Seed 3 starter interventions on the primary cohort for David M. (index 7) & James T. (index 3) & Daniel O. (index 1).
				if len(studentIDs) >= 8 {
					starters := []struct {
						studentID    int64
						kind         string
						summary      string
						comp         string
						group        string
						vid, q, auto bool
						ago          time.Duration
					}{
						{
							studentID: studentIDs[7],
							kind:      "intervention_pack",
							summary:   "Assigned Trigonometry recap video + 5 targeted right-triangle questions.",
							comp:      "Trigonometry",
							vid:       true,
							q:         true,
							auto:      true,
							ago:       26 * time.Hour,
						},
						{
							studentID: studentIDs[3],
							kind:      "parent_update",
							summary:   "Shared progress note with James's guardian on Equations & Inequalities and scheduled Friday revision.",
							comp:      "Equations & Inequalities",
							ago:       18 * time.Hour,
						},
						{
							studentID: studentIDs[7],
							kind:      "small_group",
							summary:   "Added to Trigonometry Rescue Group (Thu 4:00 PM).",
							comp:      "Trigonometry",
							group:     "Trigonometry Rescue Group",
							ago:       6 * time.Hour,
						},
						{
							studentID: studentIDs[3],
							kind:      "small_group",
							summary:   "Added to Trigonometry Rescue Group (Thu 4:00 PM).",
							comp:      "Trigonometry",
							group:     "Trigonometry Rescue Group",
							ago:       5 * time.Hour,
						},
					}
					for _, iv := range starters {
						if _, err := tx.Exec(ctx, `
							INSERT INTO teacher_learner_interventions (
								teacher_id, cohort_id, student_id, kind, summary, competency_label,
								group_name, include_video, include_questions, auto_assign, created_at
							) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
						`, teacherID, cohortID, iv.studentID, iv.kind, iv.summary, iv.comp, iv.group, iv.vid, iv.q, iv.auto, now.Add(-iv.ago)); err != nil {
							return fmt.Errorf("seed starter intervention: %w", err)
						}
					}
				}
			}
		}

		return nil
	})
	if err != nil {
		return 0, err
	}
	return totalEnrolled, nil
}
