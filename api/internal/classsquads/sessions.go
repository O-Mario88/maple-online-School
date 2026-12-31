package classsquads

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/livesessions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/safety"
	"github.com/O-Mario88/maple-online-School/api/internal/squadchat"
	"github.com/O-Mario88/maple-online-School/api/internal/squadsession"
)

// A teacher plans study sessions for a squad, moves them, puts one in writing when its call can't be held, and closes it
// with what was decided. A call's link is never written in a message or a notice: a learner asks for it when it opens,
// and is given it only while they are in the squad. Being given it is not attendance, and nobody is marked by it.
const (
	pathSessions = pathOne + "sessions/"
	pathPlanned  = "/api/v1/class-squads/sessions/"
	pathSession  = pathSessions + "{session}/"
	pathJoinCall = "/api/v1/learner/squads/{slug}/sessions/{session}/join/"

	sessionMinutesMin = 10
	sessionMinutesMax = 120
	maxSessionTitle   = 120
	maxSessionText    = 500
	maxAgenda         = 500
	maxShortText      = 300
	// answerDays is how long after a session its question can be answered when the teacher names no day, answerDaysMax the
	// longest they may give, and fairWindow the least a squad is given when a call is put in writing.
	answerDays    = 2
	answerDaysMax = 14
	fairWindow    = 24 * time.Hour
	// sessionAhead is how far ahead a session may be planned.
	sessionAhead = 120 * 24 * time.Hour
)

func (h *Handler) mountSessions(r chi.Router) {
	r.Get(pathPlanned, h.planned)
	r.Get(pathSessions, h.sessions)
	r.Post(pathSessions, h.planSession)
	r.Post(pathSession+"move/", h.moveSession)
	r.Post(pathSession+"written/", h.writtenSession)
	r.Post(pathSession+"cancel/", h.cancelSession)
	r.Post(pathSession+"close/", h.closeSession)
	r.Post(pathSession+"join/", h.openCall)
	r.Post(pathJoinCall, h.joinCall)
}

// Session is a squad's session as its teacher reads it. HeardFrom are the learners who wrote in it; NotYet are the others
// in the squad, who may still have come to the call or be about to write: it says nothing about their effort.
type Session struct {
	ID             int64     `json:"id"`
	Squad          int64     `json:"squad_id"`
	Title          string    `json:"title"`
	Question       string    `json:"question"`
	Agenda         string    `json:"agenda"`
	Starts         time.Time `json:"starts_at"`
	Ends           time.Time `json:"ends_at"`
	RespondBy      time.Time `json:"respond_by"`
	Way            string    `json:"way"`
	Status         string    `json:"status"`
	WrittenBecause string    `json:"written_because"`
	Summary        string    `json:"summary"`
	Unresolved     string    `json:"unresolved"`
	NextAction     string    `json:"next_action"`
	Facilitator    *int64    `json:"facilitator_id"`
	Activity       *int64    `json:"activity_id"`
	ActivityTitle  string    `json:"activity"`
	Message        *int64    `json:"message_id"`
	Going          []int64   `json:"going"`
	HeardFrom      []int64   `json:"heard_from"`
	NotYet         []int64   `json:"not_yet"`
	StaleLink      int       `json:"link_with_former_members"`
}

// times is when a session is held and until when it can be answered.
type times struct {
	Starts    time.Time  `json:"starts_at"`
	Minutes   int        `json:"minutes"`
	RespondBy *time.Time `json:"respond_by"`
	// Link is a Teams call's link, "" for a session in writing. LobbyChecked is the teacher's word that people who follow
	// it wait until they are let in: Maple can't see or set that for a link made outside it.
	Link         string `json:"meeting_link"`
	LobbyChecked bool   `json:"lobby_checked"`
	// Anyway plans it although some of the learners have something else at that time.
	Anyway bool `json:"anyway"`
}

type planned struct {
	times
	Title       string `json:"title"`
	Question    string `json:"question"`
	Agenda      string `json:"agenda"`
	Facilitator *int64 `json:"facilitator_id"`
	Activity    *int64 `json:"activity_id"`
}

func longer(text string, most int) bool { return utf8.RuneCountInString(text) > most }

func (t times) ends() time.Time { return t.Starts.Add(time.Duration(t.Minutes) * time.Minute) }

func (t times) way() string {
	if t.Link == "" {
		return squadsession.Written
	}
	return squadsession.Call
}

func (t times) checked(now time.Time) (times, error) {
	t.Link = strings.TrimSpace(t.Link)
	switch {
	case !t.Starts.After(now) || t.Starts.After(now.Add(sessionAhead)):
		return t, invalid("Choose a time that is still to come, in the next four months.")
	case t.Minutes < sessionMinutesMin || t.Minutes > sessionMinutesMax:
		return t, invalid(fmt.Sprintf("A session lasts from %d to %d minutes.", sessionMinutesMin, sessionMinutesMax))
	case t.Link != "" && !livesessions.TeamsLink(t.Link):
		return t, invalid("Paste the link of a Microsoft Teams meeting, starting with https://teams.microsoft.com.")
	case t.Link != "" && !t.LobbyChecked:
		return t, invalid("In Teams, set the lobby so that people wait until you let them in. Then say here that you have.")
	}
	if t.RespondBy == nil {
		by := t.ends().AddDate(0, 0, answerDays)
		t.RespondBy = &by
	}
	if t.RespondBy.Before(t.ends()) || t.RespondBy.After(t.ends().AddDate(0, 0, answerDaysMax)) {
		return t, invalid(fmt.Sprintf("Give the squad until the end of the session, or up to %d days after it, to answer.", answerDaysMax))
	}
	return t, nil
}

func (p planned) checked(now time.Time) (planned, error) {
	p.Title, p.Question, p.Agenda = strings.Join(strings.Fields(p.Title), " "), strings.TrimSpace(p.Question), strings.TrimSpace(p.Agenda)
	switch {
	case p.Title == "" || longer(p.Title, maxSessionTitle):
		return p, invalid(fmt.Sprintf("Give the session a title of up to %d characters.", maxSessionTitle))
	case p.Question == "" || longer(p.Question, maxSessionText):
		return p, invalid(fmt.Sprintf("Ask the question the squad will discuss, in up to %d characters.", maxSessionText))
	case longer(p.Agenda, maxAgenda):
		return p, invalid(fmt.Sprintf("Write the agenda in up to %d characters.", maxAgenda))
	}
	if why := firstProblem(p.Title, p.Question, p.Agenda); why != "" {
		return p, invalid(why)
	}
	var err error
	p.times, err = p.times.checked(now)
	return p, err
}

// firstProblem is what the safety rule says of the first of these texts it holds back; one left empty is fine.
func firstProblem(texts ...string) string {
	for _, t := range texts {
		if t == "" {
			continue
		}
		if why := safety.Check(t); why != "" {
			return why
		}
	}
	return ""
}

// sessions lists the squad's sessions for the people who look after it.
func (h *Handler) sessions(w http.ResponseWriter, r *http.Request) {
	if sq, ok := h.squad(w, r); ok {
		h.answerSessions(w, r, sq, nil)
	}
}

// planned lists the sessions still to be held or closed of every squad the caller looks after, the earliest first.
func (h *Handler) planned(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.planned(r.Context(), callerOf(r))
	if err != nil {
		fail(w, "read the planned sessions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"sessions": out})
}

func (s *store) planned(ctx context.Context, staff int64) ([]Session, error) {
	rows, err := s.pool.Query(ctx, `SELECT s.id`+lookedAfterBy+` AND EXISTS (
		SELECT 1 FROM study_squad_sessions e WHERE e.squad_id = s.id AND e.status = 'planned' AND e.starts_at IS NOT NULL)`, staff, roles.Leaders)
	if err != nil {
		return nil, fmt.Errorf("find squads with a session: %w", err)
	}
	squads, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("find squads with a session: %w", err)
	}
	out := []Session{}
	for _, squad := range squads {
		all, err := s.sessions(ctx, squad)
		if err != nil {
			return nil, err
		}
		for _, e := range all {
			if e.Status == squadsession.Planned {
				out = append(out, e)
			}
		}
	}
	slices.SortStableFunc(out, func(a, b Session) int { return a.Starts.Compare(b.Starts) })
	return out, nil
}

func (h *Handler) answerSessions(w http.ResponseWriter, r *http.Request, sq squadRef, err error) {
	if err != nil {
		h.done(w, err)
		return
	}
	out, err := h.store.sessions(r.Context(), sq.id)
	if err != nil {
		fail(w, "read a squad's sessions", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"sessions": out})
}

func (s *store) sessions(ctx context.Context, squad int64) ([]Session, error) {
	list, err := squadsession.Of(ctx, s.pool, squad)
	if err != nil {
		return nil, err
	}
	members, err := standingMembers(ctx, s.pool, squad)
	if err != nil {
		return nil, err
	}
	out := make([]Session, len(list))
	for i, e := range list {
		notYet := []int64{}
		for _, m := range members {
			if !slices.Contains(e.Answered, m) {
				notYet = append(notYet, m)
			}
		}
		out[i] = Session{ID: e.ID, Squad: squad, Title: e.Title, Question: e.Question, Agenda: e.Agenda, Starts: e.Starts, Ends: e.Ends, RespondBy: e.RespondBy,
			Way: e.Way, Status: e.Status, WrittenBecause: e.WrittenBecause, Summary: e.Summary, Unresolved: e.Unresolved, NextAction: e.NextAction,
			Facilitator: e.FacilitatorID, Activity: e.Activity, ActivityTitle: e.ActivityTitle, Message: e.Message,
			Going: e.Going, HeardFrom: e.Answered, NotYet: notYet, StaleLink: e.StaleLink}
	}
	return out, nil
}

func standingMembers(ctx context.Context, db squadsession.DB, squad int64) ([]int64, error) {
	rows, err := db.Query(ctx, `SELECT user_id FROM study_squad_standing_members WHERE squad_id = $1 ORDER BY sort_order, user_id`, squad)
	if err != nil {
		return nil, fmt.Errorf("read who is in the squad: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("read who is in the squad: %w", err)
	}
	return out, nil
}

// decodeSession reads what a teacher sends about a session of a squad they guide.
func (h *Handler) decodeSession(w http.ResponseWriter, r *http.Request, in any, ask string) (squadRef, bool) {
	sq, ok := h.guided(w, r)
	if !ok {
		return sq, false
	}
	if err := httpx.DecodeJSON(r, in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", ask)
		return sq, false
	}
	return sq, true
}

// planSession plans a session and puts its question in the squad's room, where everyone may answer it.
func (h *Handler) planSession(w http.ResponseWriter, r *http.Request) {
	var in planned
	sq, ok := h.decodeSession(w, r, &in, "Say when the session is and what it is about.")
	if !ok {
		return
	}
	h.answerSessions(w, r, sq, pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		return h.store.plan(r.Context(), tx, sq, callerOf(r), in, time.Now())
	}))
}

func (s *store) plan(ctx context.Context, tx pgx.Tx, sq squadRef, teacher int64, in planned, now time.Time) error {
	in, err := in.checked(now)
	if err != nil {
		return err
	}
	if err := s.roomFor(ctx, tx, sq.id, in.times); err != nil {
		return err
	}
	if in.Activity != nil {
		if err := exists(ctx, tx, "Choose a project this squad was given.",
			`SELECT EXISTS (SELECT 1 FROM study_squad_projects WHERE squad_id = $1 AND activity_id = $2)`, sq.id, *in.Activity); err != nil {
			return err
		}
	}
	facilitator, err := leads(ctx, tx, sq.id, in.Facilitator)
	if err != nil {
		return err
	}
	if err := clashes(ctx, tx, sq.id, 0, in.times); err != nil {
		return err
	}
	var id int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO study_squad_sessions (squad_id, ref_key, when_label, title, question, agenda, facilitator_id, activity_id, starts_at, ends_at,
		       respond_by, way, meeting_link, link_set_at, planned_by)
		VALUES ($1, gen_random_uuid()::text, '', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text, CASE WHEN $11::text <> '' THEN now() END, $12) RETURNING id`,
		sq.id, in.Title, in.Question, in.Agenda, facilitator, in.Activity, in.Starts, in.ends(), *in.RespondBy, in.way(), in.Link, teacher).Scan(&id); err != nil {
		return fmt.Errorf("plan a session: %w", err)
	}
	asked, err := s.say(ctx, tx, sq.id, teacher, id, in.Question)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_sessions SET message_id = $2 WHERE id = $1`, id, asked); err != nil {
		return fmt.Errorf("keep the session's question: %w", err)
	}
	if err := tellSquad(ctx, tx, sq, "A study session is planned", fmt.Sprintf("%s · %s. If you can't come, answer its question in your squad by %s.",
		in.Title, clock(in.Starts), clock(*in.RespondBy))); err != nil {
		return err
	}
	return record(ctx, tx, sq, teacher, "Planned a study squad's session", fmt.Sprintf("%s · %s · %s", sq.title, sq.name, clock(in.Starts)))
}

// say puts the teacher's words about a session in the squad's room, pinned.
func (s *store) say(ctx context.Context, tx pgx.Tx, squad, teacher, session int64, text string) (int64, error) {
	sent, err := squadchat.Write(ctx, tx, squadchat.Draft{Squad: squad, Sender: teacher, Key: squadchat.StaffKey + strconv.FormatInt(teacher, 10),
		Staff: true, Text: text, Session: &session})
	if err != nil {
		return 0, err
	}
	if _, err := tx.Exec(ctx, `UPDATE study_squad_messages SET pinned_at = now() WHERE id = $1`, sent.ID); err != nil {
		return 0, fmt.Errorf("pin a session's message: %w", err)
	}
	return sent.ID, nil
}

// roomFor refuses a session whose squad has nowhere to answer it, or a call where the squad has none.
func (s *store) roomFor(ctx context.Context, tx pgx.Tx, squad int64, t times) error {
	why, err := squadchat.WhyClosed(ctx, tx, squad, 0, s.squadChat)
	if err != nil {
		return err
	}
	if why != "" {
		return refused{status: http.StatusConflict, code: "chat_closed", why: "Open the squad's chat first: a learner who can't join a call answers there."}
	}
	if t.Link == "" {
		return nil
	}
	return exists(ctx, tx, "Switch on video calls in this squad's settings first.", `SELECT allow_video FROM study_squads WHERE id = $1`, squad)
}

func exists(ctx context.Context, tx pgx.Tx, otherwise, sql string, args ...any) error {
	var yes bool
	if err := tx.QueryRow(ctx, sql, args...).Scan(&yes); err != nil {
		return fmt.Errorf("check a session: %w", err)
	}
	if !yes {
		return invalid(otherwise)
	}
	return nil
}

// leads is the learner who guides the talk: the one named, or whoever in the squad has done it least, and longest ago.
func leads(ctx context.Context, tx pgx.Tx, squad int64, named *int64) (*int64, error) {
	if named != nil {
		return named, exists(ctx, tx, "Choose somebody who is in the squad to lead the talk.",
			`SELECT EXISTS (SELECT 1 FROM study_squad_standing_members WHERE squad_id = $1 AND user_id = $2)`, squad, *named)
	}
	var id int64
	err := tx.QueryRow(ctx, `
		SELECT m.user_id FROM study_squad_standing_members m
		  LEFT JOIN study_squad_sessions e ON e.squad_id = m.squad_id AND e.facilitator_id = m.user_id AND e.status <> 'cancelled'
		 WHERE m.squad_id = $1 GROUP BY m.user_id, m.sort_order
		 ORDER BY count(e.id), max(e.starts_at) NULLS FIRST, m.sort_order, m.user_id LIMIT 1`, squad).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, conflict("Nobody is in this squad today.")
	}
	if err != nil {
		return nil, fmt.Errorf("choose who leads the talk: %w", err)
	}
	return &id, nil
}

// clashes refuses a time at which learners of the squad have another squad's session or a live class.
func clashes(ctx context.Context, tx pgx.Tx, squad, session int64, t times) error {
	if t.Anyway {
		return nil
	}
	var busy int
	if err := tx.QueryRow(ctx, `
		SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = $1 AND (
		  EXISTS (SELECT 1 FROM study_squad_sessions e JOIN study_squad_standing_members o ON o.squad_id = e.squad_id AND o.user_id = m.user_id
		           WHERE e.id <> $2 AND e.status = 'planned' AND e.starts_at < $4 AND e.ends_at > $3)
		  OR EXISTS (SELECT 1 FROM live_sessions_livesession v JOIN lessons_lesson l ON l.id = v.lesson_id
		              JOIN classes_classenrollment n ON n.enrolled_class_id = l.parent_class_id AND n.student_id = m.user_id AND n.status = 'active'
		              WHERE v.status = 'scheduled' AND l.access_mode <> 'draft' AND v.scheduled_start < $4
		                AND v.scheduled_start + make_interval(mins => v.duration_minutes) > $3))`,
		squad, session, t.Starts, t.ends()).Scan(&busy); err != nil {
		return fmt.Errorf("look for clashes: %w", err)
	}
	if busy == 0 {
		return nil
	}
	who := "1 learner has"
	if busy > 1 {
		who = fmt.Sprintf("%d learners have", busy)
	}
	return refused{status: http.StatusConflict, code: "session_clash", why: who + " a class or another session at that time. Choose another time, or plan it anyway: they can answer in writing."}
}

// held is a session its teacher is about to change.
type held struct {
	id        int64
	title     string
	way       string
	respondBy time.Time
}

// changeSession changes a session that is still planned, holding it meanwhile.
func (h *Handler) changeSession(w http.ResponseWriter, r *http.Request, sq squadRef, do func(ctx context.Context, tx pgx.Tx, e held) error) {
	id, ok := pathID(r, "session")
	if !ok {
		notFound(w)
		return
	}
	h.answerSessions(w, r, sq, pgx.BeginFunc(r.Context(), h.store.pool, func(tx pgx.Tx) error {
		e := held{id: id}
		var status string
		err := tx.QueryRow(r.Context(), `SELECT title, way, respond_by, status FROM study_squad_sessions
			WHERE id = $1 AND squad_id = $2 AND starts_at IS NOT NULL FOR UPDATE`, id, sq.id).Scan(&e.title, &e.way, &e.respondBy, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the session: %w", err)
		}
		if status != squadsession.Planned {
			return conflict("This session is over. Plan a new one.")
		}
		return do(r.Context(), tx, e)
	}))
}

// moveSession gives a session another time, and another link or none where the teacher sends one.
func (h *Handler) moveSession(w http.ResponseWriter, r *http.Request) {
	var in times
	sq, ok := h.decodeSession(w, r, &in, "Say when the session is.")
	if !ok {
		return
	}
	h.changeSession(w, r, sq, func(ctx context.Context, tx pgx.Tx, e held) error {
		t, err := in.checked(time.Now())
		if err != nil {
			return err
		}
		if err := h.store.roomFor(ctx, tx, sq.id, t); err != nil {
			return err
		}
		if err := clashes(ctx, tx, sq.id, e.id, t); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_sessions SET starts_at = $2, ends_at = $3, respond_by = $4, way = $5, written_because = '',
			link_set_at = CASE WHEN $6::text = '' THEN NULL WHEN meeting_link = $6::text THEN link_set_at ELSE now() END, meeting_link = $6::text WHERE id = $1`,
			e.id, t.Starts, t.ends(), *t.RespondBy, t.way(), t.Link); err != nil {
			return fmt.Errorf("move a session: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE learner_reminders SET starts_at = $2, send_at = $2::timestamptz - (starts_at - send_at), sent_at = NULL WHERE item = $1`,
			squadsession.ReminderItem(e.id), t.Starts); err != nil {
			return fmt.Errorf("move the session's reminders: %w", err)
		}
		if err := tellSquad(ctx, tx, sq, "A study session has moved", fmt.Sprintf("%s is now on %s.", e.title, clock(t.Starts))); err != nil {
			return err
		}
		return record(ctx, tx, sq, callerOf(r), "Moved a study squad's session", fmt.Sprintf("%s · %s · %s", sq.title, sq.name, clock(t.Starts)))
	})
}

// writtenSession puts a call in writing: the same session, question and project, with a fair time to answer.
func (h *Handler) writtenSession(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason    string     `json:"reason"`
		RespondBy *time.Time `json:"respond_by"`
	}
	sq, ok := h.decodeSession(w, r, &in, "Say why the call can't be held.")
	if !ok {
		return
	}
	h.changeSession(w, r, sq, func(ctx context.Context, tx pgx.Tx, e held) error {
		now, reason := time.Now(), strings.TrimSpace(in.Reason)
		if reason == "" || longer(reason, maxShortText) {
			return invalid(fmt.Sprintf("Say why the call can't be held, in up to %d characters.", maxShortText))
		}
		if why := safety.Check(reason); why != "" {
			return invalid(why)
		}
		if e.way == squadsession.Written {
			return nil
		}
		by := e.respondBy
		if least := now.Add(fairWindow); by.Before(least) {
			by = now.AddDate(0, 0, answerDays)
		}
		if in.RespondBy != nil {
			by = *in.RespondBy
		}
		if by.Before(now.Add(fairWindow)) || by.Before(e.respondBy) || by.After(e.respondBy.AddDate(0, 0, answerDaysMax)) {
			return invalid("Give the squad at least a day to answer in writing, and no less than they had.")
		}
		if _, err := tx.Exec(ctx, `UPDATE study_squad_sessions SET way = 'written', meeting_link = '', link_set_at = NULL, written_because = $2, respond_by = $3
			WHERE id = $1`, e.id, reason, by); err != nil {
			return fmt.Errorf("put a session in writing: %w", err)
		}
		if err := tellSquad(ctx, tx, sq, "A study session is now in writing", fmt.Sprintf("%s: there is no call. Answer its question in your squad by %s. It counts the same.", e.title, clock(by))); err != nil {
			return err
		}
		return record(ctx, tx, sq, callerOf(r), "Put a study squad's session in writing", fmt.Sprintf("%s · %s", sq.title, sq.name))
	})
}

func (h *Handler) cancelSession(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.guided(w, r)
	if !ok {
		return
	}
	h.changeSession(w, r, sq, func(ctx context.Context, tx pgx.Tx, e held) error {
		if _, err := tx.Exec(ctx, `UPDATE study_squad_sessions SET status = 'cancelled' WHERE id = $1`, e.id); err != nil {
			return fmt.Errorf("cancel a session: %w", err)
		}
		if err := tellSquad(ctx, tx, sq, "A study session is cancelled", e.title+" won't be held. Nothing is expected of you for it."); err != nil {
			return err
		}
		return record(ctx, tx, sq, callerOf(r), "Cancelled a study squad's session", fmt.Sprintf("%s · %s", sq.title, sq.name))
	})
}

// closeSession ends a session with what the teacher read of it: what was decided, what is still open and what comes next.
// The summary goes in the squad's room. It marks nobody and settles nobody's understanding.
func (h *Handler) closeSession(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Summary    string `json:"summary"`
		Unresolved string `json:"unresolved"`
		NextAction string `json:"next_action"`
	}
	sq, ok := h.decodeSession(w, r, &in, "Write what the squad decided.")
	if !ok {
		return
	}
	h.changeSession(w, r, sq, func(ctx context.Context, tx pgx.Tx, e held) error {
		summary, unresolved, next := strings.TrimSpace(in.Summary), strings.TrimSpace(in.Unresolved), strings.TrimSpace(in.NextAction)
		switch {
		case summary == "" || longer(summary, maxSessionText):
			return invalid(fmt.Sprintf("Write what the squad decided, in up to %d characters.", maxSessionText))
		case longer(unresolved, maxSessionText):
			return invalid(fmt.Sprintf("Write what is still open in up to %d characters.", maxSessionText))
		case longer(next, maxShortText):
			return invalid(fmt.Sprintf("Write what comes next in up to %d characters.", maxShortText))
		}
		if why := firstProblem(unresolved, next); why != "" {
			return invalid(why)
		}
		tag, err := tx.Exec(ctx, `UPDATE study_squad_sessions SET status = 'closed', closed_at = now(), summary = $2, unresolved = $3, next_action = $4
			WHERE id = $1 AND starts_at <= now()`, e.id, summary, unresolved, next)
		if err != nil {
			return fmt.Errorf("close a session: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return conflict("This session has not started. You can move or cancel it.")
		}
		if _, err := h.store.say(ctx, tx, sq.id, callerOf(r), e.id, summary); err != nil {
			return err
		}
		if err := tellSquad(ctx, tx, sq, "Your study session has a summary", e.title+": read what was decided, and say so if you see it differently."); err != nil {
			return err
		}
		if err := (event{kind: "session_ended"}).write(ctx, tx, sq.id, callerOf(r)); err != nil {
			return err
		}
		return record(ctx, tx, sq, callerOf(r), "Closed a study squad's session", fmt.Sprintf("%s · %s", sq.title, sq.name))
	})
}

// openCall gives the people who guide the squad the link of a call that has not been closed.
func (h *Handler) openCall(w http.ResponseWriter, r *http.Request) {
	sq, ok := h.guided(w, r)
	if !ok {
		return
	}
	id, ok := pathID(r, "session")
	if !ok {
		notFound(w)
		return
	}
	var link string
	err := h.store.pool.QueryRow(r.Context(), `SELECT meeting_link FROM study_squad_sessions WHERE id = $1 AND squad_id = $2 AND status = 'planned'`, id, sq.id).Scan(&link)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		notFound(w)
	case err != nil:
		fail(w, "open a squad's call", err)
	case link == "":
		h.done(w, conflict("This session is in writing, so it has no call. Its answers are in the squad's chat."))
	default:
		giveLink(w, link)
	}
}

func giveLink(w http.ResponseWriter, link string) {
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"link": link})
}

// joinCall gives a learner the link of their squad's call while it is open. Who may have it is asked every time.
func (h *Handler) joinCall(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "session")
	if !ok {
		notFound(w)
		return
	}
	ctx, me := r.Context(), callerOf(r)
	var e squadsession.Session
	var link string
	err := pgx.BeginFunc(ctx, h.store.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT e.starts_at, e.ends_at, e.way, e.status, e.meeting_link FROM study_squad_sessions e
			  JOIN study_squads s ON s.id = e.squad_id JOIN study_squad_standing_members m ON m.squad_id = s.id AND m.user_id = $3
			 WHERE e.id = $1 AND s.slug = $2 AND e.starts_at IS NOT NULL FOR SHARE OF e`, id, chi.URLParam(r, "slug"), me).Scan(&e.Starts, &e.Ends, &e.Way, &e.Status, &link)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the call: %w", err)
		}
		switch {
		case e.Status != squadsession.Planned:
			return conflict("This session is over. Read what was decided in your squad's chat.")
		case e.Way == squadsession.Written:
			return conflict("There is no call for this session. Answer its question in your squad's chat.")
		case !e.CallOpen(time.Now()):
			return conflict("The call opens 10 minutes before it starts and closes when it ends. You can answer its question in your squad's chat.")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO study_squad_session_links (session_id, user_id) VALUES ($1, $2)
			ON CONFLICT (session_id, user_id) DO UPDATE SET opened_at = now()`, id, me); err != nil {
			return fmt.Errorf("keep who was given the link: %w", err)
		}
		return nil
	})
	if err != nil {
		h.done(w, err)
		return
	}
	giveLink(w, link)
}

func clock(t time.Time) string { return t.In(schoolday.Zone).Format("Monday 2 January at 3:04 PM") }

// tellSquad tells every learner in the squad today. It never carries a link to a call.
func tellSquad(ctx context.Context, tx pgx.Tx, sq squadRef, title, body string) error {
	members, err := standingMembers(ctx, tx, sq.id)
	if err != nil {
		return err
	}
	q := dbgen.New(tx)
	for _, m := range members {
		if err := inbox.Notify(ctx, q, m, inbox.Note{Kind: squadchat.NoticeKind, Title: title, Body: body, Link: "/learn/squads/" + sq.slug}); err != nil {
			return err
		}
	}
	return nil
}
