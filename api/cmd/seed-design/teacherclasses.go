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

// The teacher class spaces design sample (teacher.classSpacesManager, /teach/class-spaces)
// becomes the design teacher's real Active, Draft, and Archived class spaces in Postgres.

const teacherClassesPictureDir = "teacher-classes/"

type sampleClassSpaces struct {
	Classes []struct {
		Title         string    `json:"title"`
		Subtitle      string    `json:"subtitle"`
		Thumb         *assetRef `json:"thumb"`
		StudentsCount int       `json:"studentsCount"`
		Capacity      int       `json:"capacity"`
		JoinCode      string    `json:"joinCode"`
		TermTitle     string    `json:"termTitle"`
		TermDates     string    `json:"termDates"`
		Status        string    `json:"status"`
	} `json:"classes"`
}

type teacherClassSpaceSeed struct {
	title, grade, subject string
	termTitle, termDates  string
	studentsCount         int
	capacity              int
	coverage              int
	joinCode              string
	joinMethod            string
	status                string
	thumbKey              string
}

type teacherClassesSeed struct {
	spaces []teacherClassSpaceSeed
	assets map[string]string
}

func teacherClassesPictureKey(p string) string {
	return teacherClassesPictureDir + strings.ToLower(path.Base(p))
}

func splitSubtitle(sub string) (string, string) {
	parts := strings.Split(sub, "•")
	if len(parts) >= 2 {
		return strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
	}
	return "O-Level", "Mathematics"
}

func teacherClassesFromExport(raw json.RawMessage) (teacherClassesSeed, error) {
	var s sampleClassSpaces
	if err := json.Unmarshal(raw, &s); err != nil {
		return teacherClassesSeed{}, fmt.Errorf("read sample class spaces: %w", err)
	}
	if len(s.Classes) == 0 {
		return teacherClassesSeed{}, errors.New("sample class spaces has no classes")
	}
	out := teacherClassesSeed{assets: make(map[string]string)}
	for i, cl := range s.Classes {
		title := strings.TrimSpace(cl.Title)
		if title == "" {
			continue
		}
		grade, subject := splitSubtitle(cl.Subtitle)
		thumbKey := ""
		if cl.Thumb != nil && strings.TrimSpace(cl.Thumb.Path) != "" {
			thumbKey = teacherClassesPictureKey(cl.Thumb.Path)
			out.assets[thumbKey] = cl.Thumb.Path
		}
		status := strings.ToLower(strings.TrimSpace(cl.Status))
		if status != "active" && status != "draft" && status != "archived" {
			status = "active"
		}
		method := "code"
		if i%2 == 1 {
			method = "whatsapp"
		}
		coverages := []int{84, 72, 76, 62}
		cov := coverages[i%len(coverages)]
		out.spaces = append(out.spaces, teacherClassSpaceSeed{
			title:         title,
			grade:         grade,
			subject:       subject,
			termTitle:     strings.TrimSpace(cl.TermTitle),
			termDates:     strings.TrimSpace(cl.TermDates),
			studentsCount: max(0, cl.StudentsCount),
			capacity:      max(5, cl.Capacity),
			coverage:      cov,
			joinCode:      strings.TrimSpace(cl.JoinCode),
			joinMethod:    method,
			status:        status,
			thumbKey:      thumbKey,
		})
	}
	return out, nil
}

// seedTeacherClassSpaces stores Sarah's class spaces in Postgres.
func seedTeacherClassSpaces(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, teacherEmail string, now time.Time) (int, error) {
	var teacher struct {
		ClassSpaces json.RawMessage `json:"classSpacesManager"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil || len(teacher.ClassSpaces) == 0 {
		return 0, fmt.Errorf("the export has no sample class spaces: %v", err)
	}
	c, err := teacherClassesFromExport(teacher.ClassSpaces)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, c.assets); err != nil {
			return err
		}
		var teacherID int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, teacherEmail).Scan(&teacherID); err != nil {
			return fmt.Errorf("find design teacher %s: %w", teacherEmail, err)
		}
		// The teacher's classes are the sample's: any other (one made since, or the draft and two archived
		// classes earlier seeds made up) goes, with its members.
		codes := make([]string, 0, len(c.spaces))
		for _, sp := range c.spaces {
			codes = append(codes, sp.joinCode)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM teacher_class_spaces WHERE teacher_id = $1 AND NOT (join_code = ANY($2))`,
			teacherID, codes); err != nil {
			return fmt.Errorf("clear class spaces outside the sample: %w", err)
		}
		for i, sp := range c.spaces {
			at := now.Add(-time.Duration(i+1) * 24 * time.Hour)
			if _, err := tx.Exec(ctx, `
				INSERT INTO teacher_class_spaces (
					teacher_id, title, grade_level, subject, term_title, term_dates,
					capacity, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at
				) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)
				ON CONFLICT (join_code) DO UPDATE SET teacher_id = EXCLUDED.teacher_id, title = EXCLUDED.title,
				    grade_level = EXCLUDED.grade_level, subject = EXCLUDED.subject, term_title = EXCLUDED.term_title,
				    term_dates = EXCLUDED.term_dates, capacity = EXCLUDED.capacity,
				    curriculum_coverage = EXCLUDED.curriculum_coverage, join_method = EXCLUDED.join_method,
				    status = EXCLUDED.status, thumb_key = EXCLUDED.thumb_key
			`, teacherID, sp.title, sp.grade, sp.subject, sp.termTitle, sp.termDates,
				sp.capacity, sp.coverage, sp.joinMethod, sp.joinCode, sp.status, sp.thumbKey, at); err != nil {
				return fmt.Errorf("seed class space %s: %w", sp.title, err)
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(c.spaces), nil
}

// fillClassSpaces puts learners in the design teacher's class spaces, as many as the design shows in each, so its
// counts are people who are there and work set for a space reaches them. They are learners the teacher already
// teaches, those in a class of the space's subject first.
func fillClassSpaces(ctx context.Context, pool *pgxpool.Pool, pages pagesExport) (int, error) {
	var teacher struct {
		ClassSpaces json.RawMessage `json:"classSpacesManager"`
	}
	if err := json.Unmarshal(pages.Pages["teacher"], &teacher); err != nil {
		return 0, fmt.Errorf("read the sample teacher: %w", err)
	}
	c, err := teacherClassesFromExport(teacher.ClassSpaces)
	if err != nil {
		return 0, err
	}
	total := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, sp := range c.spaces {
			if _, err := tx.Exec(ctx, `
				INSERT INTO teacher_class_space_members (space_id, student_id, joined_at)
				SELECT s.id, l.student_id, s.created_at
				FROM teacher_class_spaces s
				CROSS JOIN LATERAL (
					SELECT e.student_id, bool_or(c.title ILIKE '%' || s.subject || '%') AS takes_subject
					FROM classes_class c
					JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
					JOIN accounts_user u ON u.id = e.student_id AND u.is_active AND u.role = 'student'
					WHERE c.teacher_id = s.teacher_id
					GROUP BY e.student_id ORDER BY takes_subject DESC, e.student_id LIMIT $2) l
				WHERE s.join_code = $1
				ON CONFLICT DO NOTHING`, sp.joinCode, sp.studentsCount); err != nil {
				return fmt.Errorf("fill class space %s: %w", sp.title, err)
			}
			var members int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM class_space_learners l JOIN teacher_class_spaces s ON s.id = l.space_id
				WHERE s.join_code = $1`, sp.joinCode).Scan(&members); err != nil {
				return fmt.Errorf("count class space %s: %w", sp.title, err)
			}
			if members != sp.studentsCount {
				return fmt.Errorf("class space %s holds %d learners, the design shows %d", sp.title, members, sp.studentsCount)
			}
			total += members
		}
		return nil
	})
	return total, err
}
