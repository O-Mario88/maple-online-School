package schoolreportcards

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// The sign-off steps, in the order the design's Moderation tab shows them.
const (
	stepModeration   = "moderation"
	stepClassTeacher = "class_teacher"
	stepHeadTeacher  = "head_teacher"
)

var steps = []string{stepModeration, stepClassTeacher, stepHeadTeacher}

const maxReason = 500

var (
	errNotModerator  = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the Principal, Deputy Head, Director of Studies and Examinations Officer moderate marks."}
	errNotClassHead  = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the class teacher or a school leader confirms the class's marks."}
	errNotApprover   = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the head teacher or deputy gives the final approval."}
	errSigned        = refusal{status: http.StatusConflict, code: "signed_off", detail: "That step is already signed off."}
	errStepFirst     = refusal{status: http.StatusConflict, code: "out_of_order", detail: "Sign off the step before this one first."}
	errSameApprover  = refusal{status: http.StatusConflict, code: "same_approver", detail: "The head teacher's approval must come from someone other than whoever confirmed the class teacher's step."}
	errMarksMissing  = refusal{status: http.StatusConflict, code: "marks_missing", detail: "Every learner needs a mark in every subject before moderation is signed off."}
	errMarksToReview = refusal{status: http.StatusConflict, code: "needs_review", detail: "Moderate the marks below the pass mark before signing off."}
	errNoMark        = refusal{status: http.StatusNotFound, code: "not_found", detail: "That learner has no mark in this subject yet."}
)

type moderationIn struct {
	Term    int64    `json:"term"`
	Class   int64    `json:"class"`
	Subject int64    `json:"subject"`
	Student int64    `json:"student"`
	Mark    *float64 `json:"mark"`
	Reason  string   `json:"reason"`
}

// moderate is POST moderations/: a moderator changes or confirms a learner's mark, with the reason kept.
func (h *Handler) moderate(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "moderate", err)
		return
	}
	var in moderationIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "moderate", invalid("Send the term, class, subject, learner, mark and reason."))
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	switch {
	case !v.is(moderators):
		answer(w, "moderate", errNotModerator)
		return
	case in.Mark == nil || *in.Mark < 0 || *in.Mark > 100:
		answer(w, "moderate", invalid("The moderated mark is out of 100."))
		return
	case in.Reason == "" || len(in.Reason) > maxReason:
		answer(w, "moderate", invalid(fmt.Sprintf("Give the reason, up to %d characters.", maxReason)))
		return
	}
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		return v.moderateIn(r.Context(), tx, in)
	})
	if err != nil {
		answer(w, "moderate", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"student": in.Student, "mark": *in.Mark})
}

func (v viewer) moderateIn(ctx context.Context, tx pgx.Tx, in moderationIn) error {
	var mark int64
	var old float64
	var published bool
	err := tx.QueryRow(ctx, `SELECT g.id, g.total_score::float8,
		  EXISTS (SELECT 1 FROM grading_reportcard WHERE student_id = g.student_id AND term_id = g.term_id AND is_published)
		FROM grading_subjectgrade g WHERE g.student_id = $1 AND g.assigned_class_id = $2 AND g.term_id = $3 AND g.subject_id = $4`,
		in.Student, in.Class, in.Term, in.Subject).Scan(&mark, &old, &published)
	if err == pgx.ErrNoRows {
		return errNoMark
	}
	if err != nil {
		return fmt.Errorf("the mark: %w", err)
	}
	if published {
		return errPublished
	}
	graded, err := scaleFor(ctx, tx, in.Class)
	if err != nil {
		return err
	}
	g := graded.grade(*in.Mark)
	if _, err := tx.Exec(ctx, `UPDATE grading_subjectgrade SET summative_score = $2, total_score = $2, formative_score = 0,
		grade_letter = $3, descriptor = $4 WHERE id = $1`, mark, *in.Mark, g.letter, g.descriptor); err != nil {
		return fmt.Errorf("change the mark: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_report_moderations (mark_id, old_score, new_score, reason, by_id) VALUES ($1, $2, $3, $4, $5)`,
		mark, old, *in.Mark, in.Reason, v.id); err != nil {
		return fmt.Errorf("record the moderation: %w", err)
	}
	return nil
}

type signOffIn struct {
	Term  int64  `json:"term"`
	Class int64  `json:"class"`
	Step  string `json:"step"`
}

// signOff is POST signoffs/: moderation, the class teacher's approval and the head teacher's, each once and in order.
func (h *Handler) signOff(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "sign off", err)
		return
	}
	var in signOffIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "sign off", invalid("Send the term, class and step."))
		return
	}
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		return v.signOffIn(r.Context(), tx, in)
	})
	if err != nil {
		answer(w, "sign off", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"step": in.Step})
}

func (v viewer) signOffIn(ctx context.Context, tx pgx.Tx, in signOffIn) error {
	at := -1
	for i, s := range steps {
		if s == in.Step {
			at = i
		}
	}
	if at < 0 {
		return invalid("The step is moderation, class_teacher or head_teacher.")
	}
	if err := v.maySign(ctx, tx, in); err != nil {
		return err
	}
	done, err := signedSteps(ctx, tx, in.Class, in.Term)
	if err != nil {
		return err
	}
	if done[in.Step] != nil {
		return errSigned
	}
	if at > 0 && done[steps[at-1]] == nil {
		return errStepFirst
	}
	if in.Step == stepHeadTeacher {
		if err := secondApprover(ctx, tx, in, v.id); err != nil {
			return err
		}
	}
	if in.Step == stepModeration {
		if err := marksReady(ctx, tx, in.Class, in.Term); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, $3, $4)`,
		in.Class, in.Term, in.Step, v.id); err != nil {
		return fmt.Errorf("sign off: %w", err)
	}
	return nil
}

// maySign is whether the viewer signs the step: moderators moderation, the class teacher or a leader the class
// teacher's approval, and the head or deputy the last.
func (v viewer) maySign(ctx context.Context, tx pgx.Tx, in signOffIn) error {
	switch in.Step {
	case stepModeration:
		if !v.is(moderators) {
			return errNotModerator
		}
	case stepClassTeacher:
		var classTeacher bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM classes_class WHERE id = $1 AND teacher_id = $2)`, in.Class, v.id).Scan(&classTeacher); err != nil {
			return fmt.Errorf("the class teacher: %w", err)
		}
		if !classTeacher && !v.leader {
			return errNotClassHead
		}
	case stepHeadTeacher:
		if !v.is(approvers) {
			return errNotApprover
		}
	}
	return nil
}

// secondApprover refuses the head teacher's approval from whoever gave the class teacher's (audit D-23, Edwin
// 22 Dec 2026): a school's cards need two people to approve them.
func secondApprover(ctx context.Context, tx pgx.Tx, in signOffIn, by int64) error {
	var same bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_report_signoffs WHERE class_id = $1 AND term_id = $2 AND step = $3 AND by_id = $4)`,
		in.Class, in.Term, stepClassTeacher, by).Scan(&same); err != nil {
		return fmt.Errorf("the class teacher's approval: %w", err)
	}
	if same {
		return errSameApprover
	}
	return nil
}

type signedJSON struct {
	Step string    `json:"step"`
	By   string    `json:"by"`
	At   time.Time `json:"at"`
}

// signedSteps are the class's sign-offs this term, by step.
func signedSteps(ctx context.Context, tx pgx.Tx, class, term int64) (map[string]*signedJSON, error) {
	rows, err := tx.Query(ctx, `SELECT s.step, u.full_name, s.created_at FROM school_report_signoffs s
		JOIN accounts_user u ON u.id = s.by_id WHERE s.class_id = $1 AND s.term_id = $2`, class, term)
	if err != nil {
		return nil, fmt.Errorf("the sign-offs: %w", err)
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (signedJSON, error) {
		var s signedJSON
		return s, row.Scan(&s.Step, &s.By, &s.At)
	})
	if err != nil {
		return nil, fmt.Errorf("the sign-offs: %w", err)
	}
	out := map[string]*signedJSON{}
	for i := range all {
		out[all[i].Step] = &all[i]
	}
	return out, nil
}

// marksReady refuses while a learner lacks a mark in a subject the class is taught, or a mark below the scale's pass mark
// hasn't been moderated. A learner whose card is already published this term is left out: their marks are locked.
func marksReady(ctx context.Context, tx pgx.Tx, class, term int64) error {
	taught, err := subjects(ctx, tx, class, term)
	if err != nil {
		return err
	}
	graded, err := scaleFor(ctx, tx, class)
	if err != nil {
		return err
	}
	ids := make([]int64, len(taught))
	for i, s := range taught {
		ids[i] = s.ID
	}
	var missing, toReview int
	if err := tx.QueryRow(ctx, `SELECT
		  (SELECT count(*) FROM classes_classenrollment e CROSS JOIN unnest($3::bigint[]) AS s(id)
		    WHERE e.enrolled_class_id = $1 AND e.status = 'active'
		      AND NOT EXISTS (SELECT 1 FROM grading_reportcard rc WHERE rc.student_id = e.student_id AND rc.term_id = $2 AND rc.is_published)
		      AND NOT EXISTS (SELECT 1 FROM grading_subjectgrade g
		      WHERE g.student_id = e.student_id AND g.assigned_class_id = $1 AND g.term_id = $2 AND g.subject_id = s.id)),
		  (SELECT count(*) FROM grading_subjectgrade g JOIN classes_classenrollment e ON e.student_id = g.student_id
		      AND e.enrolled_class_id = $1 AND e.status = 'active'
		    WHERE g.assigned_class_id = $1 AND g.term_id = $2 AND g.subject_id = ANY($3) AND g.total_score < $4
		      AND NOT EXISTS (SELECT 1 FROM school_report_moderations m WHERE m.mark_id = g.id))`,
		class, term, ids, graded.pass).Scan(&missing, &toReview); err != nil {
		return fmt.Errorf("the marks still to come: %w", err)
	}
	switch {
	case len(ids) == 0 || missing > 0:
		return errMarksMissing
	case toReview > 0:
		return errMarksToReview
	}
	return nil
}
