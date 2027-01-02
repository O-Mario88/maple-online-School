package classsquads

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

const fromClass = "/api/v1/class-squads/from-class/"

// endedClass is a live class of the world's class on its topic that ended an hour ago, with these learners in its room
// and these questions put to it.
func (m makingWorld) endedClass(title string, came []int64, questions ...string) int64 {
	m.t.Helper()
	ctx := context.Background()
	var lesson, session int64
	if err := m.w.Pool.QueryRow(ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id, topic_id)
		VALUES ($1, 'published', now() - interval '2 hours', now(), $2, $3) RETURNING id`, title, m.class, m.topic).Scan(&lesson); err != nil {
		m.t.Fatal(err)
	}
	if err := m.w.Pool.QueryRow(ctx, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id, ended_at)
		VALUES ('', 'custom', now() - interval '2 hours', 60, 100, 0, 'completed', 'pending', $1, now() - interval '1 hour') RETURNING id`, lesson).Scan(&session); err != nil {
		m.t.Fatal(err)
	}
	m.t.Cleanup(func() {
		ctx := context.Background()
		_, _ = m.w.Pool.Exec(ctx, `DELETE FROM study_squads WHERE class_id = $1`, m.class)
		_, _ = m.w.Pool.Exec(ctx, `DELETE FROM live_sessions_livesession WHERE id = $1`, session)
		_, _ = m.w.Pool.Exec(ctx, `DELETE FROM lessons_lesson WHERE id = $1`, lesson)
	})
	for _, learner := range came {
		if _, err := m.w.Pool.Exec(ctx, `INSERT INTO live_class_register (session_id, student_id, joined_at) VALUES ($1, $2, now() - interval '2 hours')`, session, learner); err != nil {
			m.t.Fatal(err)
		}
	}
	for _, q := range questions {
		if _, err := m.w.Pool.Exec(ctx, `INSERT INTO live_class_questions (session_id, kind, question, opened_at, closed_at, written_by)
			VALUES ($1, 'compare', $2, now(), now(), $3)`, session, q, m.teacher); err != nil {
			m.t.Fatal(err)
		}
	}
	return session
}

// waiting is the class's live class as the teacher's Study Squads page offers it, nil when it doesn't.
func (m makingWorld) waiting(staff, session int64) map[string]any {
	m.t.Helper()
	code, out := m.w.Call(staff, http.MethodGet, fromClass, nil)
	if code != http.StatusOK {
		m.t.Fatalf("the classes waiting = %d %v", code, out)
	}
	return byID(out["classes"], "session_id", session)
}

// Edwin, 31 December 2026: "I want automatic study squad created from live class attendees and the thread from chat
// transfered to squad platform as the main subject of discussion." Approved as drawn on 2 January 2027.
func TestTheLearnersOfALiveClassBecomeASquadOnItsLesson(t *testing.T) {
	m := newMakingWorld(t)
	session := m.endedClass("Percentages in the market", []int64{m.amina, m.joel, m.ruth}, "Why do we divide by the cost price?", "What is 15% of UGX 40,000?")
	if _, err := m.w.Pool.Exec(t.Context(), `UPDATE live_class_register SET status = 'absent', set_at = now() WHERE session_id = $1 AND student_id = $2`, session, m.ruth); err != nil {
		t.Fatal(err)
	}

	offer := m.waiting(m.teacher, session)
	if offer == nil || offer["title"] != "Percentages in the market" || offer["came"] != 2.0 {
		t.Fatalf("the class waiting = %v, want the two who came and not the one marked absent", offer)
	}
	groups, _ := offer["groups"].([]any)
	questions, _ := offer["questions"].([]any)
	if len(groups) != 1 || len(questions) != 2 || questions[0] != "Why do we divide by the cost price?" {
		t.Errorf("the squads ready = %v with %v, want one squad and both questions in order", groups, questions)
	}
	if other := m.waiting(m.head, session); other != nil {
		t.Errorf("somebody who doesn't teach the class is offered it: %v", other)
	}

	open := func(staff int64, groups ...[]int64) (int, map[string]any) {
		return m.w.Call(staff, http.MethodPost, fmt.Sprintf("%s%d/", fromClass, session), map[string]any{"topic_id": m.topic, "groups": groups})
	}
	if code, out := open(m.head, []int64{m.amina, m.joel}); code != http.StatusNotFound {
		t.Errorf("somebody else opens them = %d %v, want 404", code, out)
	}
	if code, out := open(m.teacher, []int64{m.amina, m.ruth}); code != http.StatusBadRequest {
		t.Errorf("a learner who did not come = %d %v, want 400", code, out)
	}
	if code, out := open(m.teacher, []int64{m.amina, m.joel}, []int64{m.joel, m.amina}); code != http.StatusBadRequest {
		t.Errorf("a learner in two squads = %d %v, want 400", code, out)
	}
	code, out := open(m.teacher, []int64{m.amina, m.joel})
	made, _ := out["squad_ids"].([]any)
	if code != http.StatusCreated || len(made) != 1 {
		t.Fatalf("the teacher opens them = %d %v", code, out)
	}

	var name, chat string
	var members, posts, fromStaff int
	if err := m.w.Pool.QueryRow(t.Context(), `SELECT s.name, s.chat, (SELECT count(*) FROM study_squad_standing_members x WHERE x.squad_id = s.id),
		(SELECT count(*) FROM study_squad_messages g WHERE g.squad_id = s.id), (SELECT count(*) FROM study_squad_messages g WHERE g.squad_id = s.id AND g.from_staff AND g.kind = 'question')
		FROM study_squads s WHERE s.id = $1 AND s.session_id = $2`, int64(made[0].(float64)), session).Scan(&name, &chat, &members, &posts, &fromStaff); err != nil {
		t.Fatal(err)
	}
	if name != "Percentages in the market" || chat != "open" || members != 2 || posts != 2 || fromStaff != 2 {
		t.Errorf("the squad = %q, chat %s, %d members, %d messages of which %d the teacher's questions", name, chat, members, posts, fromStaff)
	}
	if n := m.w.Notes(m.amina, "study"); n != 1 {
		t.Errorf("a learner was told %d times, want once", n)
	}
	if again := m.waiting(m.teacher, session); again != nil {
		t.Errorf("a class whose squads are open still waits: %v", again)
	}
	if code, out := open(m.teacher, []int64{m.amina, m.joel}); code != http.StatusConflict {
		t.Errorf("opened twice = %d %v, want 409", code, out)
	}

	// The learner's page says which class the squad came from.
	code, page := m.w.Call(m.amina, http.MethodGet, "/api/v1/learner/squads/", nil)
	if code != http.StatusOK {
		t.Fatalf("the learner's squads = %d %v", code, page)
	}
	squads, _ := page["squads"].([]any)
	var from map[string]any
	for _, one := range squads {
		if s, _ := one.(map[string]any); s != nil && s["name"] == name {
			from, _ = s["from_class"].(map[string]any)
		}
	}
	if from == nil || from["title"] != "Percentages in the market" || from["question"] != "Why do we divide by the cost price?" || from["lesson_id"] != nil {
		t.Errorf("the squad's main discussion = %v, want the lesson and its first question, and nothing to watch yet", from)
	}
}

// A squad holds at most twelve, so a big class makes several of nearly the same size, each with a name of its own; and a
// class only one learner came to makes none.
func TestABigLiveClassIsSharedOutEvenly(t *testing.T) {
	m := newMakingWorld(t)
	came := []int64{m.amina, m.joel, m.ruth}
	for range 10 {
		learner := m.w.Person("student", "student", m.school)
		m.w.Enrol(m.class, learner)
		came = append(came, learner)
	}
	session := m.endedClass("Percentages in the market", came)
	alone := m.endedClass("Nobody came", []int64{m.amina})

	offer := m.waiting(m.teacher, session)
	groups, _ := offer["groups"].([]any)
	if len(groups) != 2 || len(groups[0].([]any)) != 7 || len(groups[1].([]any)) != 6 {
		t.Fatalf("thirteen learners are shared as %v, want 7 and 6", groups)
	}
	if quiet := m.waiting(m.teacher, alone); quiet != nil {
		t.Errorf("a class of one is offered: %v", quiet)
	}
	code, out := m.w.Call(m.teacher, http.MethodPost, fmt.Sprintf("%s%d/", fromClass, session), map[string]any{"groups": [][]int64{came[:7], came[7:]}})
	if code != http.StatusCreated {
		t.Fatalf("open both = %d %v", code, out)
	}
	var names int
	if err := m.w.Pool.QueryRow(t.Context(), `SELECT count(*) FROM study_squads WHERE session_id = $1
		AND name IN ('Percentages in the market, squad 1', 'Percentages in the market, squad 2')`, session).Scan(&names); err != nil {
		t.Fatal(err)
	}
	if names != 2 {
		t.Errorf("%d of the two squads have their names", names)
	}
}
