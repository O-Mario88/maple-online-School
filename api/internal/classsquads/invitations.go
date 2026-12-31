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

// A teacher asks a learner into a squad (academic workflow audit of 24 December 2026, S02). The learner reads what it is
// for and what they can do instead, and says yes or no; a no is kept only so the teacher knows, and may become a yes
// until the invitation's date. Being asked gives no right by itself: the learner's place in the class, the squad and
// the room in it are checked when they say yes. A learner who came in this way, or by themselves, may leave again.
const (
	pathInvited = "/api/v1/learner/squads/invitations/"
	pathLeave   = "/api/v1/learner/squads/{slug}/leave/"

	invitationDays    = 7
	maxInvitationDays = 60
	maxInvitationText = 500

	today = `(now() AT TIME ZONE 'Africa/Kampala')::date`
)

// Invitation is one learner asked into a squad, as the teacher reads it. Status is open, accepted, declined, withdrawn,
// or expired for one nobody answered in time.
type Invitation struct {
	ID          int64      `json:"id"`
	Learner     int64      `json:"learner_id"`
	Name        string     `json:"name"`
	Photo       string     `json:"photo"`
	Status      string     `json:"status"`
	Purpose     string     `json:"purpose"`
	Alternative string     `json:"alternative"`
	RespondBy   string     `json:"respond_by"`
	Invited     time.Time  `json:"invited_at"`
	Answered    *time.Time `json:"answered_at"`
}

// Asked is an invitation as the learner reads it: open, or declined or left while it may still become a yes. Members is
// how many learners the squad holds today, never who they are; Full is whether it has no room just now.
type Asked struct {
	ID          int64    `json:"id"`
	Status      string   `json:"status"`
	Squad       string   `json:"squad"`
	Subject     string   `json:"subject"`
	ClassTitle  string   `json:"class_title"`
	Level       string   `json:"level"`
	Topic       string   `json:"topic"`
	Outcomes    []string `json:"outcomes"`
	Purpose     string   `json:"purpose"`
	Alternative string   `json:"alternative"`
	RespondBy   string   `json:"respond_by"`
	StartsOn    string   `json:"starts_on"`
	EndsOn      string   `json:"ends_on"`
	Teacher     string   `json:"teacher"`
	Members     int      `json:"members"`
	Full        bool     `json:"full"`
}

// invitation is what the teacher sends.
type invitation struct {
	Learners    []int64 `json:"learner_ids"`
	Purpose     string  `json:"purpose"`
	Alternative string  `json:"alternative"`
	RespondBy   string  `json:"respond_by"`
}

func (in invitation) checked() (invitation, error) {
	in.Purpose, in.Alternative = strings.TrimSpace(in.Purpose), strings.TrimSpace(in.Alternative)
	switch {
	case in.Purpose == "" || utf8.RuneCountInString(in.Purpose) > maxInvitationText:
		return in, invalid(fmt.Sprintf("Say what the squad is for, in up to %d characters.", maxInvitationText))
	case in.Alternative == "" || utf8.RuneCountInString(in.Alternative) > maxInvitationText:
		return in, invalid(fmt.Sprintf("Say what a learner can do instead, in up to %d characters.", maxInvitationText))
	}
	return in, nil
}

// answerBy is the last day to answer: the day given, or a week from today.
func answerBy(ctx context.Context, tx pgx.Tx, given string) (time.Time, error) {
	var now time.Time
	if err := tx.QueryRow(ctx, `SELECT `+today).Scan(&now); err != nil {
		return time.Time{}, fmt.Errorf("read today: %w", err)
	}
	if given == "" {
		return now.AddDate(0, 0, invitationDays), nil
	}
	day, err := time.Parse(time.DateOnly, given)
	if err != nil || day.Before(now) || day.After(now.AddDate(0, 0, maxInvitationDays)) {
		return time.Time{}, invalid(fmt.Sprintf("Choose a day to answer by, from today to %d days ahead.", maxInvitationDays))
	}
	return day, nil
}

// invite is the class's teacher asking learners of the class into the squad. One who is in it, or has an invitation
// waiting, is left as they are.
func (h *Handler) invite(w http.ResponseWriter, r *http.Request) {
	var in invitation
	h.invitations(w, r, &in, "Choose the learners to invite.", func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64) error {
		if len(in.Learners) == 0 || len(in.Learners) > squadMax {
			return invalid("Choose the learners to invite.")
		}
		asked, err := in.checked()
		if err != nil {
			return err
		}
		by, err := answerBy(ctx, tx, asked.RespondBy)
		if err != nil {
			return err
		}
		if err := closeExpired(ctx, tx, sq.id); err != nil {
			return err
		}
		var outside int
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM unnest($1::bigint[]) AS l(id) WHERE NOT EXISTS (
			SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = $2 AND e.student_id = l.id AND e.status = 'active')`,
			asked.Learners, sq.class).Scan(&outside); err != nil {
			return fmt.Errorf("check the learners' places: %w", err)
		}
		if outside > 0 {
			return errNotInClass
		}
		rows, err := tx.Query(ctx, `
			INSERT INTO study_squad_invitations (squad_id, learner_id, purpose, alternative, respond_by, invited_by)
			SELECT DISTINCT $1::bigint, l.id, $3, $4, $5::date, $6::bigint FROM unnest($2::bigint[]) AS l(id)
			 WHERE NOT EXISTS (SELECT 1 FROM study_squad_members m WHERE m.squad_id = $1 AND m.user_id = l.id AND m.removed_at IS NULL)
			ON CONFLICT (squad_id, learner_id) WHERE status = 'open' DO NOTHING RETURNING learner_id`,
			sq.id, asked.Learners, asked.Purpose, asked.Alternative, by, teacher)
		if err != nil {
			return fmt.Errorf("invite learners: %w", err)
		}
		invited, err := pgx.CollectRows(rows, pgx.RowTo[int64])
		if err != nil {
			return fmt.Errorf("invite learners: %w", err)
		}
		if len(invited) == 0 {
			return nil
		}
		q := dbgen.New(tx)
		for _, learner := range invited {
			if err := inbox.Notify(ctx, q, learner, inbox.Note{Kind: "study", Title: "You are invited to a study squad",
				Body: fmt.Sprintf("%s · %s. It is your choice, and there is something you can do instead.", sq.name, sq.subject), Link: "/learn/squads"}); err != nil {
				return err
			}
		}
		return record(ctx, tx, sq, teacher, "Invited learners to a study squad", fmt.Sprintf("%s · %s · %d learners", sq.title, sq.name, len(invited)))
	})
}

// withdraw takes back an invitation nobody has said yes to.
func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	id, _ := pathID(r, "invitation")
	h.invitations(w, r, nil, "", func(ctx context.Context, tx pgx.Tx, sq squadRef, _ int64) error {
		var status string
		err := tx.QueryRow(ctx, `SELECT status FROM study_squad_invitations WHERE id = $1 AND squad_id = $2 FOR UPDATE`, id, sq.id).Scan(&status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the invitation: %w", err)
		}
		if status == "accepted" {
			return conflict("The learner has said yes. Take them out of the squad instead.")
		}
		return setStatus(ctx, tx, id, "withdrawn")
	})
}

// invited lists the squad's invitations, the latest first.
func (h *Handler) invited(w http.ResponseWriter, r *http.Request) {
	h.invitations(w, r, nil, "", func(context.Context, pgx.Tx, squadRef, int64) error { return nil })
}

// invitations runs what the class's teacher does with a squad's invitations and answers with them as they then are.
func (h *Handler) invitations(w http.ResponseWriter, r *http.Request, in any, ask string, do func(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64) error) {
	squad, ok := pathID(r, "squad")
	if !ok {
		notFound(w)
		return
	}
	if in != nil {
		if err := httpx.DecodeJSON(r, in); err != nil {
			httpx.WriteError(w, http.StatusBadRequest, "invalid", ask)
			return
		}
	}
	teacher := callerOf(r)
	var out []Invitation
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		sq, _, err := teachersSquad(r.Context(), tx, squad, teacher)
		if err != nil {
			return err
		}
		if err := do(r.Context(), tx, sq, teacher); err != nil {
			return err
		}
		out, err = invitationsOf(r.Context(), tx, sq.id)
		return err
	})
	if err != nil {
		h.made(w, 0, Detail{}, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"invitations": out})
}

func invitationsOf(ctx context.Context, tx pgx.Tx, squad int64) ([]Invitation, error) {
	rows, err := tx.Query(ctx, `
		SELECT i.id, i.learner_id, u.full_name, COALESCE($2 || NULLIF(u.photo_key, ''), ''),
		       CASE WHEN i.status = 'open' AND i.respond_by < `+today+` THEN 'expired' ELSE i.status END,
		       i.purpose, i.alternative, to_char(i.respond_by, 'YYYY-MM-DD'), i.invited_at, i.answered_at
		  FROM study_squad_invitations i JOIN accounts_user u ON u.id = i.learner_id
		 WHERE i.squad_id = $1 ORDER BY i.invited_at DESC, i.id DESC LIMIT 200`, squad, site.AssetPrefix)
	if err != nil {
		return nil, fmt.Errorf("read the squad's invitations: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Invitation])
	if err != nil {
		return nil, fmt.Errorf("read the squad's invitations: %w", err)
	}
	return out, nil
}

// closeExpired frees the learners whose invitation passed its date unanswered, so they may be asked again.
func closeExpired(ctx context.Context, tx pgx.Tx, squad int64) error {
	if _, err := tx.Exec(ctx, `UPDATE study_squad_invitations SET status = 'withdrawn'
		WHERE squad_id = $1 AND status = 'open' AND respond_by < `+today, squad); err != nil {
		return fmt.Errorf("close expired invitations: %w", err)
	}
	return nil
}

func setStatus(ctx context.Context, tx pgx.Tx, id int64, status string) error {
	if _, err := tx.Exec(ctx, `UPDATE study_squad_invitations SET status = $2, answered_at = now() WHERE id = $1`, id, status); err != nil {
		return fmt.Errorf("answer an invitation: %w", err)
	}
	return nil
}

// asked lists the learner's own invitations that may still be answered, where they have a place in the class today.
func (h *Handler) asked(w http.ResponseWriter, r *http.Request) {
	rows, err := h.store.pool.Query(r.Context(), `
		SELECT i.id, CASE WHEN i.status = 'accepted' THEN 'left' ELSE i.status END, s.name, s.subject, c.title, s.level_label, COALESCE(t.name, ''),
		       COALESCE((SELECT array_agg(o.description ORDER BY o.position, o.id) FROM study_squad_outcomes x
		                 JOIN curriculum_topiccompetency o ON o.id = x.competency_id WHERE x.squad_id = s.id), '{}'),
		       i.purpose, i.alternative, to_char(i.respond_by, 'YYYY-MM-DD'), COALESCE(to_char(s.starts_on, 'YYYY-MM-DD'), ''),
		       COALESCE(to_char(s.ends_on, 'YYYY-MM-DD'), ''), COALESCE(u.full_name, ''), sized.members, sized.members >= s.max_members
		  FROM study_squad_invitations i
		  JOIN study_squads s ON s.id = i.squad_id AND s.ended_at IS NULL
		  JOIN classes_class c ON c.id = s.class_id
		  JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = i.learner_id AND e.status = 'active'
		  LEFT JOIN accounts_user u ON u.id = c.teacher_id
		  LEFT JOIN curriculum_topic t ON t.id = s.topic_id
		  LEFT JOIN study_squad_members gone ON gone.squad_id = s.id AND gone.user_id = i.learner_id AND gone.removed_by = gone.user_id
		  CROSS JOIN LATERAL (SELECT count(*)::int AS members FROM study_squad_standing_members m WHERE m.squad_id = s.id) sized
		 WHERE i.learner_id = $1 AND (i.status IN ('open', 'declined') OR (i.status = 'accepted' AND gone.user_id IS NOT NULL)) AND i.respond_by >= `+today+`
		   AND NOT EXISTS (SELECT 1 FROM study_squad_members m WHERE m.squad_id = s.id AND m.user_id = i.learner_id AND m.removed_at IS NULL)
		   AND NOT EXISTS (SELECT 1 FROM study_squad_invitations n WHERE n.squad_id = i.squad_id AND n.learner_id = i.learner_id AND n.id > i.id)
		 ORDER BY i.respond_by, i.id`, callerOf(r))
	if err != nil {
		fail(w, "read a learner's invitations", err)
		return
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Asked])
	if err != nil {
		fail(w, "read a learner's invitations", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"invitations": out})
}

// reply is a learner saying yes or no to their invitation. Saying the same again changes nothing.
func (h *Handler) reply(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "invitation")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		Answer string `json:"answer"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || (in.Answer != "accept" && in.Answer != "decline") {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say whether you accept or decline.")
		return
	}
	learner, slug := callerOf(r), ""
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		var err error
		slug, err = replied(r.Context(), tx, id, learner, in.Answer == "accept")
		return err
	})
	h.learnerDone(w, map[string]any{"in_squad": in.Answer == "accept", "squad": slug}, err)
}

// replied settles an invitation. The class is held first, as every change to who is in its squads holds it, so the last
// place goes to one learner.
func replied(ctx context.Context, tx pgx.Tx, id, learner int64, yes bool) (string, error) {
	var sq squadRef
	err := tx.QueryRow(ctx, `SELECT s.id, s.slug, s.name, c.id FROM study_squad_invitations i
		JOIN study_squads s ON s.id = i.squad_id AND s.ended_at IS NULL JOIN classes_class c ON c.id = s.class_id
		WHERE i.id = $1 AND i.learner_id = $2 FOR UPDATE OF c`, id, learner).Scan(&sq.id, &sq.slug, &sq.name, &sq.class)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotFound
	}
	if err != nil {
		return "", fmt.Errorf("find an invitation: %w", err)
	}
	var status string
	var inTime, in, left bool
	if err := tx.QueryRow(ctx, `SELECT i.status, i.respond_by >= `+today+`, COALESCE(m.removed_at IS NULL AND m.user_id IS NOT NULL, false),
		COALESCE(m.removed_by = m.user_id, false)
		FROM study_squad_invitations i LEFT JOIN study_squad_members m ON m.squad_id = i.squad_id AND m.user_id = i.learner_id
		WHERE i.id = $1`, id).Scan(&status, &inTime, &in, &left); err != nil {
		return "", fmt.Errorf("read an invitation: %w", err)
	}
	switch {
	case in && yes:
		return sq.slug, nil
	case in:
		return "", conflict("You are in this squad. Leave it if you no longer want to take part.")
	case status == "withdrawn":
		return "", conflict("Your teacher has taken this invitation back.")
	case status == "accepted" && !left:
		return "", conflict("Your teacher has taken you out of this squad. Ask them to put you back.")
	case !inTime:
		return "", conflict("This invitation has passed its date. Ask your teacher for another.")
	case !yes:
		return "", setStatus(ctx, tx, id, "declined")
	}
	added, err := place(ctx, tx, sq, []int64{learner}, true)
	var full refused
	if errors.As(err, &full) {
		return "", conflict("This squad is full. Ask your teacher for a place, or do what they suggest instead.")
	}
	if err != nil {
		return "", err
	}
	if len(added) > 0 {
		if err := (event{kind: "member_added", learner: learner}).write(ctx, tx, sq.id, learner); err != nil {
			return "", err
		}
	}
	return sq.slug, setStatus(ctx, tx, id, "accepted")
}

// leave takes a learner out of a squad they chose to be in and tells the class's teacher. Work already given to them
// stays theirs.
func (h *Handler) leave(w http.ResponseWriter, r *http.Request) {
	learner := callerOf(r)
	err := pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		ctx := r.Context()
		var sq squadRef
		var optional bool
		var name string
		var teacher *int64
		err := tx.QueryRow(ctx, `SELECT s.id, s.name, m.optional, u.full_name, c.teacher_id FROM study_squads s JOIN study_squad_members m ON m.squad_id = s.id
			JOIN accounts_user u ON u.id = m.user_id LEFT JOIN classes_class c ON c.id = s.class_id
			WHERE s.slug = $1 AND m.user_id = $2 AND m.removed_at IS NULL AND s.ended_at IS NULL FOR UPDATE OF m`, chi.URLParam(r, "slug"), learner).Scan(&sq.id, &sq.name, &optional, &name, &teacher)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find a learner's squad: %w", err)
		}
		if !optional {
			return conflict("Your teacher placed you in this squad. Talk to them if it isn't working for you.")
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_members SET removed_at = now(), removed_by = user_id, removed_reason = 'Left the squad'
			WHERE squad_id = $1 AND user_id = $2`, sq.id, learner); err != nil {
			return fmt.Errorf("leave a squad: %w", err)
		}
		if err := (event{kind: "member_removed", learner: learner, reason: "Left the squad"}).write(ctx, tx, sq.id, learner); err != nil {
			return err
		}
		if teacher == nil {
			return nil
		}
		return tellLeft(ctx, tx, sq, *teacher, name)
	})
	h.learnerDone(w, map[string]any{"in_squad": false, "squad": ""}, err)
}

func (h *Handler) learnerDone(w http.ResponseWriter, out map[string]any, err error) {
	var no refused
	switch {
	case errors.As(err, &no):
		httpx.WriteError(w, no.status, no.code, no.why)
	case errors.Is(err, errNotFound), errors.Is(err, errNotInClass):
		notFound(w)
	case err != nil:
		fail(w, "answer about a squad", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, out)
	}
}
