package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

// A learner asks to join a squad of their class with one press, and the class's teacher adds them or says not now
// (Edwin, 31 December 2026). Asking gives no right by itself: the learner's place in the class and the room in the
// squad are checked when the teacher answers. After a "not now" they may ask again from the next day.
const (
	pathAsk      = "/api/v1/learner/squads/{slug}/ask/"
	pathRequests = pathOne + "requests/"

	maxRequestWord = 300
)

// What squad_asking says of a learner and a squad: whether they may ask, have asked, or were told not now today.
const (
	mayNotAsk  = "no"
	hasAsked   = "asked"
	toldNotNow = "not_now"
)

// JoinRequest is one learner asking to join, as the class's teacher reads it.
type JoinRequest struct {
	ID      int64     `json:"id"`
	Learner int64     `json:"learner_id"`
	Name    string    `json:"name"`
	Photo   string    `json:"photo"`
	Asked   time.Time `json:"asked_at"`
}

// ask is a learner asking to join, or taking it back. Saying the same again changes nothing.
func (h *Handler) ask(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Asking *bool `json:"asking"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Asking == nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether you are asking to join.")
		return
	}
	asking := ""
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var err error
		asking, err = asks(r.Context(), tx, chi.URLParam(r, "slug"), callerOf(r), *in.Asking)
		return err
	})
	h.learnerDone(w, map[string]any{"asking": asking}, err)
}

// asks holds the class first, as every change to who is in its squads does, and answers with what then stands.
func asks(ctx context.Context, tx pgx.Tx, slug string, learner int64, wants bool) (string, error) {
	var sq squadRef
	var teacher *int64
	var name string
	err := tx.QueryRow(ctx, `SELECT s.id, s.slug, s.name, c.id, c.teacher_id, u.full_name FROM study_squads s JOIN classes_class c ON c.id = s.class_id
		JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = $2 AND e.status = 'active'
		JOIN accounts_user u ON u.id = e.student_id
		WHERE s.slug = $1 AND s.ended_at IS NULL LIMIT 1 FOR UPDATE OF c`, slug, learner).Scan(&sq.id, &sq.slug, &sq.name, &sq.class, &teacher, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotFound
	}
	if err != nil {
		return "", fmt.Errorf("find a squad of the learner's class: %w", err)
	}
	now, err := askingNow(ctx, tx, sq.id, learner)
	if err != nil {
		return "", err
	}
	if !wants {
		if now != hasAsked {
			return now, nil
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_join_requests SET status = 'withdrawn', answered_at = now()
			WHERE squad_id = $1 AND learner_id = $2 AND status = 'open'`, sq.id, learner); err != nil {
			return "", fmt.Errorf("take a request back: %w", err)
		}
		return askingNow(ctx, tx, sq.id, learner)
	}
	switch now {
	case hasAsked:
		return now, nil
	case toldNotNow:
		return "", conflict("Your teacher said not now. You can ask again tomorrow.")
	case mayNotAsk:
		return "", conflict("You can't ask to join this squad just now. It is full, you are in it, or your teacher has already invited you.")
	}
	var again bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM study_squad_join_requests WHERE squad_id = $1 AND learner_id = $2
		AND (asked_at AT TIME ZONE 'Africa/Kampala')::date = `+today+`)`, sq.id, learner).Scan(&again); err != nil {
		return "", fmt.Errorf("read the learner's requests today: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO study_squad_join_requests (squad_id, learner_id) VALUES ($1, $2)`, sq.id, learner); err != nil {
		return "", fmt.Errorf("ask to join a squad: %w", err)
	}
	if again || teacher == nil {
		return hasAsked, nil
	}
	return hasAsked, inbox.Notify(ctx, dbgen.New(tx), *teacher, inbox.Note{Kind: "squad_request", Title: name + " asks to join " + sq.name,
		Body: "Add them to the squad, or say not now.", Link: fmt.Sprintf("/teach/squads?squad=%d&tab=members", sq.id)})
}

func askingNow(ctx context.Context, tx pgx.Tx, squad, learner int64) (string, error) {
	var now string
	if err := tx.QueryRow(ctx, `SELECT squad_asking($1, $2)`, squad, learner).Scan(&now); err != nil {
		return "", fmt.Errorf("read whether the learner has asked: %w", err)
	}
	return now, nil
}

// joinRequests lists the learners asking to join, the first to ask first.
func (h *Handler) joinRequests(w http.ResponseWriter, r *http.Request) {
	h.answering(w, r, func(context.Context, pgx.Tx, squadRef, int64) error { return nil })
}

// answerRequest is the class's teacher adding a learner who asked, or saying not now with a word if they wish.
func (h *Handler) answerRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "request")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Answer string `json:"answer"`
		Word   string `json:"word"`
	}
	err := httpx.DecodeJSON(r, &in)
	in.Word = strings.TrimSpace(in.Word)
	if err != nil || (in.Answer != "add" && in.Answer != "not_now") || utf8.RuneCountInString(in.Word) > maxRequestWord {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Add the learner, or say not now in up to %d characters.", maxRequestWord))
		return
	}
	h.answering(w, r, func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64) error {
		return answerTo(ctx, tx, sq, teacher, id, in.Answer == "add", in.Word)
	})
}

func answerTo(ctx context.Context, tx pgx.Tx, sq squadRef, teacher, id int64, add bool, word string) error {
	var learner int64
	var status string
	err := tx.QueryRow(ctx, `SELECT learner_id, status FROM study_squad_join_requests WHERE id = $1 AND squad_id = $2 FOR UPDATE`, id, sq.id).Scan(&learner, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return fmt.Errorf("find a request to join: %w", err)
	}
	if status != "open" {
		return conflict("This request has been answered or taken back.")
	}
	to := "declined"
	note := inbox.Note{Kind: "study", Title: "Not now: " + sq.name, Body: "Your teacher can't add you to this squad now. You can ask again another day.", Link: "/learn/squads"}
	if word != "" {
		note.Body = "Your teacher says: " + word
	}
	if add {
		to = "accepted"
		note = inbox.Note{Kind: "study", Title: "You are in a study squad: " + sq.name, Body: "Your " + sq.subject + " teacher said yes. Open it to see what it works on.", Link: sq.learnerLink()}
	}
	// Settled before they are placed, which settles any request still open.
	if _, err := tx.Exec(ctx, `UPDATE study_squad_join_requests SET status = $2, answered_at = now(), answered_by = $3, word = $4 WHERE id = $1`, id, to, teacher, word); err != nil {
		return fmt.Errorf("answer a request to join: %w", err)
	}
	if add {
		added, err := place(ctx, tx, sq, []int64{learner}, true)
		if errors.Is(err, errNotInClass) {
			return conflict("This learner is no longer in the class.")
		}
		if err != nil || len(added) == 0 {
			return err
		}
		if err := (event{kind: "member_added", learner: learner}).write(ctx, tx, sq.id, teacher); err != nil {
			return err
		}
		if err := record(ctx, tx, sq, teacher, "Added a learner who asked to join a study squad", sq.title+" · "+sq.name); err != nil {
			return err
		}
	}
	return inbox.Notify(ctx, dbgen.New(tx), learner, note)
}

// answering runs what the class's teacher does with a squad's requests and answers with those still waiting.
func (h *Handler) answering(w http.ResponseWriter, r *http.Request, do func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64) error) {
	squad, ok := pathID(r, "squad")
	if !ok {
		notFound(w)
		return
	}
	teacher := callerOf(r)
	var out []JoinRequest
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		sq, _, err := teachersSquad(r.Context(), tx, squad, teacher)
		if err != nil {
			return err
		}
		if err := do(r.Context(), tx, sq, teacher); err != nil {
			return err
		}
		out, err = waiting(r.Context(), tx, sq)
		return err
	})
	if err != nil {
		h.made(w, 0, Detail{}, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"requests": out})
}

// waiting is the requests nobody has answered, of learners who still have a place in the class.
func waiting(ctx context.Context, tx pgx.Tx, sq squadRef) ([]JoinRequest, error) {
	rows, err := tx.Query(ctx, `
		SELECT j.id, j.learner_id, u.full_name, COALESCE($3 || NULLIF(u.photo_key, ''), ''), j.asked_at
		  FROM study_squad_join_requests j JOIN accounts_user u ON u.id = j.learner_id
		 WHERE j.squad_id = $1 AND j.status = 'open' AND EXISTS (SELECT 1 FROM classes_classenrollment e
		       WHERE e.enrolled_class_id = $2 AND e.student_id = j.learner_id AND e.status = 'active')
		 ORDER BY j.asked_at, j.id`, sq.id, sq.class, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read who asks to join: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[JoinRequest])
	if err != nil {
		return nil, fmt.Errorf("read who asks to join: %w", err)
	}
	return out, nil
}
