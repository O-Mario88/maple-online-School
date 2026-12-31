package schoolreportcards

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

var (
	errNotTheirClass = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders and the class's teachers see its report cards."}
	errNoLearner     = refusal{status: http.StatusNotFound, code: "not_found", detail: "That learner isn't in this class."}
)

type personJSON struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Admission string `json:"admission"`
}

// signerJSON is a sign-off as the card prints it: who, when (a date), and their signature where they uploaded one.
type signerJSON struct {
	Name      string `json:"name"`
	Date      string `json:"date"`
	Signature string `json:"signature"`
}

type cardSubjectJSON struct {
	Name    string  `json:"name"`
	Mark    float64 `json:"mark"`
	Grade   string  `json:"grade"`
	Comment string  `json:"comment"`
}

// cardJSON is the design's Report Card Preview: before publishing, the term as it stands; after, the card as issued.
type cardJSON struct {
	School   string            `json:"school"`
	Title    string            `json:"title"`
	Year     int               `json:"year"`
	Learner  personJSON        `json:"learner"`
	Class    string            `json:"class"`
	Term     string            `json:"term"`
	Subjects []cardSubjectJSON `json:"subjects"`
	Average  float64           `json:"average"`
	Grade    string            `json:"grade"`
	Position int               `json:"position"`
	Size     int               `json:"size"`
	Comment  string            `json:"comment"`
	Teacher  signerJSON        `json:"teacher"`
	Head     signerJSON        `json:"head"`
	Seal     string            `json:"seal"`
	// Scale is whose scale the grades are on; empty on a card signed before cards named it.
	Scale string `json:"scale"`
	// NotAssessed is the practicals and projects the term asked for that have no assessment.
	NotAssessed []string `json:"not_assessed"`
	// Edition is 1 for a card as first issued, and from 2 for one that corrects it.
	Edition      int        `json:"edition"`
	Published    bool       `json:"published"`
	PublishedAt  *time.Time `json:"published_at"`
	Verification string     `json:"verification"`
	// VerifyPath is the app's page that checks the card, which the card's QR code opens.
	VerifyPath string `json:"verify_path"`
}

// cardPage is GET cards/{student}/?term=&class=: the learner's card.
func (h *Handler) cardPage(w http.ResponseWriter, r *http.Request) {
	c, err := h.loadCard(r)
	if err != nil {
		answer(w, "card", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, c)
}

func (h *Handler) loadCard(r *http.Request) (cardJSON, error) {
	v, err := h.staff(r)
	if err != nil {
		return cardJSON{}, err
	}
	student, err := strconv.ParseInt(chi.URLParam(r, "student"), 10, 64)
	if err != nil {
		return cardJSON{}, errNoLearner
	}
	var out cardJSON
	err = h.read(r.Context(), func(tx pgx.Tx) error {
		var err error
		out, err = h.cardIn(r.Context(), tx, v, queryID(r, "class"), queryID(r, "term"), student)
		return err
	})
	return out, err
}

func (h *Handler) cardIn(ctx context.Context, tx pgx.Tx, v viewer, class, term, student int64) (cardJSON, error) {
	if err := v.classAt(ctx, tx, class, term); err != nil {
		return cardJSON{}, err
	}
	role, err := v.in(ctx, tx, class, term)
	if err != nil {
		return cardJSON{}, err
	}
	if !role.sees() {
		return cardJSON{}, errNotTheirClass
	}
	cards, err := buildCards(ctx, tx, v.school, class, term)
	if err != nil {
		return cardJSON{}, err
	}
	var c *card
	for i := range cards {
		if cards[i].Student == student {
			c = &cards[i]
		}
	}
	if c == nil {
		return cardJSON{}, errNoLearner
	}
	out := c.json()
	if err := issued(ctx, tx, &out, student, term); err != nil {
		return cardJSON{}, err
	}
	signs, err := issuedBy(ctx, tx, class, term, student)
	if err != nil {
		return cardJSON{}, err
	}
	if err := h.signers(ctx, tx, &out, v.school, signs, term); err != nil {
		return cardJSON{}, err
	}
	names, err := role.readable(ctx, tx, class, term)
	if err != nil {
		return cardJSON{}, err
	}
	return out.only(names), nil
}

func (c card) json() cardJSON {
	out := cardJSON{School: c.School, Title: strings.ToUpper(c.Term) + " REPORT CARD", Year: c.Year,
		Learner: personJSON{c.Student, c.Learner, c.Admission}, Class: c.Class, Term: c.Term, Average: c.Average,
		Grade: c.Grade, Position: c.Position, Size: c.Size, Scale: c.Scale, Edition: 1, NotAssessed: append([]string{}, c.NotAssessed...), Subjects: []cardSubjectJSON{}}
	for _, s := range c.Subjects {
		out.Subjects = append(out.Subjects, cardSubjectJSON{s.Name, s.Mark, s.Grade, s.Comment})
	}
	return out
}

// issued puts a published card's figures, as signed, over the term as it stands, keeping the teachers' comments.
func issued(ctx context.Context, tx pgx.Tx, out *cardJSON, student, term int64) error {
	var published bool
	var at *time.Time
	var verification, body, comment *string
	err := tx.QueryRow(ctx, `SELECT is_published, published_at, verification_id, passport, class_teacher_remarks
		FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, student, term).Scan(&published, &at, &verification, &body, &comment)
	if err == pgx.ErrNoRows {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the learner's card: %w", err)
	}
	if comment != nil {
		out.Comment = *comment
	}
	if !published {
		return nil
	}
	out.Published, out.PublishedAt, out.Scale = true, at, "" // as signed, below
	if verification == nil || body == nil {
		return nil // published before Report Cards signed cards: as it was, with no passport
	}
	var p passport
	if err := json.Unmarshal([]byte(*body), &p); err != nil {
		return fmt.Errorf("the card's passport: %w", err)
	}
	comments := map[string]string{}
	for _, s := range out.Subjects {
		comments[s.Name] = s.Comment
	}
	out.Subjects = make([]cardSubjectJSON, 0, len(p.Subjects))
	for _, s := range p.Subjects {
		out.Subjects = append(out.Subjects, cardSubjectJSON{s.Name, s.Mark, s.Grade, comments[s.Name]})
	}
	out.Year = p.Year
	out.Average, out.Grade, out.Position, out.Size = p.Average, p.Grade, p.Position, p.Size
	out.Scale, out.NotAssessed = p.Scale, append([]string{}, p.NotAssessed...)
	out.Edition = max(p.Edition, 1)
	out.Verification = *verification
	out.VerifyPath = "/verify?id=" + url.QueryEscape(*verification)
	return nil
}

// signers are the class teacher's and head teacher's sign-offs with their signatures, and the school's seal. Before
// the class teacher signs, the class's teacher is named without a date. A published card names whoever had approved it
// when it went out, even if a later mark has taken the class's approvals back since.
func (h *Handler) signers(ctx context.Context, tx pgx.Tx, out *cardJSON, school, class, term int64) error {
	rows, err := tx.Query(ctx, `SELECT s.step, u.full_name, s.created_at::date::text, st.media_id::text
		FROM (SELECT DISTINCT ON (step) step, by_id, created_at FROM school_report_signoffs
		  WHERE class_id = $1 AND term_id = $2 AND step IN ('class_teacher', 'head_teacher') AND ($4::timestamptz IS NOT NULL OR reopened_at IS NULL)
		  ORDER BY step, (created_at <= $4) DESC NULLS LAST, created_at DESC) s
		JOIN accounts_user u ON u.id = s.by_id
		LEFT JOIN school_report_stamps st ON st.school_id = $3 AND st.user_id = s.by_id
		UNION ALL SELECT 'teacher', u.full_name, '', st.media_id::text FROM classes_class c JOIN accounts_user u ON u.id = c.teacher_id
		LEFT JOIN school_report_stamps st ON st.school_id = $3 AND st.user_id = u.id WHERE c.id = $1
		UNION ALL SELECT 'seal', '', '', media_id::text FROM school_report_stamps WHERE school_id = $3 AND user_id IS NULL`, class, term, school, out.PublishedAt)
	if err != nil {
		return fmt.Errorf("the card's signers: %w", err)
	}
	defer rows.Close()
	var fallback signerJSON
	for rows.Next() {
		var step string
		var s signerJSON
		var media *string
		if err := rows.Scan(&step, &s.Name, &s.Date, &media); err != nil {
			return fmt.Errorf("the card's signers: %w", err)
		}
		if media != nil && h.files != nil {
			s.Signature = h.files.File(*media)
		}
		switch step {
		case stepClassTeacher:
			out.Teacher = s
		case stepHeadTeacher:
			out.Head = s
		case "teacher":
			fallback = signerJSON{Name: s.Name}
		case "seal":
			out.Seal = s.Signature
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("the card's signers: %w", err)
	}
	if out.Teacher.Name == "" {
		out.Teacher = fallback
	}
	return nil
}
