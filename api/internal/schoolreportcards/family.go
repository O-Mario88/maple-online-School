package schoolreportcards

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const familyPath = "/api/v1/family/report-cards/"

var errNotIssued = refusal{status: http.StatusNotFound, code: "not_found", detail: "Report card not found."}

// FamilyPath is where a published card's PDF is, for the learner and the parents linked to them.
func FamilyPath(id int64) string { return familyPath + strconv.FormatInt(id, 10) + ".pdf" }

// familyPDF is GET /api/v1/family/report-cards/{id}.pdf: a published card for the learner it is about, or a parent
// with an approved link to them.
func (h *Handler) familyPDF(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		answer(w, "family card", errNotIssued)
		return
	}
	var c cardJSON
	err = h.read(r.Context(), func(tx pgx.Tx) error {
		var err error
		c, err = h.issuedCard(r.Context(), tx, id, identity.UserFrom(r.Context()).ID)
		return err
	})
	if err != nil {
		answer(w, "family card", err)
		return
	}
	writePDF(w, c)
}

// issuedCard is a published card as the school issued it, whatever class the learner is in now.
func (h *Handler) issuedCard(ctx context.Context, tx pgx.Tx, id, reader int64) (cardJSON, error) {
	var c card
	var average *float64
	var position, size, class *int64
	err := tx.QueryRow(ctx, `
		SELECT r.student_id, u.full_name, COALESCE(sp.student_id_number, ''), i.name, COALESCE(`+cardClass+`, ''), t.name,
		       c.id, t.id, i.id, `+TermYear+`, r.overall_score::float8, COALESCE(r.overall_grade_letter, ''),
		       r.position, r.class_size
		FROM grading_reportcard r
		JOIN accounts_user u ON u.id = r.student_id
		LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
		JOIN institutions_institution i ON i.id = r.institution_id
		JOIN scheduling_academicterm t ON t.id = r.term_id
		LEFT JOIN classes_class c ON c.id = COALESCE(r.class_id, (SELECT g.assigned_class_id FROM grading_subjectgrade g
		       WHERE g.student_id = r.student_id AND g.term_id = r.term_id ORDER BY g.id DESC LIMIT 1))
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		WHERE r.id = $1 AND r.is_published AND (r.student_id = $2 OR EXISTS (
		       SELECT 1 FROM parent_portal_parentstudentlink l
		       JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		       JOIN accounts_studentprofile s ON s.id = l.student_profile_id
		       WHERE pp.user_id = $2 AND s.user_id = r.student_id AND l.consent_status = 'approved'))`, id, reader).
		Scan(&c.Student, &c.Learner, &c.Admission, &c.School, &c.Class, &c.Term, &class, &c.TermID, &c.SchoolID, &c.Year,
			&average, &c.Grade, &position, &size)
	if errors.Is(err, pgx.ErrNoRows) {
		return cardJSON{}, errNotIssued
	}
	if err != nil {
		return cardJSON{}, fmt.Errorf("the published card: %w", err)
	}
	if average != nil {
		c.Average = *average
	}
	if position != nil && size != nil {
		c.Position, c.Size = int(*position), int(*size)
	}
	if class != nil {
		c.ClassID = *class
	}
	if c.Subjects, err = issuedSubjects(ctx, tx, c.Student, c.TermID, c.ClassID); err != nil {
		return cardJSON{}, err
	}
	out := c.json()
	if err := issued(ctx, tx, &out, c.Student, c.TermID); err != nil {
		return cardJSON{}, err
	}
	return out, h.signers(ctx, tx, &out, c.SchoolID, c.ClassID, c.TermID)
}

// PublishedCard is a card the school has published, ready to add to a document.
type PublishedCard struct{ card cardJSON }

// Draw writes the card from the document's current line down.
func (c PublishedCard) Draw(p *pdfdoc.Pages) { drawCard(p, c.card) }

// Published is every card a school has published for a learner, the oldest term first, as it was issued.
func Published(ctx context.Context, tx pgx.Tx, school, learner int64) ([]PublishedCard, error) {
	rows, err := tx.Query(ctx, `SELECT r.id FROM grading_reportcard r JOIN scheduling_academicterm t ON t.id = r.term_id
		WHERE r.institution_id = $1 AND r.student_id = $2 AND r.is_published ORDER BY t.start_date, r.id`, school, learner)
	if err != nil {
		return nil, fmt.Errorf("the learner's cards: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the learner's cards: %w", err)
	}
	out := make([]PublishedCard, 0, len(ids))
	for _, id := range ids {
		c, err := (&Handler{}).issuedCard(ctx, tx, id, learner)
		if err != nil {
			return nil, err
		}
		out = append(out, PublishedCard{c})
	}
	return out, nil
}

// issuedSubjects are the learner's marks for the term, in the class the card is for.
func issuedSubjects(ctx context.Context, tx pgx.Tx, student, term, class int64) ([]cardSubject, error) {
	rows, err := tx.Query(ctx, `
		SELECT COALESCE(sj.name, NULLIF(isub.custom_name, ''), cs.name, c.title), g.total_score::float8, COALESCE(g.grade_letter, ''),
		       COALESCE(g.teacher_remarks, '')
		FROM grading_subjectgrade g
		JOIN classes_class c ON c.id = g.assigned_class_id
		LEFT JOIN curriculum_subject sj ON sj.id = g.subject_id
		LEFT JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		LEFT JOIN curriculum_subject cs ON cs.id = isub.subject_id
		WHERE g.student_id = $1 AND g.term_id = $2 AND g.total_score IS NOT NULL AND (g.subject_id IS NULL OR g.in_parts OR g.assigned_class_id = $3)
		ORDER BY 1, g.id`, student, term, class)
	if err != nil {
		return nil, fmt.Errorf("the card's subjects: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (cardSubject, error) {
		var s cardSubject
		err := row.Scan(&s.Name, &s.Mark, &s.Grade, &s.Comment)
		return s, err
	})
}
