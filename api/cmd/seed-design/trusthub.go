package main

import (
	"bytes"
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
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Trust & Safety (commandCenter.trust's hub): the 124 applications the AI reviewed, each with its eight results and
// summary; the cases on the other five tabs; the faces; and the hub's six tiles, their changes and its tab counts.
// The design's figures don't come from its rows (its 124 rows hold 46 waiting for a person, its tile 28), so each is
// brought forward as the sample's figure less what the records count once stored (maple_brought_forward, page
// "trust"): the page shows the design's figures, and each moves by one as admins decide.

const (
	// sampleReportedLayout is how the sample writes when a case was reported, without its year: "Oct 26, 09:40".
	sampleReportedLayout = "Jan 2, 15:04"
	// hubAIMinutes is how long the design says the AI took over each application.
	hubAIMinutes = 3
)

// hubTileMeasures are the hub's six tiles by their label on the design.
var hubTileMeasures = map[string]string{
	"Teacher Applications":      "applications",
	"Auto-Approved (Low Risk)":  "auto_approved",
	"Needs Human Review":        "needs_review",
	"High Risk / Blocked":       "high_risk",
	"Subject Quality Flags":     "quality_flags",
	"Minor-Safeguarding Alerts": "safeguarding",
}

type exportedHubTeacher struct {
	N             int32           `json:"n"`
	ID            string          `json:"id"`
	AppID         string          `json:"appId"`
	Name          string          `json:"name"`
	Email         string          `json:"email"`
	Flag          string          `json:"flag"`
	City          string          `json:"city"`
	Qualification string          `json:"qualification"`
	Subjects      string          `json:"subjects"`
	Risk          string          `json:"risk"`
	Date          string          `json:"date"`
	Time          string          `json:"time"`
	Status        string          `json:"status"`
	Avatar        *assetRef       `json:"avatar"`
	Results       json.RawMessage `json:"results"`
	AISummary     string          `json:"aiSummary"`
}

type exportedHubCase struct {
	N        int32  `json:"n"`
	ID       string `json:"id"`
	Title    string `json:"title"`
	Owner    string `json:"owner"`
	Flag     string `json:"flag"`
	Signal   string `json:"signal"`
	Risk     string `json:"risk"`
	Reported string `json:"reported"`
	Status   string `json:"status"`
	AI       string `json:"ai"`
	Note     string `json:"note"`
}

type sampleHubApplication struct {
	Ref, AppID, Name, Email, Flag, City, Qualification, Subjects, Risk, Status, PhotoKey, PhotoPath, Summary string
	Results                                                                                                  json.RawMessage
	Position                                                                                                 int32
	AppliedAt                                                                                                time.Time
}

type sampleTrustCase struct {
	Ref, Tab, Title, Owner, Flag, Signal, Risk, Status, AI, Note string
	Position                                                     int32
	ReportedAt                                                   time.Time
}

type trustHubSeed struct {
	Applications []sampleHubApplication
	Cases        []sampleTrustCase
	// Figures are the design's six tiles, Changes their change in percent, Tabs its tab counts.
	Figures, Changes, Tabs map[string]int64
}

func trustHubFromExport(pages pagesExport) (trustHubSeed, error) {
	var center struct {
		Trust struct {
			Stats []struct {
				Label string `json:"label"`
				Value string `json:"value"`
				Delta string `json:"delta"`
			} `json:"hubStats"`
			Teachers  []exportedHubTeacher         `json:"hubTeachers"`
			Cases     map[string][]exportedHubCase `json:"hubCases"`
			TabCounts map[string]int64             `json:"hubTabCounts"`
		} `json:"trust"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return trustHubSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	e := center.Trust
	if len(e.Teachers) == 0 {
		return trustHubSeed{}, errors.New("the sample has no Trust & Safety applications")
	}
	s := trustHubSeed{Figures: map[string]int64{}, Changes: map[string]int64{}, Tabs: map[string]int64{}}
	year := 0
	for _, a := range e.Teachers {
		app, err := hubApplicationOf(a)
		if err != nil {
			return trustHubSeed{}, err
		}
		year = max(year, app.AppliedAt.Year())
		s.Applications = append(s.Applications, app)
	}
	for _, tab := range command.TrustTabs {
		for _, c := range e.Cases[tab.Name] {
			at, err := time.ParseInLocation(sampleReportedLayout, c.Reported, eat)
			if err != nil {
				return trustHubSeed{}, fmt.Errorf("case %s's time: %w", c.ID, err)
			}
			s.Cases = append(s.Cases, sampleTrustCase{
				Ref: c.ID, Tab: tab.Name, Title: c.Title, Owner: c.Owner, Flag: c.Flag, Signal: c.Signal, Risk: c.Risk, Status: c.Status,
				AI: c.AI, Note: c.Note, Position: c.N, ReportedAt: time.Date(year, at.Month(), at.Day(), at.Hour(), at.Minute(), 0, 0, eat),
			})
		}
	}
	for _, t := range e.Stats {
		m, ok := hubTileMeasures[t.Label]
		if !ok {
			return trustHubSeed{}, fmt.Errorf("the sample's %q tile isn't one the hub keeps", t.Label)
		}
		n, err := tileCount(t.Value)
		if err != nil {
			return trustHubSeed{}, err
		}
		change, err := changeOf(t.Delta)
		if err != nil {
			return trustHubSeed{}, err
		}
		s.Figures[m], s.Changes[m] = n, change
	}
	for _, m := range command.HubFigureMeasures {
		if _, ok := s.Figures[m]; !ok {
			return trustHubSeed{}, fmt.Errorf("the sample has no tile for %s", m)
		}
	}
	for _, name := range append([]string{"Teacher Verification"}, tabNames()...) {
		n, ok := e.TabCounts[name]
		if !ok {
			return trustHubSeed{}, fmt.Errorf("the sample has no count for the %s tab", name)
		}
		s.Tabs[name] = n
	}
	return s, nil
}

func tabNames() []string {
	out := make([]string, 0, len(command.TrustTabs))
	for _, t := range command.TrustTabs {
		out = append(out, t.Name)
	}
	return out
}

func hubApplicationOf(a exportedHubTeacher) (sampleHubApplication, error) {
	at, err := time.ParseInLocation(sampleSubmitted24Layout, a.Date+" "+a.Time, eat)
	if err != nil {
		return sampleHubApplication{}, fmt.Errorf("application %s's time: %w", a.ID, err)
	}
	app := sampleHubApplication{
		Ref: a.ID, AppID: a.AppID, Name: a.Name, Email: a.Email, Flag: a.Flag, City: a.City, Qualification: a.Qualification, Subjects: a.Subjects,
		Risk: a.Risk, Status: a.Status, Summary: a.AISummary, Position: a.N, AppliedAt: at,
	}
	var results bytes.Buffer
	if len(a.Results) == 0 {
		results.WriteString("[]")
	} else if err := json.Compact(&results, a.Results); err != nil {
		return sampleHubApplication{}, fmt.Errorf("application %s's results: %w", a.ID, err)
	}
	app.Results = results.Bytes()
	if a.Avatar != nil && a.Avatar.Path != "" {
		app.PhotoKey, app.PhotoPath = trustPhotos+strings.ToLower(path.Base(a.Avatar.Path)), a.Avatar.Path
	}
	return app, nil
}

// trustHubForward is what the hub brings forward so that it shows the sample's figures with the records it has.
func trustHubForward(s trustHubSeed, rec command.TrustHubPage) map[string]int64 {
	out := map[string]int64{}
	for _, m := range command.HubFigureMeasures {
		out[m] = s.Figures[m] - rec.Figures[m]
		out["change:"+m] = s.Changes[m]
	}
	out[command.TeacherTabMeasure] = s.Tabs["Teacher Verification"] - rec.Tabs["Teacher Verification"]
	for _, t := range command.TrustTabs {
		out[t.Measure] = s.Tabs[t.Name] - rec.Tabs[t.Name]
	}
	return out
}

// storeTrustHub puts the sample applications and cases back as the design has them: their status, nobody assigned,
// no decisions, so a test's decisions don't outlive a reseed.
func storeTrustHub(ctx context.Context, tx pgx.Tx, s trustHubSeed) (map[string]string, error) {
	photos := map[string]string{}
	for _, a := range s.Applications {
		if a.PhotoKey != "" {
			photos[a.PhotoKey] = a.PhotoPath
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO command_hub_applications (ref, app_id, name, email, flag, city, qualification, subjects, risk, status,
				applied_at, ai_minutes, photo_key, results, ai_summary, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
			ON CONFLICT (ref) DO UPDATE SET app_id = EXCLUDED.app_id, name = EXCLUDED.name, email = EXCLUDED.email, flag = EXCLUDED.flag,
				city = EXCLUDED.city, qualification = EXCLUDED.qualification, subjects = EXCLUDED.subjects, risk = EXCLUDED.risk,
				status = EXCLUDED.status, applied_at = EXCLUDED.applied_at, ai_minutes = EXCLUDED.ai_minutes, photo_key = EXCLUDED.photo_key,
				results = EXCLUDED.results, ai_summary = EXCLUDED.ai_summary, position = EXCLUDED.position, assigned_to = NULL
			RETURNING id`,
			a.Ref, a.AppID, a.Name, a.Email, a.Flag, a.City, a.Qualification, a.Subjects, a.Risk, a.Status, a.AppliedAt, hubAIMinutes, a.PhotoKey,
			[]byte(a.Results), a.Summary, a.Position).Scan(&id); err != nil {
			return nil, fmt.Errorf("application %s: %w", a.Ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_hub_decisions WHERE application_id = $1`, id); err != nil {
			return nil, fmt.Errorf("clear application %s's decisions: %w", a.Ref, err)
		}
	}
	for _, c := range s.Cases {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO command_trust_cases (ref, tab, title, owner, flag, signal, risk, reported_at, status, ai, note, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			ON CONFLICT (ref) DO UPDATE SET tab = EXCLUDED.tab, title = EXCLUDED.title, owner = EXCLUDED.owner, flag = EXCLUDED.flag,
				signal = EXCLUDED.signal, risk = EXCLUDED.risk, reported_at = EXCLUDED.reported_at, status = EXCLUDED.status, ai = EXCLUDED.ai,
				note = EXCLUDED.note, position = EXCLUDED.position
			RETURNING id`,
			c.Ref, c.Tab, c.Title, c.Owner, c.Flag, c.Signal, c.Risk, c.ReportedAt, c.Status, c.AI, c.Note, c.Position).Scan(&id); err != nil {
			return nil, fmt.Errorf("case %s: %w", c.Ref, err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM command_case_decisions WHERE case_id = $1`, id); err != nil {
			return nil, fmt.Errorf("clear case %s's decisions: %w", c.Ref, err)
		}
	}
	return photos, nil
}

// seedTrustHub stores the sample Trust & Safety hub, its faces and the figures its records don't count.
func seedTrustHub(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	s, err := trustHubFromExport(pages)
	if err != nil {
		return 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		photos, err := storeTrustHub(ctx, tx, s)
		if err != nil {
			return err
		}
		if err := storeSiteAssets(ctx, tx, appRoot, photos); err != nil {
			return err
		}
		rec, err := command.TrustHubOf(ctx, dbgen.New(tx))
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_brought_forward WHERE page = $1`, command.TrustHubForwardPage); err != nil {
			return fmt.Errorf("clear the hub's figures brought forward: %w", err)
		}
		for measure, amount := range trustHubForward(s, rec) {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_brought_forward (page, measure, period, amount) VALUES ($1, $2, 'all', $3)`,
				command.TrustHubForwardPage, measure, amount); err != nil {
				return fmt.Errorf("bring forward %s: %w", measure, err)
			}
		}
		return nil
	})
	return len(s.Applications) + len(s.Cases), err
}
