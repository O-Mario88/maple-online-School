package examreg

// The school's review queue (Edwin's mockup 16): the candidates who sent their applications to the centre for one
// sitting, a page at a time, and what a review does to their documents.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	queuePageSize    = 10
	maxQueuePageSize = 100
)

// queues are the lists a school works through, each by the states it holds. "pending" is everything still in review:
// what the school has to read and what it sent back for a correction.
var queues = map[string][]string{
	"pending":    {stSubmitted, stUnderReview, stInfoRequired, stReturned},
	"review":     {stSubmitted, stUnderReview},
	"correction": {stInfoRequired, stReturned},
	"waitlist":   {stWaitlisted},
	"accepted":   {stAccepted, stScheduled, stMissed},
	"verified":   {stVerified, stOfficialWait},
	"registered": {stOfficial},
	"closed":     {stRejected, stWithdrawn, stExpired, stUnsuccessful},
}

// queueFilter is which applications to list.
type queueFilter struct {
	exam, category string
	year           int
	states         []string
	page, size     int
}

func queueFilterFrom(q url.Values) (queueFilter, error) {
	f := queueFilter{exam: strings.ToUpper(q.Get("exam")), category: q.Get("category"), page: 1, size: queuePageSize}
	if f.category != "" && !contains(categories, f.category) {
		return f, bad("Choose a candidate type from the list.")
	}
	if name := q.Get("queue"); name != "" {
		states, known := queues[name]
		if !known {
			return f, bad("Choose a status from the list.")
		}
		f.states = states
	}
	for _, n := range []struct {
		key  string
		to   *int
		high int
	}{{"year", &f.year, 2100}, {"page", &f.page, 1_000_000}, {"page_size", &f.size, maxQueuePageSize}} {
		v := q.Get(n.key)
		if v == "" {
			continue
		}
		x, err := strconv.Atoi(v)
		if err != nil || x < 1 || x > n.high {
			return f, bad("Give the " + strings.ReplaceAll(n.key, "_", " ") + " as a number.")
		}
		*n.to = x
	}
	return f, nil
}

type queuePlaces struct {
	// Capacity is null while the school has set no limit.
	Capacity *int `json:"capacity"`
	Taken    int  `json:"taken"`
	// OpenVisits are the times to come that a candidate can still book.
	OpenVisits int `json:"open_visits"`
}

type queueSubject struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type reviewQueue struct {
	Exams []centreExam `json:"exams"`
	Exam  string       `json:"exam"`
	Year  int          `json:"year"`
	// Subjects name the codes the applications hold: what a candidate for the examination may take.
	Subjects []queueSubject `json:"subjects"`
	Places   queuePlaces    `json:"places"`
	Count    int            `json:"count"`
	Page     int            `json:"page"`
	Size     int            `json:"page_size"`
	Results  []application  `json:"results"`
}

// schoolApps lists the applications sent to the centre for a sitting (never a learner's unsent draft), in the order of
// their references. Without a sitting it is the first the centre can take candidates for.
func (h *Handler) schoolApps(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	f, err := queueFilterFrom(r.URL.Query())
	if err != nil {
		fail(w, r, err)
		return
	}
	var out reviewQueue
	err = pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		out, err = loadQueue(r.Context(), tx, school, f)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func loadQueue(ctx context.Context, tx pgx.Tx, school int64, f queueFilter) (reviewQueue, error) {
	exams, err := centreExams(ctx, tx, school)
	if err != nil {
		return reviewQueue{}, err
	}
	exam, year := chooseSitting(exams, f.exam, f.year)
	q := reviewQueue{Exams: exams, Exam: exam, Year: year, Page: f.page, Size: f.size, Subjects: []queueSubject{}, Results: []application{}}
	// An examination Maple has no subjects for yet still has a queue; its applications then keep their codes.
	class, err := loadExamClass(ctx, tx, q.Exam)
	if p := (problem{}); err != nil && !errors.As(err, &p) {
		return q, err
	}
	for _, s := range class.offered {
		q.Subjects = append(q.Subjects, queueSubject{Code: s.Code, Name: s.Name})
	}
	if err := tx.QueryRow(ctx, `SELECT
			(SELECT capacity FROM exam_centre_offers WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3),
			(SELECT count(*) FROM exam_registration_applications WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status = ANY($4)),
			(SELECT count(*) FROM exam_appointment_slots s WHERE s.school_id = $1 AND s.starts_at > now()
			   AND s.places > (SELECT count(*) FROM exam_registration_applications a WHERE a.slot_id = s.id AND a.status = $5))`,
		school, q.Exam, q.Year, holdsPlace, stScheduled).Scan(&q.Places.Capacity, &q.Places.Taken, &q.Places.OpenVisits); err != nil {
		return q, fmt.Errorf("places: %w", err)
	}
	where := `a.school_id = $1 AND a.status <> 'draft' AND a.exam_code = $2 AND a.exam_year = $3
		AND ($4 = '' OR q.candidate_category = $4) AND ($5::text[] IS NULL OR a.status = ANY($5))`
	args := []any{school, q.Exam, q.Year, f.category, f.states}
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM exam_registration_applications a
		JOIN national_exam_requirements q ON q.id = a.requirement_id WHERE `+where, args...).Scan(&q.Count); err != nil {
		return q, fmt.Errorf("count: %w", err)
	}
	q.Results, err = loadAll(ctx, tx, where+" ORDER BY a.id LIMIT $6 OFFSET $7", append(args, f.size, (f.page-1)*f.size)...)
	return q, err
}

func (h *Handler) schoolApp(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if ok {
		h.writeApp(w, r, http.StatusOK, "a.id = $1 AND a.school_id = $2 AND a.status <> 'draft'", pathID(r, "app"), school)
	}
}

// checkCorrection holds a correction to saying what is wrong, and every other decision to sending nothing back.
func (d decision) checkCorrection(to string) error {
	if to == stInfoRequired || to == stReturned {
		if d.Note == "" {
			return bad("Say what the candidate has to correct.")
		}
		return nil
	}
	if d.CorrectionDue != nil {
		return bad("Only a correction has a date to send it by.")
	}
	if len(d.Documents) > 0 {
		return bad("Only a correction sends documents back.")
	}
	return nil
}

// sendBack marks the documents a correction names, so the learner has to replace each before submitting again.
func sendBack(ctx context.Context, tx pgx.Tx, app int64, in decision, by int64) error {
	if len(in.Documents) == 0 {
		return nil
	}
	ids := slices.Compact(slices.Sorted(slices.Values(in.Documents)))
	tag, err := tx.Exec(ctx, `UPDATE exam_application_documents SET status = 'rejected', review_note = $3, reviewed_by = $4
		WHERE application_id = $1 AND id = ANY($2) AND status <> 'replaced'`, app, ids, in.Note, by)
	if err != nil {
		return fmt.Errorf("send documents back: %w", err)
	}
	if tag.RowsAffected() != int64(len(ids)) {
		return bad("Choose documents sent with this application.")
	}
	return nil
}

// acceptDocuments accepts the files still waiting with the application they came with, and refuses while one the
// sitting asks for has to be replaced.
// errUnopened refuses to accept a candidate whose documents the centre hasn't opened (audit D-33, Edwin 22 Dec 2026).
var errUnopened = conflict("Open at least one of the candidate's documents before accepting them.")

func acceptDocuments(ctx context.Context, tx pgx.Tx, app, by int64) error {
	a, err := load(ctx, tx, "a.id = $1", app)
	if err != nil {
		return err
	}
	if len(a.Missing) > 0 {
		return conflict("Ask the candidate to replace these first: " + strings.Join(a.Missing, ", ") + ".")
	}
	var files, opened int
	if err := tx.QueryRow(ctx, `SELECT count(*), count(opened_at) FROM exam_application_documents
		WHERE application_id = $1 AND status <> 'replaced'`, app).Scan(&files, &opened); err != nil {
		return fmt.Errorf("opened documents: %w", err)
	}
	if files > 0 && opened == 0 {
		return errUnopened
	}
	if _, err := tx.Exec(ctx, `UPDATE exam_application_documents SET status = 'accepted', reviewed_by = $2
		WHERE application_id = $1 AND status = 'pending'`, app, by); err != nil {
		return fmt.Errorf("accept documents: %w", err)
	}
	return nil
}
