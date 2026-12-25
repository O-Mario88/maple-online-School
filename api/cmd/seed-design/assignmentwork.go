package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
)

// learnerAssets is where the app reads the learner's stored pictures and files.
const learnerAssets = "/api/v1/site/assets/learner/"

// workAsset is a picture or file of the sample, by its path in the app.
type workAsset struct {
	Path string `json:"$asset"`
}

func (a workAsset) url() string {
	if a.Path == "" {
		return ""
	}
	return learnerAssets + filepath.Base(a.Path)
}

// sampleWorkspace is the sample of the learner's Assignment Workspace (mobile/src/mock/assignment-work.ts).
type sampleWorkspace struct {
	ID            string          `json:"id"`
	Title         string          `json:"title"`
	Subject       string          `json:"subject"`
	Topic         string          `json:"topic"`
	Subtitle      string          `json:"subtitle"`
	Kind          string          `json:"kind"`
	Scenario      string          `json:"scenario"`
	Steps         json.RawMessage `json:"steps"`
	Competency    string          `json:"competency"`
	CompetencyTag string          `json:"competencyTag"`
	HeroBlueprint workAsset       `json:"heroBlueprint"`
	Diagram       workAsset       `json:"diagram"`
	Graph         workAsset       `json:"graph"`
	Resources     []struct {
		Title  string `json:"title"`
		Meta   string `json:"meta"`
		Action string `json:"action"`
		Opens  struct {
			Lesson string    `json:"lesson"`
			File   workAsset `json:"file"`
			Squad  string    `json:"squad"`
		} `json:"opens"`
	} `json:"resources"`
	Solution           string          `json:"solution"`
	FinalAnswer        string          `json:"finalAnswer"`
	Code               string          `json:"code"`
	CodeLanguage       string          `json:"codeLanguage"`
	CodeFilename       string          `json:"codeFilename"`
	ExpectedOutput     string          `json:"expectedOutput"`
	ExpectedOutputHint string          `json:"expectedOutputHint"`
	Checklist          json.RawMessage `json:"checklist"`
	Pages              []workAsset     `json:"pages"`
	Viva               struct {
		MaxSeconds int      `json:"maxSeconds"`
		Tips       []string `json:"tips"`
	} `json:"viva"`
	Attempts struct {
		Used int `json:"used"`
		Max  int `json:"max"`
	} `json:"attempts"`
	Assessment string `json:"assessment"`
	Weight     string `json:"weight"`
}

// seedAssignmentWork stores the design learner's workspace: his copy of the work, what he has typed, the pages he
// photographed and what the teacher gave to help. Running it again puts the work back to where the design shows it.
// It follows seedLearnerWork, which sets the work itself.
func seedAssignmentWork(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string) error {
	var export struct {
		Work sampleWorkspace `json:"assignmentWork"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &export); err != nil {
		return fmt.Errorf("read the sample workspace: %w", err)
	}
	w := export.Work
	if w.ID == "" || w.Title == "" || len(w.Pages) == 0 {
		return errors.New("the export has no sample workspace")
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var learner int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE lower(email) = lower($1)`, learnerEmail).Scan(&learner); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		if err := w.storeAssets(ctx, tx, appRoot); err != nil {
			return err
		}
		assessment, err := w.setWork(ctx, tx, learner)
		if err != nil {
			return err
		}
		brief, err := w.storeCopy(ctx, tx, learner, assessment)
		if err != nil {
			return err
		}
		if err := w.storeResources(ctx, tx, learner, brief); err != nil {
			return err
		}
		return w.storePages(ctx, tx, appRoot, learner, brief)
	})
}

func readWorkAsset(appRoot string, a workAsset) ([]byte, error) {
	data, err := os.ReadFile(filepath.Join(appRoot, strings.TrimPrefix(a.Path, "@/")))
	if err != nil {
		return nil, fmt.Errorf("read the sample's %s: %w", filepath.Base(a.Path), err)
	}
	return data, nil
}

func (w sampleWorkspace) storeAssets(ctx context.Context, tx pgx.Tx, appRoot string) error {
	assets := []workAsset{w.HeroBlueprint, w.Diagram, w.Graph}
	for _, r := range w.Resources {
		assets = append(assets, r.Opens.File)
	}
	kinds := map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".pdf": "application/pdf"}
	for _, a := range assets {
		if a.Path == "" {
			continue
		}
		data, err := readWorkAsset(appRoot, a)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, $2, $3)
			ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
			"learner/"+filepath.Base(a.Path), kinds[strings.ToLower(filepath.Ext(a.Path))], data); err != nil {
			return fmt.Errorf("store %s: %w", filepath.Base(a.Path), err)
		}
	}
	return nil
}

// setWork finds the work his teacher set and turns on what the design shows of it: a viva, and a second attempt.
func (w sampleWorkspace) setWork(ctx context.Context, tx pgx.Tx, learner int64) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `UPDATE assessments_assessment a
		SET instructions = $3, builder_config = COALESCE(a.builder_config, '{}'::jsonb) || jsonb_build_object('require_viva', true, 'allow_resubmit', $4::boolean)
		WHERE a.id = (SELECT x.id FROM assessments_assessment x
			JOIN assessment_classes ac ON ac.assessment_id = x.id
			JOIN classes_classenrollment e ON e.enrolled_class_id = ac.class_id AND e.status = 'active'
			WHERE e.student_id = $1 AND x.title = $2 ORDER BY x.id DESC LIMIT 1)
		RETURNING a.id`, learner, w.Title, w.Scenario, w.Attempts.Max > 1).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("the work %q his teacher set: %w", w.Title, err)
	}
	// He has just been working on it.
	if _, err := tx.Exec(ctx, `INSERT INTO learner_work_drafts (assessment_id, student_id, saved_at) VALUES ($1, $2, now())
		ON CONFLICT (assessment_id, student_id) DO UPDATE SET saved_at = now()`, id, learner); err != nil {
		return 0, fmt.Errorf("the draft he just saved: %w", err)
	}
	return id, nil
}

func (w sampleWorkspace) storeCopy(ctx context.Context, tx pgx.Tx, learner, assessment int64) (int64, error) {
	// A copy made by opening the work before, or by an earlier run, gives way to the sample's.
	for _, q := range []string{
		`DELETE FROM learner_work_submissions s USING learner_assignment_briefs b
			WHERE b.learner_user_id = $1 AND (b.assessment_id = $2 OR b.ref_key = $3) AND s.learner_user_id = $1 AND s.assignment_ref = b.ref_key`,
		`DELETE FROM learner_assignment_briefs WHERE learner_user_id = $1 AND (assessment_id = $2 OR ref_key = $3)`,
	} {
		if _, err := tx.Exec(ctx, q, learner, assessment, w.ID); err != nil {
			return 0, fmt.Errorf("clear an earlier copy: %w", err)
		}
	}
	var id int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO learner_assignment_briefs (learner_user_id, assessment_id, ref_key, title, subject_name, topic_name, subtitle, kind,
			scenario, competency, competency_tag, competency_tags, diagram_asset, graph_asset, steps_json, checklist_json,
			editor_draft, final_answer, code_draft, code_language, code_filename, expected_output, expected_output_hint,
			viva_max, viva_tips, attempts_used, attempts_max, assessment_label, counts_toward, weight_label, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ARRAY[$11], $12, $13, $14::jsonb, $15::jsonb,
			$16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $28, 'draft')
		RETURNING id`,
		learner, assessment, w.ID, w.Title, w.Subject, w.Topic, w.Subtitle, w.Kind,
		w.Scenario, w.Competency, w.CompetencyTag, w.Diagram.url(), w.Graph.url(), string(w.Steps), string(w.Checklist),
		w.Solution, w.FinalAnswer, w.Code, w.CodeLanguage, w.CodeFilename, w.ExpectedOutput, w.ExpectedOutputHint,
		w.Viva.MaxSeconds, w.Viva.Tips, w.Attempts.Used, w.Attempts.Max, w.Assessment, w.Weight).Scan(&id); err != nil {
		return 0, fmt.Errorf("store his copy: %w", err)
	}
	return id, nil
}

func (w sampleWorkspace) storeResources(ctx context.Context, tx pgx.Tx, learner, brief int64) error {
	for i, r := range w.Resources {
		href := r.Opens.File.url()
		switch {
		case r.Opens.Lesson != "":
			var lesson int64
			if err := tx.QueryRow(ctx, `SELECT l.id FROM lessons_lesson l JOIN classes_classenrollment e ON e.enrolled_class_id = l.parent_class_id
				WHERE e.student_id = $1 AND e.status = 'active' AND l.title = $2 ORDER BY l.id LIMIT 1`, learner, r.Opens.Lesson).Scan(&lesson); err != nil {
				return fmt.Errorf("his video lesson %q: %w", r.Opens.Lesson, err)
			}
			href = fmt.Sprintf("/learn/lesson?id=%d", lesson)
		case r.Opens.Squad != "":
			href = "/learn/squads/" + r.Opens.Squad
		}
		if _, err := tx.Exec(ctx, `INSERT INTO learner_assignment_resources (brief_id, title, meta, action_label, href, sort_order) VALUES ($1, $2, $3, $4, $5, $6)`,
			brief, r.Title, r.Meta, r.Action, href, i+1); err != nil {
			return fmt.Errorf("the resource %q: %w", r.Title, err)
		}
	}
	return nil
}

// storePages keeps the photographed workings as an upload would.
func (w sampleWorkspace) storePages(ctx context.Context, tx pgx.Tx, appRoot string, learner, brief int64) error {
	for i, p := range w.Pages {
		photo, err := readWorkAsset(appRoot, p)
		if err != nil {
			return err
		}
		page, err := assignmentwork.ScanPage(photo)
		if err != nil {
			return fmt.Errorf("page %d of his workings: %w", i+1, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO learner_assignment_uploads (brief_id, learner_user_id, kind, filename, content_type, size_bytes, bytes)
			VALUES ($1, $2, 'scan', $3, 'image/jpeg', $4, $5)`, brief, learner, fmt.Sprintf("Page %d.jpg", i+1), len(page), page); err != nil {
			return fmt.Errorf("store page %d of his workings: %w", i+1, err)
		}
	}
	return nil
}
