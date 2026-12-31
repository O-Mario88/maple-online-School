package teachercalendar

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// sourceLive marks a live class of one of the teacher's classes; its event's id is "live_session:" and the class's.
const sourceLive = "live_session"

// Class is one of the teacher's classes and how many learners are in it.
type Class struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Learners int    `json:"learners"`
}

// LiveClass is what the calendar says of a live class: its lesson's title, its class and how many learners are told of a change.
type LiveClass struct {
	Session   int64  `json:"session"`
	Title     string `json:"title"`
	ClassName string `json:"class_name"`
	Learners  int    `json:"learners"`
}

const learnersOf = `(SELECT count(DISTINCT e.student_id) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')::int`

func (h *Handler) classes(ctx context.Context, teacher int64) ([]Class, error) {
	rows, err := h.pool.Query(ctx, `SELECT c.id, c.title, `+learnersOf+` FROM classes_class c
		WHERE c.teacher_id = $1 AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
		  WHERE m.user_id = $1 AND m.institution_id = c.institution_id AND m.status = 'active')
		ORDER BY c.title, c.id`, teacher)
	if err != nil {
		return nil, fmt.Errorf("the teacher's classes: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Class])
	if err != nil {
		return nil, fmt.Errorf("the teacher's classes: %w", err)
	}
	return out, nil
}

// describeLive says of each live class on the calendar what it is and who it is for.
func (h *Handler) describeLive(ctx context.Context, events []Event) error {
	at := map[int64]int{}
	ids := []int64{}
	for i, e := range events {
		id, err := strconv.ParseInt(strings.TrimPrefix(e.ID, sourceLive+":"), 10, 64)
		if e.Source != sourceLive || err != nil {
			continue
		}
		at[id] = i
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := h.pool.Query(ctx, `SELECT s.id, l.title, c.title, `+learnersOf+` FROM live_sessions_livesession s
		JOIN lessons_lesson l ON l.id = s.lesson_id JOIN classes_class c ON c.id = l.parent_class_id WHERE s.id = ANY($1)`, ids)
	if err != nil {
		return fmt.Errorf("the calendar's live classes: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[LiveClass])
	if err != nil {
		return fmt.Errorf("the calendar's live classes: %w", err)
	}
	for _, l := range found {
		events[at[l.Session]].Live = &l
	}
	return nil
}
