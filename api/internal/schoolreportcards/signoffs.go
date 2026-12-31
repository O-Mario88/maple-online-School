package schoolreportcards

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/reportrights"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/jackc/pgx/v5"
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
	errMarksMissing  = refusal{status: http.StatusConflict, code: "marks_missing", detail: "Every learner needs a mark in every subject they take before moderation is signed off."}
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
	if !v.is(moderators) {
		answer(w, "moderate", errNotModerator)
		return
	}
	if err := in.problem(); err != nil {
		answer(w, "moderate", err)
		return
	}
	reopened := false
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		if err := schoolterm.Open(r.Context(), dbgen.New(tx), in.Term); err != nil {
			return err
		}
		graded, err := scaleFor(r.Context(), tx, in.Class)
		if err != nil {
			return err
		}
		at, err := in.kept(r.Context(), tx)
		if err != nil {
			return err
		}
		changed, err := v.setMark(r.Context(), tx, at, graded, false)
		if err != nil || !changed {
			return err
		}
		reopened, err = reportrights.Reopen(r.Context(), tx, reportrights.Change{Class: in.Class, Term: in.Term, By: v.id, Learners: []int64{in.Student}})
		return err
	})
	if err != nil {
		answer(w, "moderate", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"student": in.Student, "mark": *in.Mark, "reopened": reopened})
}

// problem is why the change can't be taken as sent, nil when it can.
func (in moderationIn) problem() error {
	switch {
	case in.Mark == nil || *in.Mark < 0 || *in.Mark > 100:
		return invalid("The moderated mark is out of 100.")
	case in.Reason == "" || utf8.RuneCountInString(in.Reason) > maxReason:
		return invalid(fmt.Sprintf("Give the reason, up to %d characters.", maxReason))
	}
	return nil
}

// setMark changes a learner's mark and keeps the old one with the reason. A mark on a published card changes only when
// that card is being corrected. It reports whether the mark is a different one.
func (v viewer) setMark(ctx context.Context, tx pgx.Tx, in moderationIn, graded scale, correcting bool) (bool, error) {
	var mark int64
	var old float64
	var published bool
	err := tx.QueryRow(ctx, `SELECT g.id, g.total_score::float8,
		  EXISTS (SELECT 1 FROM grading_reportcard WHERE student_id = g.student_id AND term_id = g.term_id AND is_published)
		FROM grading_subjectgrade g WHERE g.student_id = $1 AND g.assigned_class_id = $2 AND g.term_id = $3 AND g.subject_id = $4`,
		in.Student, in.Class, in.Term, in.Subject).Scan(&mark, &old, &published)
	if err == pgx.ErrNoRows {
		return false, errNoMark
	}
	if err != nil {
		return false, fmt.Errorf("the mark: %w", err)
	}
	if published && !correcting {
		return false, errPublished
	}
	g := graded.grade(*in.Mark)
	if _, err := tx.Exec(ctx, `UPDATE grading_subjectgrade SET summative_score = $2, total_score = $2, formative_score = 0, in_parts = false,
		grade_letter = $3, descriptor = $4 WHERE id = $1`, mark, *in.Mark, g.letter, g.descriptor); err != nil {
		return false, fmt.Errorf("change the mark: %w", err)
	}
	if *in.Mark != old {
		if err := replaceInHistory(ctx, tx, mark); err != nil {
			return false, err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_report_moderations (mark_id, old_score, new_score, reason, by_id) VALUES ($1, $2, $3, $4, $5)`,
		mark, old, *in.Mark, in.Reason, v.id); err != nil {
		return false, fmt.Errorf("record the moderation: %w", err)
	}
	return *in.Mark != old, nil
}

// replaceInHistory puts the mark just changed in the place of the one it corrects, from the day that was given, so a
// mistake put right never reads as the learner improving or slipping. The wrong mark stays, marked corrected.
func replaceInHistory(ctx context.Context, tx pgx.Tx, mark int64) error {
	_, err := tx.Exec(ctx, `
		WITH fresh AS (
		    SELECT id FROM grading_subjectgrade_history WHERE subjectgrade_id = $1 ORDER BY id DESC LIMIT 1
		), wrong AS (
		    SELECT h.id, h.recorded_at FROM grading_subjectgrade_history h, fresh
		    WHERE h.subjectgrade_id = $1 AND h.corrected_at IS NULL AND h.id < fresh.id ORDER BY h.recorded_at DESC, h.id DESC LIMIT 1
		), marked AS (
		    UPDATE grading_subjectgrade_history h SET corrected_at = now() FROM wrong WHERE h.id = wrong.id
		)
		UPDATE grading_subjectgrade_history h SET recorded_at = wrong.recorded_at FROM fresh, wrong WHERE h.id = fresh.id`, mark)
	if err != nil {
		return fmt.Errorf("correct the mark's history: %w", err)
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
		if err := wholeClass(r.Context(), tx, in.Class); err != nil {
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
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_report_signoffs WHERE class_id = $1 AND term_id = $2 AND step = $3 AND by_id = $4 AND reopened_at IS NULL)`,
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
		JOIN accounts_user u ON u.id = s.by_id WHERE s.class_id = $1 AND s.term_id = $2 AND s.reopened_at IS NULL`, class, term)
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

// marksReady refuses while a learner lacks a mark in a subject they take, or a mark below the scale's pass mark hasn't been
// moderated. A learner whose card is already published this term is left out: their marks are locked.
func marksReady(ctx context.Context, tx pgx.Tx, class, term int64) error {
	graded, err := scaleFor(ctx, tx, class)
	if err != nil {
		return err
	}
	var missing []string
	var untaught, toReview int
	if err := tx.QueryRow(ctx, `WITH due AS (SELECT k.*, s.name, g.id AS mark, g.total_score FROM `+taken+` k
		    JOIN curriculum_subject s ON s.id = k.subject_id
		    LEFT JOIN grading_subjectgrade g ON g.student_id = k.student_id AND g.assigned_class_id = k.home AND g.term_id = $2 AND g.subject_id = k.subject_id
		    WHERE NOT EXISTS (SELECT 1 FROM grading_reportcard rc WHERE rc.student_id = k.student_id AND rc.term_id = $2 AND rc.is_published))
		SELECT (SELECT coalesce(array_agg(DISTINCT name ORDER BY name), '{}') FROM due WHERE mark IS NULL),
		  (SELECT count(*) FROM `+members+` e WHERE NOT EXISTS (SELECT 1 FROM `+taken+` k WHERE k.student_id = e.student_id)),
		  (SELECT count(*) FROM due WHERE total_score < $3 AND NOT EXISTS (SELECT 1 FROM school_report_moderations m WHERE m.mark_id = due.mark))`,
		class, term, graded.pass).Scan(&missing, &untaught, &toReview); err != nil {
		return fmt.Errorf("the marks still to come: %w", err)
	}
	switch {
	case len(missing) > 0:
		return missingMarks(missing)
	case untaught > 0:
		return errMarksMissing
	case toReview > 0:
		return errMarksToReview
	}
	return nil
}
