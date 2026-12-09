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

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// AI-assisted Trust, Safety & Teacher Verification Queue (commandCenter.trust): the applications Maple screened, each
// with the AI pre-screen's checks, quality score, safeguarding screening and the four documents it read; the full AI
// read the reference shows for its first applicant; the faces; and the change in applications since last month,
// brought forward (maple_brought_forward, page "trust-queue"). The tiles are the queue's own rows.

const (
	trustPhotos = "trust/"
	// sampleSubmittedLayout is how the sample writes when an application came in: "Oct 18, 2026 10:24 AM".
	sampleSubmittedLayout   = "Jan 2, 2006 03:04 PM"
	sampleSubmitted24Layout = "Jan 2, 2006 15:04"
)

type exportedQueueApp struct {
	N            int32           `json:"n"`
	ID           string          `json:"id"`
	Name         string          `json:"name"`
	Country      string          `json:"country"`
	Flag         string          `json:"flag"`
	Subjects     string          `json:"subjects"`
	Level        string          `json:"level"`
	Avatar       *assetRef       `json:"avatar"`
	Checks       json.RawMessage `json:"checks"`
	Score        int32           `json:"score"`
	Safeguarding string          `json:"safeguarding"`
	Status       string          `json:"status"`
	Submitted    string          `json:"submitted"`
	Time         string          `json:"time"`
}

type exportedTrustQueue struct {
	Queue []exportedQueueApp `json:"queue"`
	Stats []struct {
		Label string `json:"label"`
		Value string `json:"value"`
		Delta string `json:"delta"`
	} `json:"queueStats"`
	Summary struct {
		Confidence string          `json:"confidence"`
		Rows       json.RawMessage `json:"rows"`
		Fit        json.RawMessage `json:"fit"`
		Documents  []struct {
			Title string `json:"title"`
			File  string `json:"file"`
		} `json:"documents"`
	} `json:"summary"`
}

type screeningDocument struct{ Title, File string }

type sampleScreening struct {
	Ref, Name, Country, Flag, Subjects, Level, PhotoKey, PhotoPath, Safeguarding, Status string
	Checks, Read                                                                         json.RawMessage
	Score, Position                                                                      int32
	SubmittedAt                                                                          time.Time
	Documents                                                                            []screeningDocument
}

type trustQueueSeed struct {
	Screenings []sampleScreening
	// Change is the change in applications since last month, in percent.
	Change int64
}

func trustQueueFromExport(pages pagesExport) (trustQueueSeed, error) {
	var center struct {
		Trust exportedTrustQueue `json:"trust"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return trustQueueSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Trust
	if len(e.Queue) == 0 || len(e.Summary.Documents) == 0 {
		return trustQueueSeed{}, errors.New("the sample has no verification queue or documents")
	}
	read, err := json.Marshal(map[string]any{"confidence": e.Summary.Confidence, "rows": e.Summary.Rows, "fit": e.Summary.Fit})
	if err != nil {
		return trustQueueSeed{}, fmt.Errorf("the AI read: %w", err)
	}
	s := trustQueueSeed{}
	for i, a := range e.Queue {
		at, err := sampleSubmitted(a.Submitted, a.Time)
		if err != nil {
			return trustQueueSeed{}, fmt.Errorf("application %s's time: %w", a.ID, err)
		}
		out := sampleScreening{
			Ref: a.ID, Name: a.Name, Country: a.Country, Flag: a.Flag, Subjects: a.Subjects, Level: a.Level, Safeguarding: a.Safeguarding,
			Status: a.Status, Checks: a.Checks, Score: a.Score, Position: a.N, SubmittedAt: at,
		}
		if len(out.Checks) == 0 {
			out.Checks = json.RawMessage("[]")
		}
		if a.Avatar != nil && a.Avatar.Path != "" {
			out.PhotoKey, out.PhotoPath = trustPhotos+strings.ToLower(path.Base(a.Avatar.Path)), a.Avatar.Path
		}
		// The reference's AI read is its first applicant's; the design reads everyone else's from their checks.
		if i == 0 {
			out.Read = read
		}
		first := strings.ToLower(strings.Fields(a.Name)[0])
		for j, d := range e.Summary.Documents {
			file := d.File
			if j == 0 {
				file = first + "_" + file
			}
			out.Documents = append(out.Documents, screeningDocument{Title: d.Title, File: file})
		}
		s.Screenings = append(s.Screenings, out)
	}
	return s, trustQueueTiles(e, &s)
}

// sampleSubmitted reads when an application came in. The sample's generated rows write some afternoon times on the
// 24-hour clock with "PM" after them ("13:02 PM"); those are read as the 24-hour time they give.
func sampleSubmitted(day, clock string) (time.Time, error) {
	at, err := time.ParseInLocation(sampleSubmittedLayout, day+" "+clock, eat)
	if err == nil {
		return at, nil
	}
	return time.ParseInLocation(sampleSubmitted24Layout, day+" "+strings.TrimSuffix(clock, " PM"), eat)
}

// trustQueueTiles checks that the queue's rows add up to its tiles, and reads the change brought forward.
func trustQueueTiles(e exportedTrustQueue, s *trustQueueSeed) error {
	var counted command.QueueFigures
	for _, a := range s.Screenings {
		counted.Add(a.Status)
	}
	want := map[string]int64{"Total Applications": counted.Total, "Ready for Review": counted.Ready, "In Review": counted.Review, "Flagged": counted.Flagged}
	for _, t := range e.Stats {
		if t.Label == "Total Applications" {
			change, err := changeOf(strings.Fields(t.Delta + " ")[0])
			if err != nil {
				return err
			}
			s.Change = change
		}
		n, err := tileCount(t.Value)
		if err != nil {
			return err
		}
		if n != want[t.Label] {
			return fmt.Errorf("the sample's %s tile (%d) isn't its queue's %d", t.Label, n, want[t.Label])
		}
		delete(want, t.Label)
	}
	for label := range want {
		return fmt.Errorf("the sample has no %q tile", label)
	}
	return nil
}

// storeScreenings puts the sample applications back as the design has them: their status, nobody assigned and no
// decisions, so a test's decisions don't outlive a reseed.
func storeScreenings(ctx context.Context, tx pgx.Tx, s trustQueueSeed) (map[string]string, error) {
	photos := map[string]string{}
	for _, a := range s.Screenings {
		if a.PhotoKey != "" {
			photos[a.PhotoKey] = a.PhotoPath
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO command_teacher_screenings (ref, name, country, flag, subjects, level, photo_key, checks, score,
				safeguarding, status, submitted_at, ai_read, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
			ON CONFLICT (ref) DO UPDATE SET name = EXCLUDED.name, country = EXCLUDED.country, flag = EXCLUDED.flag, subjects = EXCLUDED.subjects,
				level = EXCLUDED.level, photo_key = EXCLUDED.photo_key, checks = EXCLUDED.checks, score = EXCLUDED.score,
				safeguarding = EXCLUDED.safeguarding, status = EXCLUDED.status, submitted_at = EXCLUDED.submitted_at, ai_read = EXCLUDED.ai_read,
				position = EXCLUDED.position, assigned_to = NULL
			RETURNING id`,
			a.Ref, a.Name, a.Country, a.Flag, a.Subjects, a.Level, a.PhotoKey, []byte(a.Checks), a.Score, a.Safeguarding, a.Status, a.SubmittedAt,
			nullJSON(a.Read), a.Position).Scan(&id); err != nil {
			return nil, fmt.Errorf("application %s: %w", a.Ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_screening_decisions WHERE screening_id = $1`, id); err != nil {
			return nil, fmt.Errorf("clear application %s's decisions: %w", a.Ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_screening_documents WHERE screening_id = $1`, id); err != nil {
			return nil, fmt.Errorf("clear application %s's documents: %w", a.Ref, err)
		}
		for j, d := range a.Documents {
			if _, err := tx.Exec(ctx, `INSERT INTO command_screening_documents (screening_id, position, title, file_name) VALUES ($1, $2, $3, $4)`,
				id, j+1, d.Title, d.File); err != nil {
				return nil, fmt.Errorf("application %s's %s: %w", a.Ref, d.Title, err)
			}
		}
	}
	return photos, nil
}

func nullJSON(b json.RawMessage) any {
	if len(b) == 0 {
		return nil
	}
	return []byte(b)
}

// seedTrustQueue stores the sample verification queue, its faces and the change in applications since last month.
func seedTrustQueue(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	s, err := trustQueueFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		photos, err := storeScreenings(ctx, tx, s)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, 'change:total', 'all', $2)
			ON CONFLICT (page, measure, period) DO UPDATE SET amount = EXCLUDED.amount`, command.TrustQueueForwardPage, s.Change); err != nil {
			return fmt.Errorf("bring forward the change in applications: %w", err)
		}
		return nil
	})
	return len(s.Screenings), err
}
