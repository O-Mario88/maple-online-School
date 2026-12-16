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

	"github.com/O-Mario88/maple-online-School/api/internal/learnerplan"
)

// The design's Personalized Learning Plan (learner.learnerPlan, /learn/plan): what Maple offers every
// plan becomes site content "learner-plan", and the sample's choices become the design learner's own
// plan (learner_plans), started far enough back that he is in the sample's week. Each subject's progress
// in the sample is stored as progress brought forward from before Maple kept his records, with the topic
// he is on next; the app shows the greater of that and what his records show.

const (
	planPictureDir = "plan/"
	daysPerWeek    = 7
)

type exportedPlan struct {
	Hero        *assetRef               `json:"hero"`
	Goal        string                  `json:"goal"`
	Goals       []string                `json:"goals"`
	Target      string                  `json:"target"`
	Targets     []string                `json:"targets"`
	Week        int                     `json:"week"`
	Weeks       int                     `json:"weeks"`
	Lengths     []int                   `json:"lengths"`
	Style       string                  `json:"style"`
	Styles      []string                `json:"styles"`
	Phases      []learnerplan.Phase     `json:"phases"`
	GoalNote    string                  `json:"goalNote"`
	Focus       []learnerplan.Focus     `json:"focus"`
	Subjects    []learnerplan.Before    `json:"subjects"`
	Recommended []string                `json:"recommended"`
	Schedule    []learnerplan.Day       `json:"schedule"`
	Milestones  []learnerplan.Milestone `json:"milestones"`
	Sessions    []learnerplan.Session   `json:"sessions"`
	Tips        []learnerplan.Tip       `json:"tips"`
	Picks       map[string]string       `json:"picks"`
	Addable     []string                `json:"addable"`
}

// planSeed is what Maple offers, the design learner's plan, the week he is in and the hero picture.
type planSeed struct {
	template learnerplan.Template
	mine     learnerplan.Mine
	before   []learnerplan.Before
	week     int
	assets   map[string]string
}

// planFromExport reads the sample plan, refusing one whose choices Maple wouldn't save.
func planFromExport(raw json.RawMessage) (planSeed, error) {
	var e exportedPlan
	if err := json.Unmarshal(raw, &e); err != nil {
		return planSeed{}, fmt.Errorf("read the sample plan: %w", err)
	}
	out := planSeed{
		template: learnerplan.Template{
			Goals: e.Goals, Targets: e.Targets, Lengths: e.Lengths, Weeks: e.Weeks, Styles: e.Styles, Phases: e.Phases,
			GoalNote: e.GoalNote, Schedule: e.Schedule, Tips: e.Tips, Recommended: e.Recommended, Picks: e.Picks, Addable: e.Addable,
		},
		mine: learnerplan.Mine{
			Goal: e.Goal, Target: e.Target, Weeks: e.Weeks, Style: e.Style,
			Focus: e.Focus, Milestones: e.Milestones, Sessions: e.Sessions, Subjects: []string{},
		},
		before: e.Subjects,
		week:   e.Week,
		assets: map[string]string{},
	}
	if e.Hero != nil && e.Hero.Path != "" {
		key := planPictureDir + strings.ToLower(path.Base(e.Hero.Path))
		out.assets[key] = e.Hero.Path
		out.template.Hero = &key
	}
	for _, b := range e.Subjects {
		if b.Progress < 0 || b.Progress > 1 {
			return planSeed{}, fmt.Errorf("the sample plan's %s progress %v isn't from 0 to 1", b.Name, b.Progress)
		}
	}
	if e.Week < 1 || e.Week > e.Weeks {
		return planSeed{}, fmt.Errorf("the sample plan's week %d isn't one of its %d", e.Week, e.Weeks)
	}
	if problem := learnerplan.Check(out.mine, out.template); problem != "" {
		return planSeed{}, errors.New("the sample plan can't be saved: " + problem)
	}
	return out, nil
}

// seedPlan stores the plan's offer and the design learner's plan; it returns the week he is in.
func seedPlan(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		Plan json.RawMessage `json:"learnerPlan"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.Plan) == 0 {
		return 0, fmt.Errorf("the sample pages have no learner plan (learner.learnerPlan): %v", err)
	}
	p, err := planFromExport(learner.Plan)
	if err != nil {
		return 0, err
	}
	offer, err := json.Marshal(p.template)
	if err != nil {
		return 0, fmt.Errorf("the plan's offer: %w", err)
	}
	mine, err := json.Marshal(p.mine)
	if err != nil {
		return 0, fmt.Errorf("the learner's plan: %w", err)
	}
	before, err := json.Marshal(p.before)
	if err != nil {
		return 0, fmt.Errorf("the progress brought forward: %w", err)
	}
	started := now.AddDate(0, 0, -daysPerWeek*(p.week-1))
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, p.assets); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('learner-plan', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, offer); err != nil {
			return fmt.Errorf("the plan's offer: %w", err)
		}
		var account int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&account); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO learner_plans (account_id, state, started_on, subjects_before) VALUES ($1, $2, $3, $4)
			ON CONFLICT (account_id) DO UPDATE SET state = EXCLUDED.state, started_on = EXCLUDED.started_on,
				subjects_before = EXCLUDED.subjects_before, updated_at = now()`,
			account, mine, started, before); err != nil {
			return fmt.Errorf("the learner's plan: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return p.week, nil
}
