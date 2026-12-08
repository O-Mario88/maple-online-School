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
	// Include the design's 1 draft + 2 archived classes so every tab has live rows.
	firstThumb := ""
	if len(out.spaces) > 0 {
		firstThumb = out.spaces[0].thumbKey
	}
	out.spaces = append(out.spaces,
		teacherClassSpaceSeed{
			title: "A-Level Pure Mathematics Prep", grade: "A-Level", subject: "Mathematics",
			termTitle: "Term 1 (2027)", termDates: "2 Feb – 30 Apr",
			studentsCount: 0, capacity: 35, coverage: 15, joinCode: "512 804", joinMethod: "code", status: "draft", thumbKey: firstThumb,
		},
		teacherClassSpaceSeed{
			title: "Term 2 O-Level Revision", grade: "O-Level", subject: "Mathematics",
			termTitle: "Term 2 (2026)", termDates: "1 Jun – 25 Aug",
			studentsCount: 41, capacity: 50, coverage: 100, joinCode: "304 118", joinMethod: "whatsapp", status: "archived", thumbKey: firstThumb,
		},
		teacherClassSpaceSeed{
			title: "Mock Exam Clinic", grade: "Form 3", subject: "Science",
			termTitle: "Term 2 (2026)", termDates: "15 Jul – 20 Aug",
			studentsCount: 29, capacity: 40, coverage: 96, joinCode: "827 551", joinMethod: "code", status: "archived", thumbKey: firstThumb,
		},
	)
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
		for i, sp := range c.spaces {
			at := now.Add(-time.Duration(i+1) * 24 * time.Hour)
			if _, err := tx.Exec(ctx, `
				INSERT INTO teacher_class_spaces (
					teacher_id, title, grade_level, subject, term_title, term_dates,
					capacity, students_count, curriculum_coverage, join_method, join_code, status, thumb_key, created_at, updated_at
				) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)
				ON CONFLICT (join_code) DO NOTHING
			`, teacherID, sp.title, sp.grade, sp.subject, sp.termTitle, sp.termDates,
				sp.capacity, sp.studentsCount, sp.coverage, sp.joinMethod, sp.joinCode, sp.status, sp.thumbKey, at); err != nil {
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
