package mastery

// The parent's Fees & learning progress page (Edwin, 18 Dec 2026) shows what their child did with the term the
// fees pay for, from the child's records: the live classes held for them and those they came to, the skills they
// have mastered (in a past term: came to master in it), the marked work they passed, the books they finished, and
// the subject whose mark rose most this term with a topic to ask them about. Figures the records don't hold are left out, never made up.

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const pathParentTermProgress = "/api/v1/parent/children/{id}/term-progress/"

var errNoTerm = errors.New("no such term")

type termRef struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Start string `json:"start"`
	End   string `json:"end"`
}

type termHighlight struct {
	Subject string  `json:"subject"`
	FromPct float64 `json:"from_pct"`
	ToPct   float64 `json:"to_pct"`
}

type termProgress struct {
	ChildID           int64          `json:"child_id"`
	ChildName         string         `json:"child_name"`
	ChildFullName     string         `json:"child_full_name"`
	Level             string         `json:"level"`
	Term              termRef        `json:"term"`
	Terms             []termRef      `json:"terms"`
	LiveAttended      int            `json:"live_attended"`
	LiveHeld          int            `json:"live_held"`
	SkillsMastered    int            `json:"skills_mastered"`
	AssignmentsPassed int            `json:"assignments_passed"`
	AssignmentsMarked int            `json:"assignments_marked"`
	BooksRead         int            `json:"books_read"`
	Highlight         *termHighlight `json:"highlight"`
	HomePrompt        string         `json:"home_prompt"`
}

func (h *Handler) parentTermProgress(w http.ResponseWriter, r *http.Request) {
	parent := h.userFrom(r.Context())
	childID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || childID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid child ID.")
		return
	}
	if !h.isVerifiedGuardian(r.Context(), parent, childID) {
		h.auditAccess(r.Context(), parent, "parent_view_term_progress", &childID, r.URL.Path, "denied")
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Verified guardian relationship required to view this child's term.")
		return
	}
	h.auditAccess(r.Context(), parent, "parent_view_term_progress", &childID, r.URL.Path, "allowed")
	var term int64
	if raw := r.URL.Query().Get("term"); raw != "" {
		if term, err = strconv.ParseInt(raw, 10, 64); err != nil || term <= 0 {
			httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid term.")
			return
		}
	}
	p, err := h.termProgressOf(r.Context(), childID, term, time.Now())
	switch {
	case errors.Is(err, errNoClass):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Your child isn't in a class yet.")
	case errors.Is(err, errNoTerm):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That term isn't one of your child's school's.")
	case err != nil:
		slog.Error("term progress failed", "child", childID, "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "internal_error", "Could not read your child's term.")
	default:
		httpx.WriteJSON(w, http.StatusOK, p)
	}
}

// termProgressOf is the child's figures for a term of their school (0: the one under way).
func (h *Handler) termProgressOf(ctx context.Context, child, term int64, now time.Time) (termProgress, error) {
	class, err := h.learnerClass(ctx, child, 0)
	if err != nil {
		return termProgress{}, err
	}
	if class.ID == 0 { // only a school has terms
		return termProgress{}, errNoClass
	}
	p := termProgress{ChildID: child, ChildName: class.firstName(), ChildFullName: class.Person, Level: class.Level}
	if p.Terms, p.Term, err = h.schoolTerms(ctx, class.ID, term); err != nil {
		return p, err
	}
	since, until, err := termWindow(p.Term, now)
	if err != nil {
		return p, err
	}
	eng, err := h.engagementOf(ctx, child, 0, 0, since, until)
	if err != nil {
		return p, err
	}
	pol := h.activePolicy(ctx)
	ev, err := h.evidenceOf(ctx, child, 0, since, until, pol)
	if err != nil {
		return p, err
	}
	p.LiveAttended, p.LiveHeld, p.BooksRead, p.AssignmentsPassed = eng.LiveAttended, eng.LiveHeld, eng.Books, ev.AssignmentsPassed
	if p.AssignmentsMarked, err = h.markedIn(ctx, child, since, until); err != nil {
		return p, err
	}
	if p.SkillsMastered, err = h.termMastered(ctx, child, since, until, until.Equal(now)); err != nil {
		return p, err
	}
	var subject int64
	if p.Highlight, subject, err = h.termHighlight(ctx, child, p.Term.ID); err != nil {
		return p, err
	}
	if p.Highlight != nil {
		topic, err := h.latestPassedTopic(ctx, child, subject, since, until, pol.AssignmentMasteryThreshold)
		if err != nil {
			return p, err
		}
		if topic != "" {
			p.HomePrompt = fmt.Sprintf("Ask %s to walk you through %s.", p.ChildName, topic)
		}
	}
	return p, nil
}

// schoolTerms are the terms of the class's school, newest first, and the one asked for (0: the one under way, else
// the latest).
func (h *Handler) schoolTerms(ctx context.Context, class, want int64) ([]termRef, termRef, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT t.id, t.name, t.start_date::text, t.end_date::text, t.is_active
		FROM scheduling_academicterm t JOIN classes_class c ON c.institution_id = t.institution_id
		WHERE c.id = $1 ORDER BY t.start_date DESC, t.id DESC`, class)
	if err != nil {
		return nil, termRef{}, fmt.Errorf("school terms: %w", err)
	}
	defer rows.Close()
	var terms []termRef
	picked, active := -1, -1
	for rows.Next() {
		var t termRef
		var on bool
		if err := rows.Scan(&t.ID, &t.Name, &t.Start, &t.End, &on); err != nil {
			return nil, termRef{}, fmt.Errorf("school term: %w", err)
		}
		if t.ID == want {
			picked = len(terms)
		}
		if on && active < 0 {
			active = len(terms)
		}
		terms = append(terms, t)
	}
	if err := rows.Err(); err != nil {
		return nil, termRef{}, fmt.Errorf("school terms: %w", err)
	}
	switch {
	case len(terms) == 0, want != 0 && picked < 0:
		return terms, termRef{}, errNoTerm
	case picked >= 0:
		return terms, terms[picked], nil
	case active >= 0:
		return terms, terms[active], nil
	}
	return terms, terms[0], nil
}

// termWindow is from the term's first day to the end of its last, or to now while it is under way.
func termWindow(t termRef, now time.Time) (time.Time, time.Time, error) {
	start, err := time.Parse(time.DateOnly, t.Start)
	if err != nil {
		return start, start, fmt.Errorf("term start %q: %w", t.Start, err)
	}
	end, err := time.Parse(time.DateOnly, t.End)
	if err != nil {
		return start, end, fmt.Errorf("term end %q: %w", t.End, err)
	}
	until := end.AddDate(0, 0, 1)
	if now.Before(until) {
		until = now
	}
	return start, until, nil
}

// masteredNow is how many key skills the child's Skill Tree shows mastered: the learning outcomes a teacher last
// assessed at Demonstrating, and on a topic with no outcomes the skills the engine reads as mastered.
func (h *Handler) masteredNow(ctx context.Context, child int64, states []skillState) (int, error) {
	topics := make([]int64, 0, len(states))
	for _, s := range states {
		if s.Status == "mastered" {
			topic, _ := strconv.ParseInt(s.Skill.TopicID, 10, 64)
			topics = append(topics, topic)
		}
	}
	var n int
	err := h.pool.QueryRow(ctx, `
		WITH latest AS (
		    SELECT DISTINCT ON (competency_id) competency_id, level FROM competency_evidence
		    WHERE learner_id = $1 AND superseded_at IS NULL ORDER BY competency_id, recorded_at DESC, id DESC
		)
		SELECT (SELECT count(*) FROM latest WHERE level = 'demonstrating')
		     + (SELECT count(*) FROM unnest($2::bigint[]) AS t(id)
		        WHERE NOT EXISTS (SELECT 1 FROM curriculum_topiccompetency c WHERE c.topic_id = t.id))`,
		child, topics).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("key skills mastered: %w", err)
	}
	return n, nil
}

// termMastered counts key skills. While the term is under way they are the ones the child's Skill Tree shows mastered,
// and for an earlier term the ones they came to master in it, which the monthly report names.
func (h *Handler) termMastered(ctx context.Context, child int64, since, until time.Time, underWay bool) (int, error) {
	states, err := h.skillStates(ctx, child)
	if err != nil {
		return 0, err
	}
	if underWay {
		return h.masteredNow(ctx, child, states)
	}
	came, err := h.newlyMastered(ctx, child, states, since, until)
	return len(came), err
}

// markedIn is how many pieces of the child's work were marked in the window.
func (h *Handler) markedIn(ctx context.Context, child int64, since, until time.Time) (int, error) {
	var marked int
	if err := h.pool.QueryRow(ctx, `
		SELECT count(DISTINCT a.id) FROM assessments_submission s
		JOIN assessments_assessment a ON a.id = s.assessment_id
		JOIN grading_graderecord g ON g.submission_id = s.id
		WHERE s.student_id = $1 AND g.graded_at BETWEEN $2 AND $3 AND a.max_score > 0`, child, since, until).Scan(&marked); err != nil {
		return 0, fmt.Errorf("work marked: %w", err)
	}
	return marked, nil
}

// termHighlight is the subject whose term mark rose most (of equal rises, the higher mark), from its first mark this
// term to its mark now; nil when none rose. A mark's subject is its own, else its class's.
func (h *Handler) termHighlight(ctx context.Context, child, term int64) (*termHighlight, int64, error) {
	var hl termHighlight
	var subject int64
	err := h.pool.QueryRow(ctx, `
		WITH marks AS (
		  SELECT s.id, s.name, g.total_score::float8 AS now_pct,
		         (SELECT x.total_score FROM grading_subjectgrade_history x
		          WHERE x.subjectgrade_id = g.id AND x.corrected_at IS NULL ORDER BY x.recorded_at, x.id LIMIT 1)::float8 AS first_pct
		  FROM grading_subjectgrade g
		  JOIN classes_class c ON c.id = g.assigned_class_id
		  LEFT JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		  JOIN curriculum_subject s ON s.id = coalesce(g.subject_id, i.subject_id)
		  WHERE g.student_id = $1 AND g.term_id = $2 AND g.total_score IS NOT NULL)
		SELECT id, name, first_pct, now_pct FROM marks
		WHERE first_pct IS NOT NULL AND now_pct > first_pct
		ORDER BY now_pct - first_pct DESC, now_pct DESC, name LIMIT 1`, child, term).Scan(&subject, &hl.Subject, &hl.FromPct, &hl.ToPct)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, nil
	}
	if err != nil {
		return nil, 0, fmt.Errorf("term marks: %w", err)
	}
	return &hl, subject, nil
}

// latestPassedTopic is the topic of the child's latest work in the subject marked at or above the pass mark.
func (h *Handler) latestPassedTopic(ctx context.Context, child, subject int64, since, until time.Time, passPct float64) (string, error) {
	var topic string
	err := h.pool.QueryRow(ctx, `
		SELECT t.name FROM assessments_submission s
		JOIN assessments_assessment a ON a.id = s.assessment_id
		JOIN grading_graderecord g ON g.submission_id = s.id
		JOIN curriculum_topic t ON t.id = a.topic_id
		WHERE s.student_id = $1 AND t.subject_id = $2 AND g.graded_at BETWEEN $3 AND $4
		  AND a.max_score > 0 AND g.score * 100.0 / a.max_score >= $5
		ORDER BY g.graded_at DESC, g.id DESC LIMIT 1`, child, subject, since, until, passPct).Scan(&topic)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("latest passed work: %w", err)
	}
	return topic, nil
}
