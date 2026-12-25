package main

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The design's past papers are named as an examining body's ("UNEB UCE Mathematics 2025") though their questions were
// written to show the page. They are stored as samples, so the running app says so (audit of 24 December 2026, F-46).

const samplePaperSource = "Sample questions written to show Maple's design."

// sampleTopics is the Senior 1 syllabus topic that a sample question's own title is part of. A title left out names work
// from a later class, whose topics Maple does not yet hold from the syllabus.
var sampleTopics = map[string]string{
	"Percentage Change":    "Fractions, Percentages and Decimals",
	"Equivalent Fractions": "Fractions, Percentages and Decimals",
	"Linear Equations":     "Algebra 1",
}

// markSamplePaper labels a stored practice paper as a sample and ties its questions to their topics.
func markSamplePaper(ctx context.Context, tx pgx.Tx, paper int64) error {
	if _, err := tx.Exec(ctx, `UPDATE practice_papers SET label = 'sample', source = $2, permitted_use = 'maple_original' WHERE id = $1`,
		paper, samplePaperSource); err != nil {
		return fmt.Errorf("label sample paper %d: %w", paper, err)
	}
	rows, err := tx.Query(ctx, `SELECT n, COALESCE(topic ->> 'title', '') FROM practice_questions WHERE paper_id = $1`, paper)
	if err != nil {
		return fmt.Errorf("sample paper %d's questions: %w", paper, err)
	}
	type question struct {
		N     int32
		Title string
	}
	questions, err := pgx.CollectRows(rows, pgx.RowToStructByPos[question])
	if err != nil {
		return fmt.Errorf("sample paper %d's questions: %w", paper, err)
	}
	q := dbgen.New(tx)
	for _, x := range questions {
		topic, held := sampleTopics[x.Title]
		if !held {
			continue
		}
		if _, err := q.TiePracticeQuestion(ctx, dbgen.TiePracticeQuestionParams{PaperID: paper, N: x.N, ClassName: "S1", TopicName: topic}); err != nil {
			return fmt.Errorf("tie sample paper %d question %d: %w", paper, x.N, err)
		}
	}
	return nil
}
