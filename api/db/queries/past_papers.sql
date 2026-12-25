-- Past papers for the public past paper page (migration 00041). Only published papers are shown.

-- name: PublishedPastPaper :one
SELECT board, subject, year, title, board_name, exam, subject_name, level, crest_asset, flag,
       total_marks, duration, questions, files, formulae, free_question, paper_label
FROM past_papers WHERE board = $1 AND subject = $2 AND year = $3 AND published;

-- name: UpsertPastPaper :exec
INSERT INTO past_papers (board, subject, year, title, board_name, exam, subject_name, level, crest_asset,
                         flag, total_marks, duration, questions, files, formulae, free_question, published)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, true)
ON CONFLICT (board, subject, year) DO UPDATE SET title = EXCLUDED.title,
    board_name = EXCLUDED.board_name, exam = EXCLUDED.exam, subject_name = EXCLUDED.subject_name, level = EXCLUDED.level,
    crest_asset = EXCLUDED.crest_asset, flag = EXCLUDED.flag, total_marks = EXCLUDED.total_marks,
    duration = EXCLUDED.duration, questions = EXCLUDED.questions, files = EXCLUDED.files, formulae = EXCLUDED.formulae,
    free_question = EXCLUDED.free_question, published = true, updated_at = now();
