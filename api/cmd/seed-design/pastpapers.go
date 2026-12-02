package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/pastpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The design's past paper pages (publicPages.pastPaperPages, /past-papers/{board}/{subject}/{year}): each
// sample paper becomes a published past paper (internal/pastpapers) and the page's words become site
// content "past-papers"; the crests, Question 1's figures and the hero become site images. The sample's
// related videos aren't linked to any lesson, so they aren't stored.

const paperPictureDir = "past-papers/"

type exportedPaper struct {
	Board       string    `json:"board"`
	Subject     string    `json:"subject"`
	Year        string    `json:"year"`
	Title       string    `json:"title"`
	BoardName   string    `json:"boardName"`
	Exam        string    `json:"exam"`
	SubjectName string    `json:"subjectName"`
	Crest       *assetRef `json:"crest"`
	Flag        string    `json:"flag"`
	Level       string    `json:"level"`
	TotalMarks  int32     `json:"totalMarks"`
	Duration    string    `json:"duration"`
	Questions   int32     `json:"questions"`
	Files       string    `json:"files"`
	Formulae    []string  `json:"formulae"`
	Q1          struct {
		Marks       int                   `json:"marks"`
		Parts       []pastpapers.Part     `json:"parts"`
		Figure      *assetRef             `json:"figure"`
		FigureLabel string                `json:"figureLabel"`
		Expected    []pastpapers.Expected `json:"expected"`
		Solution    []string              `json:"solution"`
		Hint        string                `json:"hint"`
	} `json:"q1"`
}

type exportedPaperPages struct {
	Sub    string `json:"sub"`
	Boards []struct {
		Label string `json:"label"`
		Href  string `json:"href"`
	} `json:"boards"`
	Benefits  []string        `json:"benefits"`
	HeroPhoto *assetRef       `json:"heroPhoto"`
	Papers    []exportedPaper `json:"papers"`
}

// pictures names the sample's pictures as site images, keeping the app file each comes from.
type pictures map[string]string

func (p pictures) add(ref *assetRef) *string {
	if ref == nil || ref.Path == "" {
		return nil
	}
	key := paperPictureDir + strings.ToLower(path.Base(ref.Path))
	p[key] = ref.Path
	return &key
}

// pastPapersFromExport reads the sample: the page's words, each paper ready to store, and its pictures.
func pastPapersFromExport(raw json.RawMessage) (pastpapers.StoredPage, []dbgen.UpsertPastPaperParams, map[string]string, error) {
	var s exportedPaperPages
	if err := json.Unmarshal(raw, &s); err != nil {
		return pastpapers.StoredPage{}, nil, nil, fmt.Errorf("read the sample past papers: %w", err)
	}
	assets := pictures{}
	words := pastpapers.StoredPage{Sub: s.Sub, Photo: assets.add(s.HeroPhoto), Benefits: s.Benefits, Boards: []string{}}
	labels := map[string]string{}
	for _, b := range s.Boards {
		board := strings.Split(strings.TrimPrefix(b.Href, "/past-papers/"), "/")[0]
		labels[board] = b.Label
		words.Boards = append(words.Boards, board)
	}
	papers := make([]dbgen.UpsertPastPaperParams, 0, len(s.Papers))
	for _, p := range s.Papers {
		row, err := paperRow(p, labels[p.Board], assets)
		if err != nil {
			return pastpapers.StoredPage{}, nil, nil, err
		}
		papers = append(papers, row)
	}
	return words, papers, assets, nil
}

func paperRow(p exportedPaper, label string, assets pictures) (dbgen.UpsertPastPaperParams, error) {
	year, err := strconv.Atoi(p.Year)
	if err != nil {
		return dbgen.UpsertPastPaperParams{}, fmt.Errorf("the sample paper %q has no year: %w", p.Title, err)
	}
	if label == "" {
		return dbgen.UpsertPastPaperParams{}, fmt.Errorf("the sample paper %q is on a board the sidebar doesn't name (%s)", p.Title, p.Board)
	}
	if len(p.Q1.Parts) == 0 || len(p.Q1.Expected) == 0 {
		return dbgen.UpsertPastPaperParams{}, fmt.Errorf("the sample paper %q has no question 1 to mark", p.Title)
	}
	question, err := json.Marshal(pastpapers.StoredQuestion{
		Marks: p.Q1.Marks, Parts: p.Q1.Parts, Figure: assets.add(p.Q1.Figure), FigureLabel: p.Q1.FigureLabel,
		Expected: p.Q1.Expected, Solution: p.Q1.Solution, Hint: p.Q1.Hint,
	})
	if err != nil {
		return dbgen.UpsertPastPaperParams{}, fmt.Errorf("question 1 of %q: %w", p.Title, err)
	}
	var crest pgtype.Text
	if key := assets.add(p.Crest); key != nil {
		crest = pgtype.Text{String: *key, Valid: true}
	}
	formulae := p.Formulae
	if formulae == nil {
		formulae = []string{}
	}
	return dbgen.UpsertPastPaperParams{
		Board: p.Board, Subject: p.Subject, Year: int32(year), Title: p.Title, BoardLabel: label, BoardName: p.BoardName,
		Exam: p.Exam, SubjectName: p.SubjectName, Level: p.Level, CrestAsset: crest, Flag: p.Flag, TotalMarks: p.TotalMarks,
		Duration: p.Duration, Questions: p.Questions, Files: p.Files, Formulae: formulae, FreeQuestion: question,
	}, nil
}

// seedPastPapers stores the sample's past papers, the page's words and their pictures; it returns how
// many papers it stored.
func seedPastPapers(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, error) {
	var public struct {
		PastPaperPages json.RawMessage `json:"pastPaperPages"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil || len(public.PastPaperPages) == 0 {
		return 0, fmt.Errorf("the export has no sample past papers: %v", err)
	}
	words, papers, assets, err := pastPapersFromExport(public.PastPaperPages)
	if err != nil {
		return 0, err
	}
	if len(papers) == 0 {
		return 0, errors.New("the sample has no past papers")
	}
	body, err := json.Marshal(words)
	if err != nil {
		return 0, fmt.Errorf("past paper page words: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		q := dbgen.New(tx)
		for _, p := range papers {
			if err := q.UpsertPastPaper(ctx, p); err != nil {
				return fmt.Errorf("past paper %s: %w", p.Title, err)
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('past-papers', $1)
			ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`, body); err != nil {
			return fmt.Errorf("past paper page words: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return len(papers), nil
}
