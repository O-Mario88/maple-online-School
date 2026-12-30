package schoolreportcards

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/yearend"
)

type termJSON struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Start string `json:"start"`
	End   string `json:"end"`
	// Year is the academic year the school put the term in.
	Year   int  `json:"year"`
	Active bool `json:"active"`
}

type classJSON struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Grade   string `json:"grade"`
	Section string `json:"section"`
}

type subjectJSON struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Learner statuses, as the design's Status column shows them.
const (
	statusSubmitted   = "submitted"
	statusPending     = "pending"
	statusNeedsReview = "needs_review"
)

type learnerJSON struct {
	ID        int64    `json:"id"`
	Name      string   `json:"name"`
	Admission string   `json:"admission"`
	Mark      *float64 `json:"mark"`
	Grade     string   `json:"grade"`
	Status    string   `json:"status"`
	Comment   string   `json:"comment"`
	Moderated bool     `json:"moderated"`
	// Published is whether the learner's card for the term is published, which locks their marks.
	Published bool `json:"published"`
	// Proposed is the mark the term's own marked work gives, for the teacher to confirm or change; nil with no work.
	Proposed *yearend.Proposal `json:"proposed"`
}

type countsJSON struct {
	Learners    int `json:"learners"`
	Subjects    int `json:"subjects"`
	Submitted   int `json:"submitted"`
	Pending     int `json:"pending"`
	NeedsReview int `json:"needs_review"`
	Published   int `json:"published"`
	// Signed counts the published cards signed into the Maple Learning Passport.
	Signed int `json:"signed"`
}

type pageJSON struct {
	Terms    []termJSON    `json:"terms"`
	Term     *termJSON     `json:"term"`
	Classes  []classJSON   `json:"classes"`
	Class    *classJSON    `json:"class"`
	Subjects []subjectJSON `json:"subjects"`
	Subject  *subjectJSON  `json:"subject"`
	Learners []learnerJSON `json:"learners"`
	Counts   countsJSON    `json:"counts"`
	// Signoffs are the steps signed so far, in order.
	Signoffs []signedJSON   `json:"signoffs"`
	Activity []activityJSON `json:"activity"`
	// CanMark is whether the viewer may enter the subject's marks.
	CanMark bool `json:"can_mark"`
	// CanCorrect is whether the viewer may correct a mark on a published card.
	CanCorrect bool `json:"can_correct"`
}

// page is GET /: the class's learners and their marks in a subject this term, with the pickers' choices.
func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "page", err)
		return
	}
	out := pageJSON{Terms: []termJSON{}, Classes: []classJSON{}, Subjects: []subjectJSON{}, Learners: []learnerJSON{},
		Signoffs: []signedJSON{}, Activity: []activityJSON{}}
	err = h.read(r.Context(), func(tx pgx.Tx) error {
		return v.fill(r.Context(), tx, &out, queryID(r, "term"), queryID(r, "class"), queryID(r, "subject"))
	})
	if err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (v viewer) fill(ctx context.Context, tx pgx.Tx, out *pageJSON, termID, classID, subjectID int64) error {
	var err error
	if out.Terms, err = terms(ctx, tx, v.school); err != nil {
		return err
	}
	out.Term = pickTerm(out.Terms, termID)
	if out.Term == nil {
		return nil
	}
	if out.Classes, err = v.classes(ctx, tx, out.Term.ID); err != nil {
		return err
	}
	if out.Class, err = pickClass(ctx, tx, out.Classes, classID, out.Term.ID); err != nil || out.Class == nil {
		return err
	}
	role, err := v.in(ctx, tx, out.Class.ID, out.Term.ID)
	if err != nil {
		return err
	}
	if out.Subjects, err = subjects(ctx, tx, out.Class.ID, out.Term.ID); err != nil {
		return err
	}
	done, err := signedSteps(ctx, tx, out.Class.ID, out.Term.ID)
	if err != nil {
		return err
	}
	for _, s := range steps {
		if done[s] != nil {
			out.Signoffs = append(out.Signoffs, *done[s])
		}
	}
	if out.Activity, err = activity(ctx, tx, out.Class, out.Term.ID, out.Subjects); err != nil {
		return err
	}
	out.Counts.Subjects = len(out.Subjects)
	if out.Subject, err = pickSubject(ctx, tx, out.Subjects, subjectID, out.Class.ID, out.Term.ID); err != nil {
		return err
	}
	if out.Subject == nil {
		return nil
	}
	out.CanMark, out.CanCorrect = role.marks(out.Subject.ID), v.is(approvers)
	graded, err := scaleFor(ctx, tx, out.Class.ID)
	if err != nil {
		return err
	}
	if out.Learners, err = learners(ctx, tx, out.Class.ID, out.Term.ID, out.Subject.ID, graded); err != nil {
		return err
	}
	proposed, err := yearend.TermProposals(ctx, tx, yearend.TermScope{School: v.school, Class: out.Class.ID, Term: out.Term.ID, Subject: out.Subject.ID})
	if err != nil {
		return err
	}
	out.Counts.Learners = len(out.Learners)
	for i, l := range out.Learners {
		if p, ok := proposed[l.ID]; ok {
			out.Learners[i].Proposed = &p
		}
		switch l.Status {
		case statusSubmitted:
			out.Counts.Submitted++
		case statusPending:
			out.Counts.Pending++
		case statusNeedsReview:
			out.Counts.NeedsReview++
		}
	}
	return published(ctx, tx, out)
}

// published marks each learner whose card for the term is published and counts the cards, and those signed.
func published(ctx context.Context, tx pgx.Tx, out *pageJSON) error {
	rows, err := tx.Query(ctx, `SELECT rc.student_id, COALESCE(rc.passport, '') <> '' FROM grading_reportcard rc
		JOIN `+members+` e ON e.student_id = rc.student_id
		WHERE rc.term_id = $2 AND rc.is_published`, out.Class.ID, out.Term.ID)
	if err != nil {
		return fmt.Errorf("the published cards: %w", err)
	}
	cards := map[int64]bool{}
	for rows.Next() {
		var student int64
		var signed bool
		if err := rows.Scan(&student, &signed); err != nil {
			rows.Close()
			return fmt.Errorf("a published card: %w", err)
		}
		cards[student] = true
		out.Counts.Published++
		if signed {
			out.Counts.Signed++
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("the published cards: %w", err)
	}
	for i := range out.Learners {
		out.Learners[i].Published = cards[out.Learners[i].ID]
	}
	return nil
}

func terms(ctx context.Context, tx pgx.Tx, school int64) ([]termJSON, error) {
	rows, err := tx.Query(ctx, `SELECT t.id, t.name, t.start_date::text, t.end_date::text, `+TermYear+`, t.is_active FROM scheduling_academicterm t
		WHERE t.institution_id = $1 ORDER BY t.start_date DESC, t.id DESC`, school)
	if err != nil {
		return nil, fmt.Errorf("the terms: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (termJSON, error) {
		var t termJSON
		return t, row.Scan(&t.ID, &t.Name, &t.Start, &t.End, &t.Year, &t.Active)
	})
}

// pickTerm is the term asked for, else the active one, else the latest.
func pickTerm(all []termJSON, id int64) *termJSON {
	var active *termJSON
	for i, t := range all {
		if t.ID == id {
			return &all[i]
		}
		if t.Active && active == nil {
			active = &all[i]
		}
	}
	if active != nil {
		return active
	}
	if len(all) > 0 {
		return &all[0]
	}
	return nil
}

// classes are the school's classes for a leader, and for a teacher the classes they lead or teach this term.
func (v viewer) classes(ctx context.Context, tx pgx.Tx, term int64) ([]classJSON, error) {
	rows, err := tx.Query(ctx, `SELECT c.id, c.title, coalesce(cl.name, ''),
		  CASE WHEN el.name ILIKE 'primary%' THEN 'Primary' WHEN el.name IS NULL THEN '' ELSE 'Secondary' END
		FROM classes_class c
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE c.institution_id = $1 AND ($2 OR c.teacher_id = $3 OR EXISTS (SELECT 1 FROM scheduling_timetableslot t
		  WHERE t.assigned_class_id = c.id AND t.term_id = $4 AND t.teacher_id = $3 AND t.is_active))
		ORDER BY c.title, c.id`, v.school, v.leader, v.id, term)
	if err != nil {
		return nil, fmt.Errorf("the classes: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (classJSON, error) {
		var c classJSON
		return c, row.Scan(&c.ID, &c.Name, &c.Grade, &c.Section)
	})
}

// pickClass is the class asked for, else the one with the most marks this term, else the most lessons, else the
// first. A class the viewer can't see is refused.
func pickClass(ctx context.Context, tx pgx.Tx, all []classJSON, id, term int64) (*classJSON, error) {
	if len(all) == 0 {
		if id != 0 {
			return nil, errNoClass
		}
		return nil, nil
	}
	ids := make([]int64, len(all))
	for i, c := range all {
		if c.ID == id {
			return &all[i], nil
		}
		ids[i] = c.ID
	}
	if id != 0 {
		return nil, errNoClass
	}
	var best int64
	if err := tx.QueryRow(ctx, `SELECT c FROM unnest($1::bigint[]) WITH ORDINALITY AS u(c, n)
		ORDER BY (SELECT count(*) FROM grading_subjectgrade g WHERE g.assigned_class_id = c AND g.term_id = $2) DESC,
		  (SELECT count(*) FROM scheduling_timetableslot t WHERE t.assigned_class_id = c AND t.term_id = $2 AND t.is_active) DESC, n
		LIMIT 1`, ids, term).Scan(&best); err != nil {
		return nil, fmt.Errorf("the busiest class: %w", err)
	}
	for i, c := range all {
		if c.ID == best {
			return &all[i], nil
		}
	}
	return &all[0], nil
}

// pickSubject is the subject asked for, else the one with the most marks in the class this term, else the first.
func pickSubject(ctx context.Context, tx pgx.Tx, all []subjectJSON, id, class, term int64) (*subjectJSON, error) {
	if len(all) == 0 {
		return nil, nil
	}
	ids := make([]int64, len(all))
	for i, s := range all {
		if s.ID == id {
			return &all[i], nil
		}
		ids[i] = s.ID
	}
	var best int64
	if err := tx.QueryRow(ctx, `SELECT s FROM unnest($1::bigint[]) WITH ORDINALITY AS u(s, n)
		ORDER BY (SELECT count(*) FROM grading_subjectgrade g WHERE g.assigned_class_id = $2 AND g.term_id = $3 AND g.subject_id = s) DESC, n
		LIMIT 1`, ids, class, term).Scan(&best); err != nil {
		return nil, fmt.Errorf("the most marked subject: %w", err)
	}
	for i, s := range all {
		if s.ID == best {
			return &all[i], nil
		}
	}
	return &all[0], nil
}

// subjects are those taught to the class this term on its timetable, already marked, or the class's own where it is a
// subject's class (so a school that keeps no timetable can still enter its marks), each under the name the
// timetable gives it (Integrated Science is Science where the school calls it that).
func subjects(ctx context.Context, tx pgx.Tx, class, term int64) ([]subjectJSON, error) {
	rows, err := tx.Query(ctx, `SELECT s.id, coalesce((SELECT t.label FROM scheduling_timetableslot t
		    WHERE t.assigned_class_id = $1 AND t.term_id = $2 AND t.subject_id = s.id AND t.label <> '' AND t.is_active
		    GROUP BY t.label ORDER BY count(*) DESC, t.label LIMIT 1), s.name) AS name
		FROM curriculum_subject s
		WHERE s.id IN (SELECT subject_id FROM scheduling_timetableslot WHERE assigned_class_id = $1 AND term_id = $2 AND is_active)
		   OR s.id IN (SELECT subject_id FROM grading_subjectgrade WHERE assigned_class_id = $1 AND term_id = $2)
		   OR s.id = (SELECT i.subject_id FROM classes_class c JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id WHERE c.id = $1)
		ORDER BY 2, 1`, class, term)
	if err != nil {
		return nil, fmt.Errorf("the class's subjects: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (subjectJSON, error) {
		var s subjectJSON
		return s, row.Scan(&s.ID, &s.Name)
	})
}

// isPrimary is whether the class is at a primary level, where Maple's primary scale grades a school without its own.
func isPrimary(ctx context.Context, tx pgx.Tx, class int64) (bool, error) {
	var primary bool
	err := tx.QueryRow(ctx, `SELECT coalesce(el.name ILIKE 'primary%', false) FROM classes_class c
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE c.id = $1`, class).Scan(&primary)
	if err != nil {
		return false, fmt.Errorf("the class's level: %w", err)
	}
	return primary, nil
}

// learners are the class's learners, by admission number, with their mark in the subject this term.
func learners(ctx context.Context, tx pgx.Tx, class, term, subject int64, graded scale) ([]learnerJSON, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name, coalesce(sp.student_id_number, ''), g.total_score::float8,
		  coalesce(g.teacher_remarks, ''), EXISTS (SELECT 1 FROM school_report_moderations m WHERE m.mark_id = g.id)
		FROM `+members+` e
		JOIN accounts_user u ON u.id = e.student_id
		LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
		LEFT JOIN grading_subjectgrade g ON g.student_id = u.id AND g.assigned_class_id = $1 AND g.term_id = $2 AND g.subject_id = $3
		ORDER BY nullif(sp.student_id_number, '') NULLS LAST, u.full_name, u.id`, class, term, subject)
	if err != nil {
		return nil, fmt.Errorf("the class's learners: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (learnerJSON, error) {
		var l learnerJSON
		if err := row.Scan(&l.ID, &l.Name, &l.Admission, &l.Mark, &l.Comment, &l.Moderated); err != nil {
			return l, err
		}
		l.Status = statusOf(l.Mark, l.Moderated, graded.pass)
		if l.Mark != nil {
			l.Grade = graded.grade(*l.Mark).letter
		}
		return l, nil
	})
}

// statusOf is Pending with no mark, Needs Review below the scale's pass mark until moderated, else Submitted.
func statusOf(mark *float64, moderated bool, pass float64) string {
	switch {
	case mark == nil:
		return statusPending
	case *mark < pass && !moderated:
		return statusNeedsReview
	default:
		return statusSubmitted
	}
}
