package teachercourses

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// copyCourse copies a course and everything in it to a new draft named "(copy)", returning its id. The copy's files
// share the original's stored bytes.
func copyCourse(ctx context.Context, tx pgx.Tx, from int64) (int64, error) {
	var to int64
	if err := tx.QueryRow(ctx, `INSERT INTO teacher_courses (teacher_id, title, description, board, subject,
		  price_kind, price_ugx, access, enrol, video_done, quiz_pass, certificate, subject_id, class_level_id)
		SELECT teacher_id, left(title || ' (copy)', 120), description, board, subject,
		  price_kind, price_ugx, access, enrol, video_done, quiz_pass, certificate, subject_id, class_level_id
		FROM teacher_courses WHERE id = $1 RETURNING id`, from).Scan(&to); err != nil {
		return 0, fmt.Errorf("copy the course: %w", err)
	}
	var cover *int64
	if err := tx.QueryRow(ctx, `SELECT cover_file_id FROM teacher_courses WHERE id = $1`, from).Scan(&cover); err != nil {
		return 0, fmt.Errorf("the course's cover: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_objectives (course_id, text, position)
		SELECT $2, text, position FROM teacher_course_objectives WHERE course_id = $1`, from, to); err != nil {
		return 0, fmt.Errorf("copy the objectives: %w", err)
	}
	modules, err := copyRows(ctx, tx, `SELECT id FROM teacher_course_modules WHERE course_id = $1 ORDER BY id`, from,
		`INSERT INTO teacher_course_modules (course_id, title, position) SELECT $2, title, position FROM teacher_course_modules WHERE id = $1 RETURNING id`, to)
	if err != nil {
		return 0, err
	}
	lessons := map[int64]int64{}
	for old, copied := range modules {
		got, err := copyRows(ctx, tx, `SELECT id FROM teacher_course_lessons WHERE module_id = $1 ORDER BY id`, old,
			`INSERT INTO teacher_course_lessons (module_id, title, kind, position, type, minutes, done_rule, downloads, comments, in_nav, notes, topic_id)
			 SELECT $2, title, kind, position, type, minutes, done_rule, downloads, comments, in_nav, notes, topic_id FROM teacher_course_lessons WHERE id = $1 RETURNING id`,
			copied)
		if err != nil {
			return 0, err
		}
		for k, v := range got {
			lessons[k] = v
		}
	}
	files, err := copyFiles(ctx, tx, from, to, modules, lessons)
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET cover_file_id = $2 WHERE id = $1`,
		to, mapped(files, cover)); err != nil {
		return 0, fmt.Errorf("copy the cover: %w", err)
	}
	for old, copied := range lessons {
		if err := copyLessonContent(ctx, tx, old, copied, files); err != nil {
			return 0, err
		}
	}
	return to, nil
}

// copyFiles copies the course's files, pointing each at the copied module or lesson, and returns old id → new id.
func copyFiles(ctx context.Context, tx pgx.Tx, from, to int64, modules, lessons map[int64]int64) (map[int64]int64, error) {
	type file struct {
		id             int64
		module, lesson *int64
	}
	rows, err := tx.Query(ctx, `SELECT id, module_id, lesson_id FROM teacher_course_resources WHERE course_id = $1 ORDER BY id`, from)
	if err != nil {
		return nil, fmt.Errorf("the files: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (file, error) {
		var f file
		return f, row.Scan(&f.id, &f.module, &f.lesson)
	})
	if err != nil {
		return nil, fmt.Errorf("the files: %w", err)
	}
	out := make(map[int64]int64, len(list))
	for _, f := range list {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_resources (course_id, module_id, lesson_id, title, content_type, size_bytes, storage_key, listed)
			SELECT $2, $3, $4, title, content_type, size_bytes, storage_key, listed FROM teacher_course_resources WHERE id = $1 RETURNING id`,
			f.id, to, mapped(modules, f.module), mapped(lessons, f.lesson)).Scan(&id); err != nil {
			return nil, fmt.Errorf("copy a file: %w", err)
		}
		out[f.id] = id
	}
	return out, nil
}

// copyLessonContent copies a lesson's blocks with their timestamps, and its questions.
func copyLessonContent(ctx context.Context, tx pgx.Tx, from, to int64, files map[int64]int64) error {
	if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_questions (lesson_id, question, answer, options, position)
		SELECT $2, question, answer, options, position FROM teacher_course_questions WHERE lesson_id = $1`, from, to); err != nil {
		return fmt.Errorf("copy a lesson's questions: %w", err)
	}
	type block struct {
		id           int64
		file, poster *int64
	}
	rows, err := tx.Query(ctx, `SELECT id, file_id, poster_file_id FROM teacher_course_blocks WHERE lesson_id = $1 ORDER BY id`, from)
	if err != nil {
		return fmt.Errorf("a lesson's blocks: %w", err)
	}
	blocks, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (block, error) {
		var b block
		return b, row.Scan(&b.id, &b.file, &b.poster)
	})
	if err != nil {
		return fmt.Errorf("a lesson's blocks: %w", err)
	}
	for _, b := range blocks {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO teacher_course_blocks (lesson_id, kind, title, meta, file_id, poster_file_id, url, seconds, position)
			SELECT $2, kind, title, meta, $3, $4, url, seconds, position FROM teacher_course_blocks WHERE id = $1 RETURNING id`,
			b.id, to, mapped(files, b.file), mapped(files, b.poster)).Scan(&id); err != nil {
			return fmt.Errorf("copy a block: %w", err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_marks (block_id, at, label, kind)
			SELECT $2, at, label, kind FROM teacher_course_marks WHERE block_id = $1`, b.id, id); err != nil {
			return fmt.Errorf("copy a video's timestamps: %w", err)
		}
	}
	return nil
}

// copyRows copies each row the list query names with the insert ($1 the old id, $2 the parent the copy goes under)
// and returns old id → new id.
func copyRows(ctx context.Context, tx pgx.Tx, list string, parent int64, insert string, under int64) (map[int64]int64, error) {
	rows, err := tx.Query(ctx, list, parent)
	if err != nil {
		return nil, fmt.Errorf("list to copy: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("list to copy: %w", err)
	}
	out := make(map[int64]int64, len(ids))
	for _, old := range ids {
		var id int64
		if err := tx.QueryRow(ctx, insert, old, under).Scan(&id); err != nil {
			return nil, fmt.Errorf("copy a row: %w", err)
		}
		out[old] = id
	}
	return out, nil
}

// mapped is the copy of an optional id, or nil.
func mapped(m map[int64]int64, id *int64) *int64 {
	if id == nil {
		return nil
	}
	v, ok := m[*id]
	if !ok {
		return nil
	}
	return &v
}
