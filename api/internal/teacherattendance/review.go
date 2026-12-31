package teacherattendance

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// What the attendance page's other panels show of a class (audit A98): the questions it was asked and how it answered,
// what was shared in it, and every change made to its register by hand.

const pathReview = pathSession + "review/"

// Review is what a live class leaves behind besides its register and recording.
type Review struct {
	Questions []AskedQuestion  `json:"questions"`
	Resources []SharedResource `json:"resources"`
	Changes   []RegisterEdit   `json:"changes"`
}

// AskedQuestion is a question the class was given. Right is null for one with no right answer. Who answered what is
// the class's teacher's alone: a school's leaders get the counts.
type AskedQuestion struct {
	ID       int64         `json:"id"`
	Kind     string        `json:"kind"`
	Question string        `json:"question"`
	Open     bool          `json:"open"`
	Answered int           `json:"answered"`
	Right    *int          `json:"right"`
	Answers  []AskedAnswer `json:"answers"`
}

type AskedAnswer struct {
	Learner int64  `json:"learner"`
	Name    string `json:"name"`
	Answer  string `json:"answer"`
}

type SharedResource struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
}

// RegisterEdit is one change a person made to a learner's status.
type RegisterEdit struct {
	ID      int64     `json:"id"`
	Learner string    `json:"learner"`
	From    string    `json:"from"`
	To      string    `json:"to"`
	Reason  string    `json:"reason"`
	Notes   string    `json:"notes"`
	By      string    `json:"by"`
	At      time.Time `json:"at"`
}

func (h *Handler) review(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "session"), 10, 64)
	if err != nil {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That live class doesn't exist.")
		return
	}
	meta, ok := h.allowedHere(w, r, h.pool, id)
	if !ok {
		return
	}
	out, err := reviewOf(r.Context(), h.pool, meta, identity.UserFrom(r.Context()).ID == meta.teacher)
	if err != nil {
		failed(w, "load what the class left", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func reviewOf(ctx context.Context, q db, m sessionMeta, named bool) (Review, error) {
	var out Review
	var err error
	if out.Questions, err = questionsOf(ctx, q, m.id); err != nil {
		return out, err
	}
	if named {
		if err = addAnswers(ctx, q, m.id, out.Questions); err != nil {
			return out, err
		}
	}
	rows, err := q.Query(ctx, `
		SELECT c.id::text, c.title, c.content_type FROM resources_contentitem c
		 WHERE c.lesson_id = $1 AND c.archived_at IS NULL
		UNION ALL
		SELECT r.id::text, r.title, CASE WHEN COALESCE(r.external_url, '') <> '' THEN 'link' ELSE 'file' END FROM resources_resourcelessonlink k
		  JOIN resources_resource r ON r.id = k.resource_id WHERE k.lesson_id = $1
		ORDER BY 2, 1`, m.lesson)
	if err != nil {
		return out, fmt.Errorf("load the class's resources: %w", err)
	}
	if out.Resources, err = pgx.AppendRows([]SharedResource{}, rows, pgx.RowToStructByPos[SharedResource]); err != nil {
		return out, fmt.Errorf("read the class's resources: %w", err)
	}
	rows, err = q.Query(ctx, `
		SELECT c.id, u.full_name, COALESCE(c.from_status, ''), c.to_status, c.reason_code, c.notes, COALESCE(b.full_name, ''), c.changed_at
		  FROM live_class_register_changes c JOIN accounts_user u ON u.id = c.student_id LEFT JOIN accounts_user b ON b.id = c.changed_by
		 WHERE c.session_id = $1 ORDER BY c.changed_at DESC, c.id DESC`, m.id)
	if err != nil {
		return out, fmt.Errorf("load the register's changes: %w", err)
	}
	if out.Changes, err = pgx.AppendRows([]RegisterEdit{}, rows, pgx.RowToStructByPos[RegisterEdit]); err != nil {
		return out, fmt.Errorf("read the register's changes: %w", err)
	}
	return out, nil
}

// questionsOf is what the class was given; one the teacher wrote and never opened isn't among them. How many are
// right waits until the question closes, as it does for the teacher in the room.
func questionsOf(ctx context.Context, q db, session int64) ([]AskedQuestion, error) {
	rows, err := q.Query(ctx, `
		SELECT x.id, x.kind, x.question, NOT live_class_question_closed(x.closes_at, x.closed_at),
		       (SELECT count(*) FROM live_class_answers a WHERE a.question_id = x.id)::int,
		       CASE WHEN x.correct IS NOT NULL AND live_class_question_closed(x.closes_at, x.closed_at)
		            THEN (SELECT count(*) FROM live_class_answers a WHERE a.question_id = x.id AND a.choice = x.correct)::int END
		  FROM live_class_questions x WHERE x.session_id = $1 AND x.opened_at IS NOT NULL ORDER BY x.opened_at, x.id`, session)
	if err != nil {
		return nil, fmt.Errorf("load the class's questions: %w", err)
	}
	out, err := pgx.AppendRows([]AskedQuestion{}, rows, func(row pgx.CollectableRow) (AskedQuestion, error) {
		a := AskedQuestion{Answers: []AskedAnswer{}}
		return a, row.Scan(&a.ID, &a.Kind, &a.Question, &a.Open, &a.Answered, &a.Right)
	})
	if err != nil {
		return nil, fmt.Errorf("read the class's questions: %w", err)
	}
	return out, nil
}

// addAnswers puts each learner's answer with its question, but for a vote still open.
func addAnswers(ctx context.Context, q db, session int64, questions []AskedQuestion) error {
	rows, err := q.Query(ctx, `
		SELECT a.question_id, a.user_id, u.full_name, CASE WHEN a.choice IS NULL THEN a.answer ELSE COALESCE(x.options[a.choice + 1], '') END
		  FROM live_class_answers a JOIN live_class_questions x ON x.id = a.question_id JOIN accounts_user u ON u.id = a.user_id
		 WHERE x.session_id = $1 AND (x.kind <> 'vote' OR live_class_question_closed(x.closes_at, x.closed_at))
		 ORDER BY u.full_name, u.id`, session)
	if err != nil {
		return fmt.Errorf("load the class's answers: %w", err)
	}
	defer rows.Close()
	at := map[int64]int{}
	for i, x := range questions {
		at[x.ID] = i
	}
	for rows.Next() {
		var question int64
		var a AskedAnswer
		if err := rows.Scan(&question, &a.Learner, &a.Name, &a.Answer); err != nil {
			return fmt.Errorf("read the class's answers: %w", err)
		}
		if i, ok := at[question]; ok {
			questions[i].Answers = append(questions[i].Answers, a)
		}
	}
	return rows.Err()
}
