package schoolreportcards

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

var (
	errNotPublisher = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders publish report cards."}
	errNotSigned    = refusal{status: http.StatusConflict, code: "not_signed_off", detail: "Moderation and both approvals come before publishing."}
	errNoKey        = refusal{status: http.StatusServiceUnavailable, code: "not_configured", detail: "Report cards can't be signed for the Learning Passport until Maple's passport key is set."}
	errAlreadyOut   = refusal{status: http.StatusConflict, code: "published", detail: "This class's report cards for the term are already published."}
)

type publishIn struct {
	Term  int64 `json:"term"`
	Class int64 `json:"class"`
}

// publish is POST publish/: every learner's card for the term with average, grade and place in class, signed for the
// Learning Passport, published, and each learner's parents told in their inbox. The term's marks are then locked.
func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "publish", err)
		return
	}
	var in publishIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "publish", invalid("Send the term and class."))
		return
	}
	if !v.leader {
		answer(w, "publish", errNotPublisher)
		return
	}
	if h.passport == nil {
		answer(w, "publish", errNoKey)
		return
	}
	published := 0
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		var err error
		published, err = h.publishIn(r.Context(), tx, v, in)
		return err
	})
	if err != nil {
		answer(w, "publish", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int{"published": published})
}

func (h *Handler) publishIn(ctx context.Context, tx pgx.Tx, v viewer, in publishIn) (int, error) {
	done, err := signedSteps(ctx, tx, in.Class, in.Term)
	if err != nil {
		return 0, err
	}
	for _, s := range steps {
		if done[s] == nil {
			return 0, errNotSigned
		}
	}
	var already bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_reportcard rc JOIN classes_classenrollment e
		  ON e.student_id = rc.student_id AND e.enrolled_class_id = $1 AND e.status = 'active'
		WHERE rc.term_id = $2 AND rc.is_published)`, in.Class, in.Term).Scan(&already); err != nil {
		return 0, fmt.Errorf("published already: %w", err)
	}
	if already {
		return 0, errAlreadyOut
	}
	cards, err := buildCards(ctx, tx, v.school, in.Class, in.Term)
	if err != nil {
		return 0, err
	}
	q := dbgen.New(tx)
	for _, c := range cards {
		id, err := h.save(ctx, tx, c)
		if err != nil {
			return 0, err
		}
		note := inbox.Note{Kind: "report_card", Title: fmt.Sprintf("%s's %s report card", firstName(c.Learner), c.Term),
			Body: fmt.Sprintf("%s's report card from %s is ready: average %s (%s), position %d of %d.",
				firstName(c.Learner), c.School, formatMark(c.Average), c.Grade, c.Position, c.Size),
			Link: fmt.Sprintf("/report/%d", id)}
		if err := inbox.NotifyParents(ctx, q, c.Student, note); err != nil {
			return 0, err
		}
	}
	return len(cards), nil
}

// card is one learner's report card: what is signed and what verification shows.
type card struct {
	Student                   int64
	Learner, Admission        string
	School, Class, Term       string
	ClassID, TermID, SchoolID int64
	Year                      int
	Subjects                  []cardSubject
	Average                   float64
	Grade                     string
	Position, Size            int
	Verification              string
	termNumber                string
}

type cardSubject struct {
	Name, Grade, Comment string
	Mark                 float64
}

// buildCards makes every learner's card from their marks, ranking the class by average.
func buildCards(ctx context.Context, tx pgx.Tx, school, class, term int64) ([]card, error) {
	var base card
	if err := tx.QueryRow(ctx, `SELECT i.name, c.title, t.name, extract(year FROM t.start_date)::int
		FROM classes_class c JOIN institutions_institution i ON i.id = c.institution_id
		JOIN scheduling_academicterm t ON t.id = $2 WHERE c.id = $1`, class, term).Scan(&base.School, &base.Class, &base.Term, &base.Year); err != nil {
		return nil, fmt.Errorf("the class and term: %w", err)
	}
	base.ClassID, base.TermID, base.SchoolID = class, term, school
	base.termNumber = termNumber(base.Term, term)
	primary, err := isPrimary(ctx, tx, class)
	if err != nil {
		return nil, err
	}
	taught, err := subjects(ctx, tx, class, term)
	if err != nil {
		return nil, err
	}
	var cards []card
	for _, s := range taught {
		roster, err := learners(ctx, tx, class, term, s.ID, primary)
		if err != nil {
			return nil, err
		}
		if cards == nil {
			for _, l := range roster {
				c := base
				c.Student, c.Learner, c.Admission = l.ID, l.Name, l.Admission
				cards = append(cards, c)
			}
		}
		for i, l := range roster {
			if l.Mark != nil {
				cards[i].Subjects = append(cards[i].Subjects, cardSubject{Name: s.Name, Mark: *l.Mark, Grade: l.Grade, Comment: l.Comment})
			}
		}
	}
	for i := range cards {
		c := &cards[i]
		if len(c.Subjects) == 0 {
			return nil, errMarksMissing
		}
		total := 0.0
		for _, s := range c.Subjects {
			total += s.Mark
		}
		c.Average = math.Round(total/float64(len(c.Subjects))*100) / 100
		c.Grade = gradeOf(c.Average, primary).letter
		c.Size = len(cards)
		c.Verification = fmt.Sprintf("MLP-%d-T%s-%s", c.Year, c.termNumber, c.idPart())
	}
	rank(cards)
	return cards, nil
}

// rank places the class by average, equal averages sharing a place (1, 2, 2, 4).
func rank(cards []card) {
	order := make([]int, len(cards))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(a, b int) int {
		switch {
		case cards[a].Average > cards[b].Average:
			return -1
		case cards[a].Average < cards[b].Average:
			return 1
		}
		return 0
	})
	for n, i := range order {
		if n > 0 && cards[i].Average == cards[order[n-1]].Average {
			cards[i].Position = cards[order[n-1]].Position
		} else {
			cards[i].Position = n + 1
		}
	}
}

var digits = regexp.MustCompile(`\d+`)

// termNumber is the term's number from its name (Term 1 is 1), else its id.
func termNumber(name string, id int64) string {
	if n := digits.FindString(name); n != "" {
		return n
	}
	return strconv.FormatInt(id, 10)
}

// idPart is the learner's admission number, or their Maple number where the school gave none.
func (c card) idPart() string {
	if a := strings.Map(func(r rune) rune {
		if r == '-' || r == '/' || ('0' <= r && r <= '9') || ('A' <= r && r <= 'Z') || ('a' <= r && r <= 'z') {
			return r
		}
		return -1
	}, c.Admission); a != "" {
		return a
	}
	return "L" + strconv.FormatInt(c.Student, 10)
}

// payload is what a card's signature covers: everything verification shows and every subject's mark.
func (c card) payload() []byte {
	lines := []string{"maple-learning-passport/1", c.Verification, strconv.FormatInt(c.Student, 10), c.Learner, c.School, c.Class, c.Term,
		formatMark(c.Average), c.Grade, fmt.Sprintf("%d/%d", c.Position, c.Size)}
	for _, s := range c.Subjects {
		lines = append(lines, fmt.Sprintf("%s|%s|%s", s.Name, formatMark(s.Mark), s.Grade))
	}
	return []byte(strings.Join(lines, "\n"))
}

// save publishes the signed card. Its verification ID is unique across Maple, since admission numbers are; where
// another card holds it all the same, the learner's Maple number is added.
func (h *Handler) save(ctx context.Context, tx pgx.Tx, c card) (int64, error) {
	var taken bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_reportcard WHERE verification_id = $1 AND NOT (student_id = $2 AND term_id = $3))`,
		c.Verification, c.Student, c.TermID).Scan(&taken); err != nil {
		return 0, fmt.Errorf("the verification ID: %w", err)
	}
	if taken {
		c.Verification = fmt.Sprintf("%s-%d", c.Verification, c.Student)
	}
	signature := base64.StdEncoding.EncodeToString(ed25519.Sign(h.passport, c.payload()))
	var id int64
	err := tx.QueryRow(ctx, `INSERT INTO grading_reportcard (institution_id, student_id, term_id, class_id, overall_score,
		  overall_grade_letter, position, class_size, verification_id, signature, is_published, published_at, generated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, now(), now())
		ON CONFLICT (student_id, term_id) DO UPDATE SET institution_id = EXCLUDED.institution_id, class_id = EXCLUDED.class_id,
		  overall_score = EXCLUDED.overall_score, overall_grade_letter = EXCLUDED.overall_grade_letter, position = EXCLUDED.position,
		  class_size = EXCLUDED.class_size, verification_id = EXCLUDED.verification_id, signature = EXCLUDED.signature,
		  is_published = true, published_at = now(), generated_at = now()
		RETURNING id`, c.SchoolID, c.Student, c.TermID, c.ClassID, c.Average, c.Grade, c.Position, c.Size, c.Verification, signature).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("publish the card: %w", err)
	}
	return id, nil
}

func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
}

// formatMark writes a mark without trailing zeros: 88, 83.5.
func formatMark(m float64) string { return strconv.FormatFloat(m, 'f', -1, 64) }
