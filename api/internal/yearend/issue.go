package yearend

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/certificates"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// issueWindowDays is how long after a year ends Maple keeps checking it, so work handed in before the end and marked
// afterwards still completes it.
const issueWindowDays = 45

// Issuer is the name a year-end certificate is issued by.
const Issuer = "Maple Online School"

// dueYears are the independent learners whose year has ended in the window and who have no certificate for it: an
// active account with its own set-up, or that has since moved up from the class, and no active class at a school in that curriculum (a school's learner gets the
// school's report card), with the curriculum's latest year that has ended.
const dueYears = `
	SELECT s.account_id, s.class_level_id, cl.name, y.year, split_part(u.full_name, ' ', 1)
	FROM (SELECT account_id, class_level_id FROM account_setups
	      UNION SELECT learner_id, from_level_id FROM independent_progressions WHERE moved_at IS NOT NULL) s
	JOIN accounts_user u ON u.id = s.account_id AND u.is_active
	JOIN curriculum_classlevel cl ON cl.id = s.class_level_id
	JOIN curriculum_educationlevel el ON el.id = cl.level_id
	JOIN LATERAL (
	    SELECT t.year FROM curriculum_terms t
	    WHERE t.track_id = el.track_id AND (t.level_id IS NULL OR t.level_id = el.id)
	    GROUP BY t.year
	    HAVING max(t.ends_on) < $1::date AND max(t.ends_on) >= $1::date - $2::int
	    ORDER BY t.year DESC LIMIT 1) y ON true
	WHERE NOT EXISTS (
	    SELECT 1 FROM classes_classenrollment e
	    JOIN classes_class c ON c.id = e.enrolled_class_id
	    JOIN curriculum_classlevel ccl ON ccl.id = c.class_level_id
	    JOIN curriculum_educationlevel cel ON cel.id = ccl.level_id
	    WHERE e.student_id = s.account_id AND e.status = 'active' AND cel.track_id = el.track_id)
	  AND NOT EXISTS (SELECT 1 FROM certificates c WHERE c.holder_id = s.account_id AND c.class_level_id = s.class_level_id AND c.year = y.year)`

type dueYear struct {
	learner, classLevel int64
	className           string
	year                int
	firstName           string
}

// IssueDue issues, signs and announces the year-end certificates due on today (an ISO day): one for each independent
// learner whose year has ended and is complete. It returns how many it issued; a learner already holding the year's
// certificate is never issued another.
func IssueDue(ctx context.Context, pool *pgxpool.Pool, key ed25519.PrivateKey, today string) (int, error) {
	rows, err := pool.Query(ctx, dueYears, today, issueWindowDays)
	if err != nil {
		return 0, fmt.Errorf("year-end certificates due: %w", err)
	}
	due, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (dueYear, error) {
		var d dueYear
		err := r.Scan(&d.learner, &d.classLevel, &d.className, &d.year, &d.firstName)
		return d, err
	})
	if err != nil {
		return 0, fmt.Errorf("year-end certificates due: %w", err)
	}
	issued := 0
	for _, d := range due {
		rec, err := Year(ctx, pool, d.learner, d.classLevel, d.year, today)
		if err != nil {
			return issued, err
		}
		if !rec.Complete {
			continue
		}
		ok, err := issue(ctx, pool, d, rec, today)
		if err != nil {
			return issued, err
		}
		if ok {
			issued++
		}
	}
	if issued > 0 {
		if err := certificates.SignUnsigned(ctx, pool, key); err != nil {
			return issued, err
		}
	}
	return issued, nil
}

// issue writes the year's certificate and tells the learner and their parents, once.
func issue(ctx context.Context, pool *pgxpool.Pool, d dueYear, rec Record, today string) (bool, error) {
	lines := make([]string, 0, len(rec.Subjects))
	for _, s := range rec.Subjects {
		lines = append(lines, s.Result.Line(s.Name))
	}
	title := fmt.Sprintf("%s %d: certificate of completion", d.className, d.year)
	written := false
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for range 5 {
			code, err := newCode()
			if err != nil {
				return err
			}
			tag, err := tx.Exec(ctx, `INSERT INTO certificates (code, holder_id, title, issuer, issued_on, competencies, class_level_id, year)
				VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8) ON CONFLICT DO NOTHING`,
				code, d.learner, title, Issuer, today, lines, d.classLevel, d.year)
			if err != nil {
				return fmt.Errorf("the year's certificate: %w", err)
			}
			if tag.RowsAffected() == 1 {
				written = true
				return inbox.NotifyFamily(ctx, dbgen.New(tx), d.learner, inbox.Note{Kind: "year_certificate",
					Title: fmt.Sprintf("%s %d certificate of completion", d.className, d.year),
					Body:  fmt.Sprintf("%s completed %s for %d. The certificate lists each subject's grade.", d.firstName, d.className, d.year),
					Link:  "/verify?id=" + code})
			}
			var held bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM certificates WHERE holder_id = $1 AND class_level_id = $2 AND year = $3)`,
				d.learner, d.classLevel, d.year).Scan(&held); err != nil || held {
				return err
			}
		}
		return fmt.Errorf("the year's certificate: no free code after 5 tries")
	})
	return written, err
}

// codeAlphabet leaves out letters and digits that read alike (0/O, 1/I).
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

// newCode is a certificate ID like the printed ones, CERT-7F3K-21.
func newCode() (string, error) {
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("a certificate code: %w", err)
	}
	var sb strings.Builder
	sb.WriteString("CERT-")
	for i, c := range b {
		if i == 4 {
			sb.WriteByte('-')
		}
		sb.WriteByte(codeAlphabet[int(c)%len(codeAlphabet)])
	}
	return sb.String(), nil
}

// Today is the day in Kampala, as an ISO day, which the calendars' dates are.
func Today(now time.Time) string {
	kampala := time.FixedZone("EAT", 3*60*60)
	return now.In(kampala).Format("2006-01-02")
}
