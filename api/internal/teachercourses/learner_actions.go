package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/messages"
)

// maxWatched is the furthest place in a video a learner can send, in seconds: a day.
const maxWatched = 24 * 60 * 60

// inLesson runs what a learner did in a lesson, then settles whether the lesson, and so the course, moved on. The
// first thing they do marks the lesson opened.
func (h *Handler) inLesson(r *http.Request, do func(tx pgx.Tx, lesson, learner int64) error) error {
	ctx := r.Context()
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		lesson := pathID(r)
		course, who, err := admit(ctx, tx, "lesson", lesson)
		if err != nil {
			return err
		}
		if who.preview {
			return errPreview
		}
		if _, err := tx.Exec(ctx, `INSERT INTO teacher_course_progress (learner_id, lesson_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, who.id, lesson); err != nil {
			return fmt.Errorf("open the lesson: %w", err)
		}
		if err := do(tx, lesson, who.id); err != nil {
			return err
		}
		return settle(ctx, tx, course, lesson, who.id)
	})
}

// settle marks the lesson done once it meets its teacher's rule (it stays done), and gives the catalogue how far the
// learner is through the course.
func settle(ctx context.Context, tx pgx.Tx, course, lesson, learner int64) error {
	var videoDone, pass int
	var item *int64
	if err := tx.QueryRow(ctx, `SELECT video_done, quiz_pass, item_id FROM teacher_courses WHERE id = $1`, course).Scan(&videoDone, &pass, &item); err != nil {
		return fmt.Errorf("the course's rules: %w", err)
	}
	list, err := lessonFacts(ctx, tx, course, learner)
	if err != nil {
		return err
	}
	done := 0
	for _, f := range list {
		if f.id == lesson && !f.done && f.meets(videoDone, pass) {
			if _, err := tx.Exec(ctx, `UPDATE teacher_course_progress SET done_at = now() WHERE learner_id = $1 AND lesson_id = $2`, learner, lesson); err != nil {
				return fmt.Errorf("finish the lesson: %w", err)
			}
			f.done = true
		}
		if f.done {
			done++
		}
	}
	if item == nil || len(list) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO catalogue_progress (learner_id, item_id, progress) VALUES ($1, $2, round($3::numeric / $4::numeric, 3))
		ON CONFLICT (learner_id, item_id) DO UPDATE SET progress = excluded.progress, updated_at = now()`, learner, *item, done, len(list)); err != nil {
		return fmt.Errorf("the course's progress: %w", err)
	}
	return nil
}

func kept(w http.ResponseWriter, action string, err error) {
	if err != nil {
		answer(w, action, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) openLesson(w http.ResponseWriter, r *http.Request) {
	kept(w, "open lesson", h.inLesson(r, func(pgx.Tx, int64, int64) error { return nil }))
}

func (h *Handler) readNotes(w http.ResponseWriter, r *http.Request) {
	kept(w, "read notes", h.inLesson(r, func(tx pgx.Tx, lesson, learner int64) error {
		if _, err := tx.Exec(r.Context(), `UPDATE teacher_course_progress SET notes_read = true WHERE learner_id = $1 AND lesson_id = $2`, learner, lesson); err != nil {
			return fmt.Errorf("mark the notes read: %w", err)
		}
		return nil
	}))
}

// watch keeps where the learner is in the lesson's video, and whether they reached its end. One sent late doesn't
// replace a place they reached since, on another device.
func (h *Handler) watch(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Seconds  int   `json:"seconds"`
		Finished bool  `json:"finished"`
		HeldMs   int64 `json:"held_ms"`
	}
	if err := decode(r, &in); err != nil {
		answer(w, "watch", err)
		return
	}
	if in.Seconds < 0 || in.Seconds > maxWatched || in.HeldMs < 0 {
		answer(w, "watch", invalid("Send where you are in the video, in seconds."))
		return
	}
	kept(w, "watch", h.inLesson(r, func(tx pgx.Tx, lesson, learner int64) error {
		if _, err := tx.Exec(r.Context(), `
			UPDATE teacher_course_progress p SET
			  seconds = CASE WHEN p.watched_at > sent.at THEN p.seconds ELSE $3 END,
			  furthest = greatest(p.furthest, $3), finished = p.finished OR $4, watched_at = greatest(p.watched_at, sent.at)
			FROM (SELECT now() - make_interval(secs => $5) AS at) sent
			WHERE p.learner_id = $1 AND p.lesson_id = $2`, learner, lesson, in.Seconds, in.Finished, httpx.HeldSeconds(in.HeldMs)); err != nil {
			return fmt.Errorf("keep the place: %w", err)
		}
		return nil
	}))
}

// pick marks the learner's pick for one of the lesson's questions and keeps it as their last.
func (h *Handler) pick(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Question int64 `json:"question"`
		Choice   int   `json:"choice"`
	}
	if err := decode(r, &in); err != nil {
		answer(w, "pick", err)
		return
	}
	var correct bool
	err := h.inLesson(r, func(tx pgx.Tx, lesson, learner int64) error {
		var right string
		var options []string
		err := tx.QueryRow(r.Context(), `SELECT answer, options FROM teacher_course_questions WHERE id = $1 AND lesson_id = $2`, in.Question, lesson).Scan(&right, &options)
		if errors.Is(err, pgx.ErrNoRows) {
			return refusal{http.StatusNotFound, "not_found", "That question has changed. Open the lesson again."}
		}
		if err != nil {
			return fmt.Errorf("the question: %w", err)
		}
		if in.Choice < 0 || in.Choice >= len(options) {
			return invalid("Pick one of the answers.")
		}
		correct = strings.EqualFold(strings.TrimSpace(options[in.Choice]), strings.TrimSpace(right))
		if _, err := tx.Exec(r.Context(), `INSERT INTO teacher_course_answers (learner_id, question_id, choice, correct) VALUES ($1, $2, $3, $4)
			ON CONFLICT (learner_id, question_id) DO UPDATE SET choice = excluded.choice, correct = excluded.correct, answered_at = now()`, learner, in.Question, in.Choice, correct); err != nil {
			return fmt.Errorf("keep the pick: %w", err)
		}
		return nil
	})
	if err != nil {
		answer(w, "pick", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"correct": correct, "note": pickNote(correct)})
}

// videoFault tells the course's teacher that the lesson's video won't play for the learner.
func (h *Handler) videoFault(w http.ResponseWriter, r *http.Request) {
	var teacher int64
	var title string
	err := h.read(r.Context(), func(tx pgx.Tx) error {
		_, who, err := admit(r.Context(), tx, "lesson", pathID(r))
		if err != nil {
			return err
		}
		if who.preview {
			return errNotOpen
		}
		if err := tx.QueryRow(r.Context(), `SELECT c.teacher_id, l.title FROM teacher_course_lessons l
			JOIN teacher_course_modules m ON m.id = l.module_id JOIN teacher_courses c ON c.id = m.course_id WHERE l.id = $1`, pathID(r)).Scan(&teacher, &title); err != nil {
			return fmt.Errorf("the lesson's teacher: %w", err)
		}
		return nil
	})
	if err != nil {
		answer(w, "video fault", err)
		return
	}
	messages.TellVideoFault(w, r, h.writer, &teacher, title)
}
