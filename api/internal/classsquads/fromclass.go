package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
)

// Squads made from a live class (Edwin, 31 December 2026, approved as drawn on 2 January 2027): when a class ends, those
// who came are ready in squads of up to twelve with the lesson as their main discussion, and the questions the teacher put
// to the class start the chat. Nothing is made, and no learner is told, until the teacher opens them.

const (
	// offeredFor is how long after it a class still offers its squads.
	offeredFor = 7 * 24 * time.Hour
	// maxTitle leaves room in a squad's name for its number and the day.
	maxTitle = 60
)

// cameToClass is a learner r who was in the live class and was not marked away from it since.
const cameToClass = `(r.joined_at IS NOT NULL OR r.status IS NOT NULL) AND COALESCE(r.status, '') NOT IN ('absent', 'excused')`

// offeredClass is a live class x, with its lesson l and class c, whose squads its teacher $1 may still open.
const offeredClass = `c.teacher_id = $1 AND x.status <> 'cancelled' AND x.ended_at IS NOT NULL AND x.ended_at > $2
	AND NOT EXISTS (SELECT 1 FROM study_squads q WHERE q.session_id = x.id)`

// Person is a learner as a list of names needs them.
type Person struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// ClassOffer is a live class whose learners are ready in squads.
type ClassOffer struct {
	Session   int64      `json:"session_id"`
	Class     int64      `json:"class_id"`
	Title     string     `json:"title"`
	StartedAt time.Time  `json:"started_at"`
	Topic     *int64     `json:"topic_id"`
	Came      int        `json:"came"`
	Questions []string   `json:"questions"`
	Groups    [][]Person `json:"groups"`
}

func (h *Handler) classesWaiting(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.classesWaiting(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "read the live classes with squads ready", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"classes": out})
}

func (s *store) classesWaiting(ctx context.Context, teacher int64) ([]ClassOffer, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT x.id, c.id, l.title, COALESCE(x.scheduled_start, x.ended_at),
		       (SELECT t.id FROM curriculum_topic t JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id AND i.subject_id = t.subject_id
		         WHERE t.id = l.topic_id AND t.class_level_id = c.class_level_id),
		       ARRAY(SELECT q.question FROM live_class_questions q WHERE q.session_id = x.id AND q.opened_at IS NOT NULL ORDER BY q.opened_at, q.id),
		       ARRAY(SELECT u.id FROM live_class_register r JOIN accounts_user u ON u.id = r.student_id
		               JOIN classes_classenrollment e ON e.student_id = u.id AND e.enrolled_class_id = c.id AND e.status = 'active'
		              WHERE r.session_id = x.id AND `+cameToClass+` GROUP BY u.id, u.full_name ORDER BY u.full_name, u.id),
		       ARRAY(SELECT u.full_name FROM live_class_register r JOIN accounts_user u ON u.id = r.student_id
		               JOIN classes_classenrollment e ON e.student_id = u.id AND e.enrolled_class_id = c.id AND e.status = 'active'
		              WHERE r.session_id = x.id AND `+cameToClass+` GROUP BY u.id, u.full_name ORDER BY u.full_name, u.id)
		  FROM live_sessions_livesession x JOIN lessons_lesson l ON l.id = x.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		 WHERE c.institution_subject_id IS NOT NULL AND `+offeredClass+` ORDER BY x.ended_at DESC, x.id DESC`, teacher, time.Now().Add(-offeredFor))
	if err != nil {
		return nil, fmt.Errorf("read the classes that ended: %w", err)
	}
	out := []ClassOffer{}
	var one ClassOffer
	var ids []int64
	var names []string
	if _, err := pgx.ForEachRow(rows, []any{&one.Session, &one.Class, &one.Title, &one.StartedAt, &one.Topic, &one.Questions, &ids, &names}, func() error {
		if len(ids) < squadMin {
			return nil
		}
		people := make([]Person, len(ids))
		for i, id := range ids {
			people[i] = Person{ID: id, Name: names[i]}
		}
		offer := one
		offer.Came, offer.Groups = len(people), inOrder(people, squadMax)
		out = append(out, offer)
		return nil
	}); err != nil {
		return nil, fmt.Errorf("read the classes that ended: %w", err)
	}
	return out, nil
}

// inOrder shares people, in their order, into as few groups of at most most as hold them, the larger ones first and none
// more than one person larger than another.
func inOrder(people []Person, most int) [][]Person {
	n := (len(people) + most - 1) / most
	out := make([][]Person, 0, n)
	for i := range n {
		size := len(people) / (n - i)
		if len(people)%(n-i) > 0 {
			size++
		}
		out, people = append(out, people[:size]), people[size:]
	}
	return out
}

func (h *Handler) openFromClass(w http.ResponseWriter, r *http.Request) {
	session, ok := pathID(r, "session")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Topic  int64     `json:"topic_id"`
		Groups [][]int64 `json:"groups"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.Groups) == 0 || len(in.Groups) > maxGroups {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send from 1 to 30 squads.")
		return
	}
	var all []int64
	for _, g := range in.Groups {
		if len(g) > squadMax {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("A squad has from %d to %d learners.", squadMin, squadMax))
			return
		}
		all = append(all, g...)
	}
	seen := make(map[int64]bool, len(all))
	for _, id := range all {
		if id <= 0 || seen[id] {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", "Put each learner in one squad only.")
			return
		}
		seen[id] = true
	}
	made, err := h.store.openFromClass(r.Context(), callerOf(r), session, in.Topic, in.Groups, all)
	if err != nil {
		h.made(w, 0, Detail{}, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"squad_ids": made})
}

// openFromClass makes every squad and opens its chat, or makes none.
func (s *store) openFromClass(ctx context.Context, teacher, session, topic int64, groups [][]int64, all []int64) ([]int64, error) {
	made := make([]int64, 0, len(groups))
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var class int64
		err := tx.QueryRow(ctx, `SELECT l.parent_class_id FROM live_sessions_livesession x JOIN lessons_lesson l ON l.id = x.lesson_id
			JOIN classes_class c ON c.id = l.parent_class_id WHERE x.id = $1 AND c.teacher_id = $2`, session, teacher).Scan(&class)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the live class: %w", err)
		}
		// Holding the class keeps two presses from making its squads twice.
		c, err := classTaughtBy(ctx, tx, class, teacher)
		if err != nil {
			return err
		}
		lesson, questions, err := lessonToTalkAbout(ctx, tx, session, teacher, all)
		if err != nil {
			return err
		}
		if topic == 0 {
			topic = lesson.topic
		}
		base, err := freeTitle(ctx, tx, class, lesson.title, lesson.day, len(groups))
		if err != nil {
			return err
		}
		for i, learners := range groups {
			sq, err := shareOut(ctx, tx, c, teacher, topic, squadTitle(base, i, len(groups)), squadMax, learners)
			if err != nil {
				return err
			}
			if err := s.startTalk(ctx, tx, sq, teacher, session, questions); err != nil {
				return err
			}
			made = append(made, sq.id)
		}
		return nil
	})
	return made, err
}

type talkedLesson struct {
	title string
	topic int64
	day   time.Time
}

// lessonToTalkAbout reads the class's lesson and the questions put to it, once it has ended, its squads are not open yet
// and every learner chosen came to it.
func lessonToTalkAbout(ctx context.Context, tx pgx.Tx, session, teacher int64, learners []int64) (talkedLesson, []string, error) {
	var l talkedLesson
	var questions []string
	var came int
	var ready bool
	if err := tx.QueryRow(ctx, `
		SELECT l.title, COALESCE(l.topic_id, 0), COALESCE(x.scheduled_start, x.ended_at, now()),
		       ARRAY(SELECT q.question FROM live_class_questions q WHERE q.session_id = x.id AND q.opened_at IS NOT NULL ORDER BY q.opened_at, q.id),
		       (SELECT count(*)::int FROM live_class_register r WHERE r.session_id = x.id AND r.student_id = ANY($4) AND `+cameToClass+`),
		       COALESCE(`+offeredClass+`, false)
		  FROM live_sessions_livesession x JOIN lessons_lesson l ON l.id = x.lesson_id JOIN classes_class c ON c.id = l.parent_class_id
		 WHERE x.id = $3`, teacher, time.Now().Add(-offeredFor), session, learners).
		Scan(&l.title, &l.topic, &l.day, &questions, &came, &ready); err != nil {
		return talkedLesson{}, nil, fmt.Errorf("read the live class: %w", err)
	}
	switch {
	case !ready:
		return talkedLesson{}, nil, conflict("The squads of this class are open already, or it ended more than a week ago.")
	case came != len(learners):
		return talkedLesson{}, nil, invalid("Choose learners who came to this class.")
	}
	return l, questions, nil
}

// squadTitle is the lesson's title, with a number where the class makes more than one squad.
func squadTitle(base string, i, n int) string {
	if n == 1 {
		return base
	}
	return fmt.Sprintf("%s, squad %d", base, i+1)
}

// freeTitle is the lesson's title cut to fit, with its day where a running squad of the class has the name.
func freeTitle(ctx context.Context, tx pgx.Tx, class int64, title string, day time.Time, n int) (string, error) {
	base := title
	if r := []rune(base); len(r) > maxTitle {
		base = string(r[:maxTitle-1]) + "…"
	}
	for i := range n {
		err := nameFree(ctx, tx, class, 0, squadTitle(base, i, n))
		var taken refused
		if errors.As(err, &taken) {
			return base + ", " + day.In(schoolday.Zone).Format("2 Jan"), nil
		}
		if err != nil {
			return "", err
		}
	}
	return base, nil
}

// startTalk ties a new squad to its live class, with its teacher as the moderator, opens its chat and puts the class's questions in it. The learners were
// told of the squad when they were placed in it, so the first messages bring no second notice.
func (s *store) startTalk(ctx context.Context, tx pgx.Tx, sq squadRef, teacher, session int64, questions []string) error {
	if _, err := tx.Exec(ctx, `UPDATE study_squads SET session_id = $2, moderator_id = $3 WHERE id = $1`, sq.id, session, teacher); err != nil {
		return fmt.Errorf("tie the squad to its class: %w", err)
	}
	if err := s.changeChat(ctx, tx, sq, teacher, squadchat.Open, ""); err != nil {
		return err
	}
	for _, q := range questions {
		if _, err := squadchat.Write(ctx, tx, squadchat.Draft{Squad: sq.id, Sender: teacher, Key: squadchat.StaffKey + strconv.FormatInt(teacher, 10), Text: q, Staff: true,
			Kind: squadchat.Question, Quiet: true}); err != nil {
			var no squadchat.Refused
			if errors.As(err, &no) {
				return refused{no.Status, no.Code, "The question “" + q + "” can’t start a squad’s chat. " + no.Why}
			}
			return err
		}
	}
	return nil
}
