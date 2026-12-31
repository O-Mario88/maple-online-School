package schoolreportcards

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	errNotCorrector = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the head teacher or deputy corrects a published report card."}
	errNotOut       = refusal{status: http.StatusConflict, code: "not_published", detail: "This learner's report card isn't published yet, so change the mark in moderation."}
	errUnsigned     = refusal{status: http.StatusConflict, code: "not_signed", detail: "This report card was published before Maple signed cards, so it can't be corrected here."}
	errNoChange     = refusal{status: http.StatusConflict, code: "unchanged", detail: "The published card already says this."}
)

// errPreviewed takes back what a preview worked out.
var errPreviewed = errors.New("only a preview")

type correctionIn struct {
	moderationIn
	// Preview answers what the correction would do and changes nothing.
	Preview bool `json:"preview"`
}

type correctedJSON struct {
	Student      int64  `json:"student"`
	Edition      int    `json:"edition"`
	Verification string `json:"verification"`
	// PositionWas is the place on the card being corrected.
	PositionWas int `json:"position_was"`
	Position    int `json:"position"`
	// PlacesChanged are classmates whose place in class would now differ. Their own cards stay as issued.
	PlacesChanged []int64 `json:"places_changed"`
}

// correct is POST corrections/: a mark on a published card was wrong. The mark changes with its reason kept, the
// learner's card is signed again as a new edition, and the edition it replaces is kept as it was.
func (h *Handler) correct(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "correct", err)
		return
	}
	var in correctionIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "correct", invalid("Send the term, class, subject, learner, mark and reason."))
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if !v.is(approvers) {
		answer(w, "correct", errNotCorrector)
		return
	}
	if in.Preview {
		in.Reason = errPreviewed.Error() // nobody has given one yet, and it is never kept
	}
	if err := in.problem(); err != nil {
		answer(w, "correct", err)
		return
	}
	if h.passport == nil {
		answer(w, "correct", errNoKey)
		return
	}
	var out correctedJSON
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		var err error
		out, err = h.correctIn(r.Context(), tx, v, in)
		return err
	})
	if err != nil && !errors.Is(err, errPreviewed) {
		answer(w, "correct", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) correctIn(ctx context.Context, tx pgx.Tx, v viewer, in correctionIn) (correctedJSON, error) {
	was, id, err := publishedPassport(ctx, tx, in.moderationIn)
	if err != nil {
		return correctedJSON{}, err
	}
	graded, err := scaleOf(ctx, tx, in.Class, was.Scale)
	if err != nil {
		return correctedJSON{}, err
	}
	before, err := cardsOn(ctx, tx, v.school, in.Class, in.Term, graded)
	if err != nil {
		return correctedJSON{}, err
	}
	at, err := in.kept(ctx, tx)
	if err != nil {
		return correctedJSON{}, err
	}
	if _, err := v.setMark(ctx, tx, at, graded, true); err != nil {
		return correctedJSON{}, err
	}
	after, err := cardsOn(ctx, tx, v.school, in.Class, in.Term, graded)
	if err != nil {
		return correctedJSON{}, err
	}
	out := correctedJSON{Student: in.Student, PlacesChanged: []int64{}}
	var c *card
	for i := range after {
		switch {
		case after[i].Student == in.Student:
			c = &after[i]
		case after[i].Position != before[i].Position:
			out.PlacesChanged = append(out.PlacesChanged, after[i].Student)
		}
	}
	if c == nil {
		return out, errNoLearner
	}
	if c.sameAs(was) {
		return out, errNoChange
	}
	c.Edition = max(was.Edition, 1) + 1
	out.Edition, out.PositionWas, out.Position = c.Edition, was.Position, c.Position
	if in.Preview {
		return out, errPreviewed
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_report_card_editions (card_id, edition, verification_id, passport, signature, published_at, kept, replaced_by, reason)
		SELECT id, edition, verification_id, passport, signature, published_at, kept, $2, $3 FROM grading_reportcard WHERE id = $1`, id, v.id, in.Reason); err != nil {
		return out, fmt.Errorf("keep the replaced edition: %w", err)
	}
	if _, err := h.save(ctx, tx, *c); err != nil {
		return out, err
	}
	if err := tx.QueryRow(ctx, `SELECT edition, verification_id FROM grading_reportcard WHERE id = $1`, id).Scan(&out.Edition, &out.Verification); err != nil {
		return out, fmt.Errorf("the new edition: %w", err)
	}
	if err := inbox.Notify(ctx, dbgen.New(tx), c.Student, inbox.Note{Kind: "report_card", Title: fmt.Sprintf("Your %s report card was corrected", c.Term),
		Body: fmt.Sprintf("%s corrected your report card: average %s (%s), position %d of %d. It replaces the one you had.",
			c.School, formatMark(c.Average), c.Grade, c.Position, c.Size),
		Link: fmt.Sprintf("/report/%d", id)}); err != nil {
		return out, err
	}
	return out, inbox.NotifyParents(ctx, dbgen.New(tx), c.Student, inbox.Note{Kind: "report_card",
		Title: fmt.Sprintf("%s's %s report card was corrected", firstName(c.Learner), c.Term),
		Body: fmt.Sprintf("%s corrected %s's report card: average %s (%s), position %d of %d. It replaces the one you had.",
			c.School, firstName(c.Learner), formatMark(c.Average), c.Grade, c.Position, c.Size),
		Link: fmt.Sprintf("/report/%d", id)})
}

// publishedPassport is the learner's card for the term as it is signed now, and its id.
func publishedPassport(ctx context.Context, tx pgx.Tx, in moderationIn) (passport, int64, error) {
	var p passport
	var id int64
	var body *string
	err := tx.QueryRow(ctx, `SELECT id, passport FROM grading_reportcard WHERE student_id = $1 AND term_id = $2 AND is_published FOR UPDATE`,
		in.Student, in.Term).Scan(&id, &body)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, 0, errNotOut
	}
	if err != nil {
		return p, 0, fmt.Errorf("the published card: %w", err)
	}
	if body == nil {
		return p, 0, errUnsigned
	}
	if err := json.Unmarshal([]byte(*body), &p); err != nil {
		return p, 0, fmt.Errorf("the card's passport: %w", err)
	}
	return p, id, nil
}

// sameAs is whether the card's own results are the ones already signed.
func (c card) sameAs(p passport) bool {
	now := make([]passportSubject, 0, len(c.Subjects))
	for _, s := range c.Subjects {
		now = append(now, passportSubject{s.Name, s.Mark, s.Grade})
	}
	return c.Average == p.Average && c.Grade == p.Grade && reflect.DeepEqual(now, p.Subjects) &&
		len(c.NotAssessed) == len(p.NotAssessed) && (len(c.NotAssessed) == 0 || reflect.DeepEqual(c.NotAssessed, p.NotAssessed))
}
