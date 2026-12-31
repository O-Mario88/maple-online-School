package schoollearners

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolreportcards"
)

const (
	letterLabel = 150
	letterDate  = "2 January 2006"
)

// letter is GET …/transfer-letter.pdf: a letter for a learner who is leaving, with every report card the school has
// published for them. Why they leave is the school's own note and isn't in it.
func (h *Handler) letter(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var name string
	var doc []byte
	err := pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		name, doc, err = letterDocument(r, tx, school, pathID(r, "learner"), h.appURL)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s transfer letter.pdf"`, plainName(name)))
	_, _ = w.Write(doc)
}

// plainName leaves only what every system takes in a file's name.
func plainName(s string) string {
	return strings.Map(func(r rune) rune {
		if r == ' ' || r == '-' || (r >= '0' && r <= '9') || (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') {
			return r
		}
		return -1
	}, s)
}

func letterDocument(r *http.Request, tx pgx.Tx, school, learner int64, app string) (string, []byte, error) {
	var name, admission, at, kind, to, class string
	var last time.Time
	var ended bool
	err := tx.QueryRow(r.Context(), `SELECT u.full_name, COALESCE(p.student_id_number, ''), i.name, d.kind, d.new_school, d.class_name, d.last_day, d.ended_at IS NOT NULL
		FROM learner_departures d JOIN accounts_user u ON u.id = d.learner_id JOIN institutions_institution i ON i.id = d.school_id
		LEFT JOIN accounts_studentprofile p ON p.user_id = d.learner_id
		WHERE d.school_id = $1 AND d.learner_id = $2 AND d.cancelled_at IS NULL`, school, learner).
		Scan(&name, &admission, &at, &kind, &to, &class, &last, &ended)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil, refusal{http.StatusNotFound, "not_found", "Record the learner's last day first."}
	}
	if err != nil {
		return "", nil, fmt.Errorf("the departure: %w", err)
	}
	cards, err := schoolreportcards.Published(r.Context(), tx, school, learner)
	if err != nil {
		return "", nil, err
	}
	p, x := pdfdoc.New(), pdfdoc.MarginX
	p.Text(x, at, true, 18)
	p.Next(24)
	title := "Transfer letter"
	if kind == kindLeft {
		title = "School leaving letter"
	}
	p.Text(x, title, true, 13)
	p.Next(18)
	p.Text(x, time.Now().In(kampala).Format(letterDate), false, 10)
	p.Next(28)
	for _, row := range [][2]string{{"Learner", name}, {"Admission number", admission}, {"Class", class},
		{"Last day at the school", last.Format(letterDate)}, {"New school", to}} {
		if row[1] == "" {
			continue
		}
		p.Text(x, row[0], true, 10)
		p.Text(x+letterLabel, row[1], false, 10)
		p.Next(pdfdoc.LineGap)
	}
	p.Next(12)
	p.Text(x, "To whom it may concern,", false, 10)
	p.Next(20)
	is := " is"
	if ended {
		is = " was"
	}
	p.Text(x, name+is+" a learner at "+at+".", false, 10)
	p.Next(pdfdoc.LineGap)
	p.Text(x, "Their last day is the one above. "+cardsLine(len(cards)), false, 10)
	p.Next(70)
	p.Text(x, "Name and signature: ______________________________", false, 10)
	p.Next(40)
	p.Text(x, "School stamp:", false, 10)
	for _, c := range cards {
		p.Break()
		c.Draw(p, app)
	}
	return name, p.Bytes(), nil
}

func cardsLine(n int) string {
	switch n {
	case 0:
		return "The school has published no report card for them."
	case 1:
		return "Their report card follows."
	default:
		return fmt.Sprintf("Their %d report cards follow.", n)
	}
}
