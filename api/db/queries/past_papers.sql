-- Past papers for the public past paper page (migration 00041). Only published papers are shown.

-- name: PublishedPastPaper :one
SELECT board, subject, year, title, board_label, board_name, exam, subject_name, level, crest_asset, flag,
       total_marks, duration, questions, files, formulae, free_question
FROM past_papers WHERE board = $1 AND subject = $2 AND year = $3 AND published;

-- name: PastPaperShelf :many
-- Every published paper's place, newest first within a board and subject: the sidebar's boards and subjects.
SELECT board, subject, year, board_label, subject_name FROM past_papers WHERE published
ORDER BY board, subject_name, year DESC;

-- name: UpsertPastPaper :exec
INSERT INTO past_papers (board, subject, year, title, board_label, board_name, exam, subject_name, level, crest_asset,
                         flag, total_marks, duration, questions, files, formulae, free_question, published)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, true)
ON CONFLICT (board, subject, year) DO UPDATE SET title = EXCLUDED.title, board_label = EXCLUDED.board_label,
    board_name = EXCLUDED.board_name, exam = EXCLUDED.exam, subject_name = EXCLUDED.subject_name, level = EXCLUDED.level,
    crest_asset = EXCLUDED.crest_asset, flag = EXCLUDED.flag, total_marks = EXCLUDED.total_marks,
    duration = EXCLUDED.duration, questions = EXCLUDED.questions, files = EXCLUDED.files, formulae = EXCLUDED.formulae,
    free_question = EXCLUDED.free_question, published = true, updated_at = now();
