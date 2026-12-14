package schoolplan

// The Subscription & Billing page as the school reads it.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/books"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// BroughtForwardPage is the page's name in school_brought_forward.
const BroughtForwardPage = "subscription"

// mbPerGB turns the megabytes kept for storage and streaming into the gigabytes the page shows.
const mbPerGB = 1024

// bytesPerGB turns stored file sizes into gigabytes.
const bytesPerGB = 1 << 30

type Allowances struct {
	LiveSessions int `json:"live_sessions"`
	StorageGB    int `json:"storage_gb"`
	StreamingGB  int `json:"streaming_gb"`
}

// Plan is one published version of a school plan.
type Plan struct {
	PlanID     string     `json:"plan_id"`
	Version    string     `json:"version"`
	Name       string     `json:"name"`
	PriceUGX   int64      `json:"price_ugx"`
	Learners   int        `json:"learners"`
	Allowances Allowances `json:"allowances"`
	Effective  string     `json:"effective"`
	// Highlights are what the version offers, in a few lines (the Settings page's plan card).
	Highlights []string `json:"highlights"`
}

type Term struct {
	Label string `json:"label"`
	Start string `json:"start"`
	End   string `json:"end"`
}

type Learners struct {
	Licensed   int64 `json:"licensed"`
	Archived   int64 `json:"archived"`
	Duplicates int64 `json:"duplicates"`
	Teachers   int64 `json:"teachers"`
	Parents    int64 `json:"parents"`
}

type Usage struct {
	LiveSessions int64 `json:"live_sessions"`
	StorageGB    int64 `json:"storage_gb"`
	StreamingGB  int64 `json:"streaming_gb"`
}

// Upcoming is what the school pays next: an open invoice when there is one (payable), otherwise the renewal.
type Upcoming struct {
	Number    string `json:"number"`
	Period    string `json:"period"`
	AmountUGX int64  `json:"amount_ugx"`
	Due       string `json:"due"`
	Payable   bool   `json:"payable"`
}

type Billing struct {
	Contact string `json:"contact"`
	Email   string `json:"email"`
	Cycle   string `json:"cycle"`
	Method  string `json:"method"`
	TIN     string `json:"tin"`
}

type Contract struct {
	PlanID  string `json:"plan_id"`
	Version string `json:"version"`
}

// Pending is a cheaper plan waiting for the renewal.
type Pending struct {
	PlanID string `json:"plan_id"`
	At     string `json:"at"`
}

type Page struct {
	School    string                `json:"school"`
	Status    string                `json:"status"`
	Contract  *Contract             `json:"contract"`
	Plans     []Plan                `json:"plans"`
	Term      Term                  `json:"term"`
	Renewal   string                `json:"renewal"`
	Learners  Learners              `json:"learners"`
	Usage     Usage                 `json:"usage"`
	Invoices  []books.SchoolInvoice `json:"invoices"`
	Upcoming  Upcoming              `json:"upcoming"`
	Billing   Billing               `json:"billing"`
	Pending   *Pending              `json:"pending"`
	CanChange bool                  `json:"can_change"`
	CanBill   bool                  `json:"can_bill"`
}

// sub is the school's subscription row, as far as the page needs it.
type sub struct {
	id                  int64
	planID, planVersion string
	nextID, nextVersion string
	paidUntil, renewsOn pgtype.Date
	billing, payMethod  string
	contact, email, tin string
	hasRow              bool
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	p, err := h.build(r.Context(), h.pool, v)
	if err != nil {
		answer(w, "page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// build reads the whole page for the viewer's school.
func (h *Handler) build(ctx context.Context, db dbgen.DBTX, v viewer) (Page, error) {
	today := h.today()
	p := Page{CanChange: v.canChange(), CanBill: v.canBill()}
	if err := db.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, v.school).Scan(&p.School); err != nil {
		return Page{}, fmt.Errorf("school: %w", err)
	}
	s, err := readSub(ctx, db, v.school, false)
	if err != nil {
		return Page{}, err
	}
	term, termID, err := currentTerm(ctx, db, v.school, today)
	if err != nil {
		return Page{}, err
	}
	p.Term = term
	if p.Plans, err = plans(ctx, db, s.planVersion); err != nil {
		return Page{}, err
	}
	p.Status = status(s, today)
	if s.planID != "" {
		p.Contract = &Contract{PlanID: s.planID, Version: s.planVersion}
	}
	if s.nextID != "" {
		p.Pending = &Pending{PlanID: s.nextID, At: day(s.renewsOn)}
	}
	p.Renewal = day(s.renewsOn)
	p.Billing = Billing{Contact: s.contact, Email: s.email, Cycle: s.billing, Method: methodLabel(s.payMethod), TIN: s.tin}
	bf, err := carried(ctx, db, v.school, termID)
	if err != nil {
		return Page{}, err
	}
	if p.Learners, err = learners(ctx, db, v.school, bf); err != nil {
		return Page{}, err
	}
	if p.Usage, err = usage(ctx, db, v.school, term, bf); err != nil {
		return Page{}, err
	}
	if p.Invoices, err = books.SchoolInvoices(ctx, db, v.school, today); err != nil {
		return Page{}, err
	}
	if p.Invoices == nil {
		p.Invoices = []books.SchoolInvoice{}
	}
	if p.Upcoming, err = upcoming(ctx, db, v.school, s, p, term); err != nil {
		return Page{}, err
	}
	return p, nil
}

// readSub reads the school's subscription, locking it when the caller changes it.
func readSub(ctx context.Context, db dbgen.DBTX, school int64, lock bool) (sub, error) {
	q := `SELECT id, coalesce(plan_id, ''), coalesce(plan_version, ''), coalesce(next_plan_id, ''), coalesce(next_plan_version, ''),
			paid_until, renews_on, billing, pay_method, billing_contact, billing_email, tin
		FROM access_subscriptions WHERE school_id = $1`
	if lock {
		q += ` FOR UPDATE`
	}
	var s sub
	err := db.QueryRow(ctx, q, school).Scan(&s.id, &s.planID, &s.planVersion, &s.nextID, &s.nextVersion, &s.paidUntil, &s.renewsOn,
		&s.billing, &s.payMethod, &s.contact, &s.email, &s.tin)
	if errors.Is(err, pgx.ErrNoRows) {
		return sub{billing: "Termly", payMethod: "bank_transfer"}, nil
	}
	if err != nil {
		return sub{}, fmt.Errorf("subscription: %w", err)
	}
	s.hasRow = true
	return s, nil
}

// status is Active while the plan is paid, Trial before the school has a plan, and Payment due once it lapses.
func status(s sub, today time.Time) string {
	switch {
	case s.planID == "":
		return "Trial"
	case s.paidUntil.Valid && !s.paidUntil.Time.Before(today):
		return "Active"
	}
	return "Payment due"
}

func day(d pgtype.Date) string {
	if !d.Valid {
		return ""
	}
	return d.Time.Format(time.DateOnly)
}

var methodLabels = map[string]string{"bank_transfer": "Bank transfer", "mtn_momo": "Mobile Money", "airtel_money": "Mobile Money", "card": "Card"}

func methodLabel(m string) string { return methodLabels[m] }

// currentTerm is the school's active term, or the one covering today, or the latest; termID is 0 when there is none.
func currentTerm(ctx context.Context, db dbgen.DBTX, school int64, today time.Time) (Term, int64, error) {
	var t Term
	var id int64
	var start, end time.Time
	err := db.QueryRow(ctx, `SELECT id, name, start_date, end_date FROM scheduling_academicterm WHERE institution_id = $1
		ORDER BY is_active DESC, ($2::date BETWEEN start_date AND end_date) DESC, start_date DESC LIMIT 1`, school, today).
		Scan(&id, &t.Label, &start, &end)
	if errors.Is(err, pgx.ErrNoRows) {
		return Term{}, 0, nil
	}
	if err != nil {
		return Term{}, 0, fmt.Errorf("term: %w", err)
	}
	t.Start, t.End = start.Format(time.DateOnly), end.Format(time.DateOnly)
	return t, id, nil
}

// plans are the school plans published in the contract's version (or every version when the school has no plan),
// cheapest first.
func plans(ctx context.Context, db dbgen.DBTX, version string) ([]Plan, error) {
	rows, err := db.Query(ctx, `SELECT v.plan_id, v.version, p.name, v.price_term_minor, v.learners, v.live_sessions, v.storage_gb,
			v.streaming_gb, v.effective, v.highlights
		FROM school_plan_versions v JOIN access_plans p ON p.id = v.plan_id
		WHERE p.payer = 'school' AND p.per_school AND p.active AND ($1 = '' OR v.version = $1)
		ORDER BY v.price_term_minor, v.version DESC`, version)
	if err != nil {
		return nil, fmt.Errorf("plans: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Plan, error) {
		var p Plan
		var eff time.Time
		err := row.Scan(&p.PlanID, &p.Version, &p.Name, &p.PriceUGX, &p.Learners, &p.Allowances.LiveSessions,
			&p.Allowances.StorageGB, &p.Allowances.StreamingGB, &eff, &p.Highlights)
		p.Effective = eff.Format(time.DateOnly)
		return p, err
	})
}

// carried reads the figures brought forward for this page and term.
func carried(ctx context.Context, db dbgen.DBTX, school, term int64) (map[string]int64, error) {
	out := map[string]int64{}
	if term == 0 {
		return out, nil
	}
	rows, err := db.Query(ctx, `SELECT measure, amount FROM school_brought_forward WHERE school_id = $1 AND page = $2 AND term_id = $3`,
		school, BroughtForwardPage, term)
	if err != nil {
		return nil, fmt.Errorf("brought forward: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var m string
		var n int64
		if err := rows.Scan(&m, &n); err != nil {
			return nil, fmt.Errorf("brought forward: %w", err)
		}
		out[m] = n
	}
	return out, rows.Err()
}

// memberCounts counts the school's members by what they use: active learners take a licence; archived learners,
// teachers and parents don't.
func memberCounts(ctx context.Context, db dbgen.DBTX, school int64) (Learners, error) {
	var l Learners
	err := db.QueryRow(ctx, `SELECT
			count(DISTINCT user_id) FILTER (WHERE role = 'student' AND status = 'active'),
			count(DISTINCT user_id) FILTER (WHERE role = 'student' AND status = 'archived'),
			count(DISTINCT user_id) FILTER (WHERE role = ANY($2) AND status = 'active'),
			count(DISTINCT user_id) FILTER (WHERE role = 'parent' AND status = 'active')
		FROM institutions_institutionmembership WHERE institution_id = $1`, school, roles.Teachers).
		Scan(&l.Licensed, &l.Archived, &l.Teachers, &l.Parents)
	if err != nil {
		return Learners{}, fmt.Errorf("learners: %w", err)
	}
	return l, nil
}

// usageCounts are the term's live classes held in the school's classes and the bytes of files its staff keep.
// Video streamed isn't in Maple's records yet, so only a brought-forward figure shows it.
func usageCounts(ctx context.Context, db dbgen.DBTX, school int64, term Term) (live, stored int64, err error) {
	err = db.QueryRow(ctx, `WITH staff AS (SELECT DISTINCT user_id FROM institutions_institutionmembership
			WHERE institution_id = $1 AND status = 'active' AND role = ANY($2))
		SELECT
			(SELECT count(*) FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id
				JOIN classes_class c ON c.id = l.parent_class_id
				WHERE c.institution_id = $1 AND s.scheduled_start::date BETWEEN NULLIF($3::text, '')::date AND NULLIF($4::text, '')::date),
			(SELECT coalesce(sum(size_bytes), 0) FROM library_files WHERE uploaded_by IN (SELECT user_id FROM staff))
				+ (SELECT coalesce(sum(size_bytes), 0) FROM media_files WHERE owner_id IN (SELECT user_id FROM staff))`,
		school, roles.Staff, term.Start, term.End).Scan(&live, &stored)
	if err != nil {
		return 0, 0, fmt.Errorf("usage: %w", err)
	}
	return live, stored, nil
}

// learners adds the figures brought forward to the records. Duplicates are records Maple merged, which only the
// brought-forward figure knows.
func learners(ctx context.Context, db dbgen.DBTX, school int64, bf map[string]int64) (Learners, error) {
	l, err := memberCounts(ctx, db, school)
	if err != nil {
		return Learners{}, err
	}
	l.Licensed += bf["licensed"]
	l.Archived += bf["archived"]
	l.Duplicates = bf["duplicates"]
	l.Teachers += bf["teachers"]
	l.Parents += bf["parents"]
	return l, nil
}

// bytesPerMB turns the megabytes kept for storage into bytes.
const bytesPerMB = 1 << 20

func usage(ctx context.Context, db dbgen.DBTX, school int64, term Term, bf map[string]int64) (Usage, error) {
	live, stored, err := usageCounts(ctx, db, school, term)
	if err != nil {
		return Usage{}, err
	}
	return Usage{
		LiveSessions: live + bf["live_sessions"],
		StorageGB:    (stored + bf["storage_mb"]*bytesPerMB) / bytesPerGB,
		StreamingGB:  bf["streaming_mb"] / mbPerGB,
	}, nil
}

// Recorded is what the page counts from Maple's records alone for the school's current term, before any figure
// brought forward; the seeder brings the rest of the design's figures forward from it.
type Recorded struct {
	TermID       int64
	Learners     Learners
	LiveSessions int64
	StoredBytes  int64
}

func Records(ctx context.Context, db dbgen.DBTX, school int64, today time.Time) (Recorded, error) {
	term, id, err := currentTerm(ctx, db, school, today)
	if err != nil {
		return Recorded{}, err
	}
	r := Recorded{TermID: id}
	if r.Learners, err = memberCounts(ctx, db, school); err != nil {
		return Recorded{}, err
	}
	r.LiveSessions, r.StoredBytes, err = usageCounts(ctx, db, school, term)
	return r, err
}

// termName is "Term N YYYY".
var termName = regexp.MustCompile(`^Term ([1-3]),? ([0-9]{4})$`)

// nextTermLabel is the school's next term by its calendar, or the term after this one by Uganda's three terms.
func nextTermLabel(ctx context.Context, db dbgen.DBTX, school int64, term Term) (string, error) {
	if term.End == "" {
		return "", nil
	}
	var name string
	err := db.QueryRow(ctx, `SELECT name FROM scheduling_academicterm WHERE institution_id = $1 AND start_date > $2::date
		ORDER BY start_date LIMIT 1`, school, term.End).Scan(&name)
	if err == nil {
		return name, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("next term: %w", err)
	}
	m := termName.FindStringSubmatch(term.Label)
	if m == nil {
		return "", nil
	}
	n, _ := strconv.Atoi(m[1])
	y, _ := strconv.Atoi(m[2])
	if n == 3 {
		return fmt.Sprintf("Term 1 %d", y+1), nil
	}
	return fmt.Sprintf("Term %d %d", n+1, y), nil
}

// upcoming is the school's oldest open invoice, or else the renewal: the plan that renews (a waiting cheaper plan
// when there is one) and any upgrade charges not yet invoiced, due on the renewal date.
func upcoming(ctx context.Context, db dbgen.DBTX, school int64, s sub, p Page, term Term) (Upcoming, error) {
	for n := len(p.Invoices) - 1; n >= 0; n-- {
		i := p.Invoices[n]
		if i.BalanceUGX > 0 {
			return Upcoming{Number: i.Number, Period: i.Period, AmountUGX: i.BalanceUGX, Due: i.DueOn, Payable: true}, nil
		}
	}
	renews, version := s.planID, s.planVersion
	if s.nextID != "" {
		renews, version = s.nextID, s.nextVersion
	}
	var u Upcoming
	u.Due = p.Renewal
	if renews != "" {
		err := db.QueryRow(ctx, `SELECT price_term_minor FROM school_plan_versions WHERE plan_id = $1 AND version = $2`, renews, version).
			Scan(&u.AmountUGX)
		if err != nil {
			return Upcoming{}, fmt.Errorf("renewal price: %w", err)
		}
	}
	if s.hasRow {
		var charges int64
		if err := db.QueryRow(ctx, `SELECT coalesce(sum(amount_minor), 0) FROM school_plan_charges WHERE subscription_id = $1 AND invoice_id IS NULL`,
			s.id).Scan(&charges); err != nil {
			return Upcoming{}, fmt.Errorf("open charges: %w", err)
		}
		u.AmountUGX += charges
	}
	label, err := nextTermLabel(ctx, db, school, term)
	if err != nil {
		return Upcoming{}, err
	}
	u.Period = label
	return u, nil
}

// Storage is the bytes the school keeps in files and the gigabytes its plan allows, as this page counts them: its
// staff's files plus any brought forward. A school with no plan yet is allowed nothing beyond what it keeps.
func Storage(ctx context.Context, db dbgen.DBTX, school int64, today time.Time) (usedBytes, allowanceGB int64, err error) {
	term, termID, err := currentTerm(ctx, db, school, today)
	if err != nil {
		return 0, 0, err
	}
	_, stored, err := usageCounts(ctx, db, school, term)
	if err != nil {
		return 0, 0, err
	}
	bf, err := carried(ctx, db, school, termID)
	if err != nil {
		return 0, 0, err
	}
	s, err := readSub(ctx, db, school, false)
	if err != nil {
		return 0, 0, err
	}
	if s.planID != "" {
		err = db.QueryRow(ctx, `SELECT storage_gb FROM school_plan_versions WHERE plan_id = $1 AND version = $2`, s.planID, s.planVersion).
			Scan(&allowanceGB)
		if err != nil {
			return 0, 0, fmt.Errorf("storage allowance: %w", err)
		}
	}
	return stored + bf["storage_mb"]*bytesPerMB, allowanceGB, nil
}
