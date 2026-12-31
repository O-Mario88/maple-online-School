package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/practice"
)

// The design's exam simulator (learner.examSimulator, /learn/paper): its sample paper becomes a published
// practice paper (internal/practice) with its questions, and their figures become site images. The paper's
// facts are read from the sample's own crumbs ("UCE Mathematics", "2023 Paper 1", "Section A", "UCE Math
// 2023"), or as the design now names it under its curriculum and class, and its minutes from its clock; its
// title must come out as the sample's. Its sections, teacher, walkthroughs and the design learner's half-done
// sheet are kept too (practicelayout.go).

type exportedExamQuestion struct {
	N           int32           `json:"n"`
	Text        string          `json:"text"`
	Figure      *assetRef       `json:"figure"`
	FigureLabel string          `json:"figureLabel"`
	Options     []string        `json:"options"`
	Answer      int32           `json:"answer"`
	Steps       json.RawMessage `json:"steps"`
	Scheme      json.RawMessage `json:"scheme"`
	Domain      string          `json:"domain"`
	Topic       json.RawMessage `json:"topic"`
	Summary     string          `json:"summary"`
	Walkthrough json.RawMessage `json:"walkthrough"`
}

type exportedExam struct {
	Crumbs      []string               `json:"crumbs"`
	PhoneCrumbs []string               `json:"phoneCrumbs"`
	Title       string                 `json:"title"`
	PhoneTitle  string                 `json:"phoneTitle"`
	Sub         string                 `json:"sub"`
	SecondsLeft int32                  `json:"secondsLeft"`
	Questions   []exportedExamQuestion `json:"questions"`
	Sections    []struct {
		Key   string `json:"key"`
		Title string `json:"title"`
		Sub   string `json:"sub"`
	} `json:"sections"`
	Teacher string    `json:"teacher"`
	Video   *assetRef `json:"video"`
	Start   struct {
		Current int            `json:"current"`
		Answers map[string]int `json:"answers"`
		Flagged []int          `json:"flagged"`
	} `json:"start"`
}

// practiceFromExport reads the sample exam: the paper ready to store, its questions (stored with the
// paper's id), and its figures.
func practiceFromExport(raw json.RawMessage) (dbgen.UpsertPracticePaperParams, []dbgen.InsertPracticeQuestionParams, map[string]string, error) {
	var e exportedExam
	if err := json.Unmarshal(raw, &e); err != nil {
		return dbgen.UpsertPracticePaperParams{}, nil, nil, fmt.Errorf("read the sample exam: %w", err)
	}
	paper, err := practicePaperFrom(e)
	if err != nil {
		return dbgen.UpsertPracticePaperParams{}, nil, nil, err
	}
	assets := pictures{}
	questions := make([]dbgen.InsertPracticeQuestionParams, 0, len(e.Questions))
	for _, q := range e.Questions {
		var figure pgtype.Text
		if key := assets.add(q.Figure); key != nil {
			figure = pgtype.Text{String: *key, Valid: true}
		}
		questions = append(questions, dbgen.InsertPracticeQuestionParams{
			N: q.N, Text: q.Text, FigureAsset: figure, FigureLabel: q.FigureLabel, Options: q.Options, Answer: q.Answer,
			Domain: q.Domain, Summary: q.Summary, Steps: q.Steps, Scheme: q.Scheme, Topic: q.Topic,
			Kind: "choice", Marks: 1, Guide: []byte("[]"),
		})
	}
	if len(questions) == 0 {
		return dbgen.UpsertPracticePaperParams{}, nil, nil, fmt.Errorf("the sample exam %q has no questions", e.Title)
	}
	return paper, questions, assets, nil
}

// practicePaperFrom reads the paper's facts from the sample's crumbs and checks they name it as the sample does.
func practicePaperFrom(e exportedExam) (dbgen.UpsertPracticePaperParams, error) {
	fail := func(what string) (dbgen.UpsertPracticePaperParams, error) {
		return dbgen.UpsertPracticePaperParams{}, fmt.Errorf("the sample exam %q: %s", e.Title, what)
	}
	if len(e.Crumbs) < 4 || len(e.PhoneCrumbs) < 2 {
		return fail("its crumbs don't name the exam, subject, sitting and section")
	}
	exam, subjectName, ok := strings.Cut(e.Crumbs[1], " ")
	if !ok {
		return fail("no exam and subject in " + e.Crumbs[1])
	}
	section, sitting, short := e.Crumbs[3], e.Crumbs[2], ""
	if exam == examBoardName {
		// The design names the paper under its curriculum and class: "UNEB UCE", "S4 Mathematics", "2023 Paper 1".
		var err error
		if exam, subjectName, short, err = underCurriculum(e); err != nil {
			return fail(err.Error())
		}
		section, sitting = e.Sections[0].Title, e.Crumbs[3]
	}
	yearText, paperName, ok := strings.Cut(sitting, " ")
	year, err := strconv.Atoi(yearText)
	if !ok || err != nil {
		return fail("no year and paper in " + sitting)
	}
	if short == "" {
		short = strings.TrimSuffix(strings.TrimPrefix(e.PhoneCrumbs[1], exam+" "), fmt.Sprintf(" %d", year))
		if short == e.PhoneCrumbs[1] || short == "" || strings.Contains(short, fmt.Sprint(year)) {
			return fail("no short subject in " + e.PhoneCrumbs[1])
		}
		if practice.Title(exam, subjectName, year, paperName) != e.Title || practice.Title(exam, short, year, paperName) != e.PhoneTitle {
			return fail("its crumbs don't make its title " + e.PhoneTitle)
		}
	} else if fmt.Sprintf("%s %s %s · %s", examBoardName, exam, subjectName, sitting) != e.Title || fmt.Sprintf("%s %s · %s", exam, short, sitting) != e.PhoneTitle {
		return fail("its crumbs don't make its title " + e.PhoneTitle)
	}
	minutes := (e.SecondsLeft + 59) / 60
	if minutes < 1 {
		return fail("no time on its clock")
	}
	return dbgen.UpsertPracticePaperParams{
		Board: "uneb-" + strings.ToLower(exam), Subject: strings.ReplaceAll(strings.ToLower(subjectName), " ", "-"),
		Year: int32(year), Paper: paperName, Exam: exam, SubjectName: subjectName, SubjectShort: short,
		Section: section, Sub: e.Sub, Minutes: minutes,
	}, nil
}

// seedPractice stores the sample exam as a practice paper with its questions and figures; it returns how
// many questions it stored.
func seedPractice(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, learnerEmail string) (int, error) {
	var learner struct {
		ExamSimulator json.RawMessage `json:"examSimulator"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil || len(learner.ExamSimulator) == 0 {
		return 0, fmt.Errorf("the export has no sample exam: %v", err)
	}
	paper, questions, assets, err := practiceFromExport(learner.ExamSimulator)
	if err != nil {
		return 0, err
	}
	layout, err := practiceLayoutFromExport(learner.ExamSimulator)
	if err != nil {
		return 0, err
	}
	maps.Copy(assets, layout.assets)
	var student int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE lower(email) = lower($1)`, learnerEmail).Scan(&student); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the design learner: %w", err)
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, assets); err != nil {
			return err
		}
		q := dbgen.New(tx)
		id, err := q.UpsertPracticePaper(ctx, paper)
		if err != nil {
			return fmt.Errorf("practice paper: %w", err)
		}
		if err := q.ClearPracticeQuestions(ctx, id); err != nil {
			return fmt.Errorf("clear its questions: %w", err)
		}
		for _, question := range questions {
			question.PaperID = id
			if err := q.InsertPracticeQuestion(ctx, question); err != nil {
				return fmt.Errorf("question %d: %w", question.N, err)
			}
		}
		if err := markSamplePaper(ctx, tx, id); err != nil {
			return err
		}
		return storePracticeLayout(ctx, tx, id, layout, student)
	})
	if err != nil {
		return 0, err
	}
	return len(questions), nil
}
