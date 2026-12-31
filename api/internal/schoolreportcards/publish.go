package schoolreportcards

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"math/big"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

var (
	errNotPublisher = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders publish report cards."}
	errNotSigned    = refusal{status: http.StatusConflict, code: "not_signed_off", detail: "Moderation and both approvals come before publishing."}
	errNoKey        = refusal{status: http.StatusServiceUnavailable, code: "not_configured", detail: "Report cards can't be signed for the Learning Passport until Maple's passport key is set."}
	errAlreadyOut   = refusal{status: http.StatusConflict, code: "published", detail: "Every report card in this class is already published for the term."}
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
	if err := wholeClass(ctx, tx, in.Class); err != nil {
		return 0, err
	}
	done, err := signedSteps(ctx, tx, in.Class, in.Term)
	if err != nil {
		return 0, err
	}
	for _, s := range steps {
		if done[s] == nil {
			return 0, errNotSigned
		}
	}
	cards, err := buildCards(ctx, tx, v.school, in.Class, in.Term)
	if err != nil {
		return 0, err
	}
	for _, c := range cards {
		if len(c.Subjects) == 0 {
			return 0, errMarksMissing
		}
	}
	out, err := alreadyOut(ctx, tx, in.Term, cards)
	if err != nil {
		return 0, err
	}
	if len(out) == len(cards) {
		return 0, errAlreadyOut
	}
	q := dbgen.New(tx)
	published := 0
	for _, c := range cards {
		if out[c.Student] {
			continue // published before, and locked: it stays as it was
		}
		published++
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
		if err := inbox.Notify(ctx, q, c.Student, learnerNote(c, id)); err != nil {
			return 0, err
		}
	}
	return published, nil
}

// learnerNote tells the learner their own card is out, whether or not a parent is on Maple.
func learnerNote(c card, id int64) inbox.Note {
	return inbox.Note{Kind: "report_card", Title: fmt.Sprintf("Your %s report card", c.Term),
		Body: fmt.Sprintf("Your report card from %s is ready: average %s (%s), position %d of %d.", c.School, formatMark(c.Average), c.Grade, c.Position, c.Size),
		Link: fmt.Sprintf("/report/%d", id)}
}

// alreadyOut are the learners whose card for the term is published already.
func alreadyOut(ctx context.Context, tx pgx.Tx, term int64, cards []card) (map[int64]bool, error) {
	ids := make([]int64, len(cards))
	for i, c := range cards {
		ids[i] = c.Student
	}
	rows, err := tx.Query(ctx, `SELECT student_id FROM grading_reportcard WHERE term_id = $1 AND student_id = ANY($2) AND is_published`, term, ids)
	if err != nil {
		return nil, fmt.Errorf("the cards published already: %w", err)
	}
	students, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the cards published already: %w", err)
	}
	out := map[int64]bool{}
	for _, id := range students {
		out[id] = true
	}
	return out, nil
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
	Scale                     string   // whose scale the grades are on
	NotAssessed               []string // practicals and projects the term asked for, with no assessment
	Edition                   int      // 0 for a first edition; from 2 for a card that corrects one
	termNumber                string
}

type cardSubject struct {
	Name, Grade, Comment string
	Mark                 float64
}

// cardClass is the class a card names (audit D-30): a homeroom by its title, such as Primary 4A, and a secondary
// subject class, titled after its subject, by its level, such as S3. It reads classes_class c and curriculum_classlevel cl.
const cardClass = `CASE WHEN c.institution_subject_id IS NULL THEN c.title ELSE COALESCE(cl.name, c.title) END`

// TermYear is the academic year of the term t as its school named it, else the year the term began in. A name such as
// 2026/2027 is its first year.
const TermYear = `COALESCE((SELECT substring(y.name from '\d{4}')::int FROM school_academic_years y WHERE y.id = t.academic_year_id),
	extract(year FROM t.start_date)::int)`

// buildCards makes every learner's card from their marks in all their subjects, on the scale in use, ranking those who have any by average.
func buildCards(ctx context.Context, tx pgx.Tx, school, class, term int64) ([]card, error) {
	graded, err := scaleFor(ctx, tx, class)
	if err != nil {
		return nil, err
	}
	return cardsOn(ctx, tx, school, class, term, graded)
}

// cardsOn is buildCards on a scale already chosen.
func cardsOn(ctx context.Context, tx pgx.Tx, school, class, term int64, graded scale) ([]card, error) {
	var base card
	if err := tx.QueryRow(ctx, `SELECT i.name, `+cardClass+`, t.name, `+TermYear+`
		FROM classes_class c JOIN institutions_institution i ON i.id = c.institution_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		JOIN scheduling_academicterm t ON t.id = $2 WHERE c.id = $1`, class, term).Scan(&base.School, &base.Class, &base.Term, &base.Year); err != nil {
		return nil, fmt.Errorf("the class and term: %w", err)
	}
	base.ClassID, base.TermID, base.SchoolID = class, term, school
	base.termNumber = termNumber(base.Term, term)
	base.Scale = graded.name
	missing, err := notAssessed(ctx, tx, class, term)
	if err != nil {
		return nil, err
	}
	cards, err := blankCards(ctx, tx, base, missing)
	if err != nil {
		return nil, err
	}
	at := make(map[int64]int, len(cards))
	for i, c := range cards {
		at[c.Student] = i
	}
	taught, err := cardSubjects(ctx, tx, class, term)
	if err != nil {
		return nil, err
	}
	for _, s := range taught {
		roster, err := learners(ctx, tx, class, term, s.ID, graded)
		if err != nil {
			return nil, err
		}
		for _, l := range roster {
			if l.Mark != nil {
				c := &cards[at[l.ID]]
				c.Subjects = append(c.Subjects, cardSubject{Name: s.Name, Mark: *l.Mark, Grade: l.Grade, Comment: l.Comment})
			}
		}
	}
	for i := range cards {
		c := &cards[i]
		c.Size = len(cards)
		if len(c.Subjects) == 0 {
			continue // no marks yet: no average and no place in class
		}
		total := 0.0
		for _, s := range c.Subjects {
			total += s.Mark
		}
		c.Average = math.Round(total/float64(len(c.Subjects))*100) / 100
		c.Grade = graded.grade(c.Average).letter
	}
	rank(cards)
	return cards, nil
}

// blankCards are the class's learners, by admission number, each with a card still to fill.
func blankCards(ctx context.Context, tx pgx.Tx, base card, missing map[int64][]string) ([]card, error) {
	rows, err := tx.Query(ctx, `SELECT u.id, u.full_name, coalesce(sp.student_id_number, '') FROM `+members+` e
		JOIN accounts_user u ON u.id = e.student_id
		LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
		ORDER BY nullif(sp.student_id_number, '') NULLS LAST, u.full_name, u.id`, base.ClassID, base.TermID)
	if err != nil {
		return nil, fmt.Errorf("the class's learners: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (card, error) {
		c := base
		err := row.Scan(&c.Student, &c.Learner, &c.Admission)
		c.NotAssessed = missing[c.Student]
		return c, err
	})
}

// rank places the learners who have marks by average, equal averages sharing a place (1, 2, 2, 4).
func rank(cards []card) {
	order := make([]int, 0, len(cards))
	for i, c := range cards {
		if len(c.Subjects) > 0 {
			order = append(order, i)
		}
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

// maxIDPart keeps verification IDs to 32 characters, as Maple's certificate IDs are.
const maxIDPart = 12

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
		if len(a) > maxIDPart {
			a = a[len(a)-maxIDPart:]
		}
		return a
	}
	return "L" + strconv.FormatInt(c.Student, 10)
}

// passport is what a published card is signed as and what anyone checking it sees: the results, not the comments.
type passport struct {
	Version      int               `json:"v"`
	Verification string            `json:"verification"`
	Learner      string            `json:"learner"`
	Admission    string            `json:"admission"`
	School       string            `json:"school"`
	Class        string            `json:"class"`
	Term         string            `json:"term"`
	Year         int               `json:"year"`
	Average      float64           `json:"average"`
	Grade        string            `json:"grade"`
	Position     int               `json:"position"`
	Size         int               `json:"size"`
	Subjects     []passportSubject `json:"subjects"`
	// Scale is whose scale the grades are on; cards signed before 25 December 2026 have none.
	Scale string `json:"scale,omitempty"`
	// NotAssessed is the practicals and projects the term asked for that were never assessed.
	NotAssessed []string `json:"not_assessed,omitempty"`
	// Edition is from 2 on a card that corrects an earlier one.
	Edition int    `json:"edition,omitempty"`
	Issued  string `json:"issued"`
}

type passportSubject struct {
	Name  string  `json:"name"`
	Mark  float64 `json:"mark"`
	Grade string  `json:"grade"`
}

func (c card) passport(issued time.Time) passport {
	p := passport{Version: 1, Verification: c.Verification, Learner: c.Learner, Admission: c.Admission, School: c.School,
		Class: c.Class, Term: c.Term, Year: c.Year, Average: c.Average, Grade: c.Grade, Position: c.Position, Size: c.Size,
		Subjects: make([]passportSubject, 0, len(c.Subjects)), Scale: c.Scale, NotAssessed: c.NotAssessed, Edition: c.Edition, Issued: issued.Format(time.DateOnly)}
	for _, s := range c.Subjects {
		p.Subjects = append(p.Subjects, passportSubject{s.Name, s.Mark, s.Grade})
	}
	return p
}

// codeLetters leave out the letters and digits that read alike (I and 1, O and 0).
const codeLetters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

// verificationID is the card's ID: year, term and admission number as the design prints them, then a random code, so
// nobody finds a learner's card by guessing.
func (c card) verificationID() (string, error) {
	code := make([]byte, 5)
	for i := range code {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(codeLetters))))
		if err != nil {
			return "", fmt.Errorf("the card's code: %w", err)
		}
		code[i] = codeLetters[n.Int64()]
	}
	return strings.ToUpper(fmt.Sprintf("MLP-%d-T%s-%s-%s", c.Year, c.termNumber, c.idPart(), code)), nil
}

// save publishes the signed card under a verification ID no other card holds.
func (h *Handler) save(ctx context.Context, tx pgx.Tx, c card) (int64, error) {
	for {
		id, err := c.verificationID()
		if err != nil {
			return 0, err
		}
		var taken bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_reportcard WHERE verification_id = $1)
			OR EXISTS (SELECT 1 FROM school_report_card_editions WHERE verification_id = $1)`, id).Scan(&taken); err != nil {
			return 0, fmt.Errorf("the verification ID: %w", err)
		}
		if !taken {
			c.Verification = id
			break
		}
	}
	body, err := json.Marshal(c.passport(time.Now()))
	if err != nil {
		return 0, fmt.Errorf("the passport: %w", err)
	}
	signature := base64.StdEncoding.EncodeToString(ed25519.Sign(h.passport, body))
	var id int64
	err = tx.QueryRow(ctx, `INSERT INTO grading_reportcard (institution_id, student_id, term_id, class_id, overall_score,
		  overall_grade_letter, position, class_size, verification_id, passport, signature, edition, is_published, published_at, generated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, now(), now())
		ON CONFLICT (student_id, term_id) DO UPDATE SET institution_id = EXCLUDED.institution_id, class_id = EXCLUDED.class_id,
		  overall_score = EXCLUDED.overall_score, overall_grade_letter = EXCLUDED.overall_grade_letter, position = EXCLUDED.position,
		  class_size = EXCLUDED.class_size, verification_id = EXCLUDED.verification_id, passport = EXCLUDED.passport,
		  signature = EXCLUDED.signature, edition = EXCLUDED.edition, is_published = true, published_at = now(), generated_at = now()
		RETURNING id`, c.SchoolID, c.Student, c.TermID, c.ClassID, c.Average, c.Grade, c.Position, c.Size, c.Verification,
		string(body), signature, max(c.Edition, 1)).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("publish the card: %w", err)
	}
	return id, reports.Keep(ctx, tx, id)
}

func firstName(full string) string {
	if f := strings.Fields(full); len(f) > 0 {
		return f[0]
	}
	return full
}

// formatMark writes a mark without trailing zeros: 88, 83.5.
func formatMark(m float64) string { return strconv.FormatFloat(m, 'f', -1, 64) }
